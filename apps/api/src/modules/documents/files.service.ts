import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { MAX_UPLOAD_BYTES } from '@wirky/shared';
import { randomUUID } from 'node:crypto';
import { Socket } from 'node:net';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthedRequest, type AuthUser } from '../../common/auth';
import { sha256 } from '../../common/crypto';
import { PrismaService } from '../../common/prisma.service';
import { JobRegistry, QueueService } from '../../common/queue';
import { sniffMime, StorageService } from '../../common/storage.service';
import { notFound } from '../../common/util';
import { env } from '../../config/env';

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

@Injectable()
export class FilesService implements OnModuleInit {
  private readonly logger = new Logger(FilesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly queue: QueueService,
    private readonly registry: JobRegistry,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.registry.register('files.scan', (d) => this.scan(String(d.fileId)));
  }

  /** POST /files/upload-url: type and size checked, presigned PUT valid 10 minutes (SE-04). */
  async createUploadUrl(
    user: AuthUser,
    input: { fileName: string; mimeType: string; sizeBytes: number },
  ) {
    const id = randomUUID();
    const key = `uploads/${user.userId}/${id}.${EXT[input.mimeType]}`;
    await this.prisma.file.create({
      data: {
        id,
        storageKey: key,
        originalName: input.fileName.slice(0, 200),
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadedById: user.userId,
      },
    });
    const uploadUrl = await this.storage.presignPut(key, input.mimeType, input.sizeBytes);
    return {
      fileId: id,
      uploadUrl,
      method: 'PUT' as const,
      headers: { 'Content-Type': input.mimeType },
      expiresInSeconds: 600,
    };
  }

  /**
   * Verifies an uploaded object before it is attached to anything: it exists, is within the size limit,
   * its magic bytes match an allowed type, then stores its SHA-256 and queues the antivirus scan.
   */
  async confirm(fileId: string, uploaderId: string, allowedMimes: string[]) {
    const file = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!file || file.uploadedById !== uploaderId) throw notFound('File');
    if (file.confirmedAt) return file;
    const head = await this.storage.head(file.storageKey);
    if (!head)
      throw new BadRequestException({
        title: 'The file upload did not complete. Please try again.',
        code: 'upload_missing',
      });
    if (head.size > MAX_UPLOAD_BYTES)
      throw new BadRequestException({ title: 'File is larger than 10 MB', code: 'file_too_large' });
    const buf = await this.storage.getBuffer(file.storageKey);
    const realMime = sniffMime(buf);
    if (!realMime || realMime !== file.mimeType || !allowedMimes.includes(realMime)) {
      throw new BadRequestException({
        title: 'This file type is not allowed for this document',
        code: 'file_type_rejected',
      });
    }
    const updated = await this.prisma.file.update({
      where: { id: fileId },
      data: { sizeBytes: buf.length, sha256: sha256(buf), confirmedAt: new Date() },
    });
    await this.queue.enqueue('files.scan', { fileId }, { jobId: `scan-${fileId}` });
    return updated;
  }

  /** SE-04: ClamAV scan (INSTREAM). Infected files never become visible to staff. */
  async scan(fileId: string): Promise<{ status: string }> {
    const file = await this.prisma.file.findUniqueOrThrow({ where: { id: fileId } });
    if (!env().CLAMAV_HOST) {
      this.logger.warn(
        'CLAMAV_HOST not set: antivirus scan skipped (allowed outside production only)',
      );
      await this.prisma.file.update({ where: { id: fileId }, data: { scanStatus: 'skipped' } });
      return { status: 'skipped' };
    }
    const result = await clamScan(
      await this.storage.getBuffer(file.storageKey),
      env().CLAMAV_HOST,
      env().CLAMAV_PORT,
    );
    const infected = /FOUND/.test(result);
    await this.prisma.file.update({
      where: { id: fileId },
      data: { scanStatus: infected ? 'infected' : 'clean' },
    });
    if (infected) {
      await this.audit.log({
        actorType: 'system',
        action: 'file.infected',
        entity: 'file',
        entityId: fileId,
        after: { result },
      });
      await this.prisma.document.updateMany({
        where: { fileId },
        data: {
          status: 'rejected',
          rejectionReason: 'The file failed the security check. Please upload a clean copy.',
        },
      });
    }
    return { status: infected ? 'infected' : 'clean' };
  }

  /** GET /files/{id}/download-url: owner, or staff allowed to see the related record (5-minute URL). */
  async downloadUrl(user: AuthUser, req: AuthedRequest, fileId: string) {
    const file = await this.prisma.file.findUnique({
      where: { id: fileId },
      include: {
        documents: { include: { person: true } },
        timesheetPdf: { include: { assignment: { include: { person: true } } } },
      },
    });
    if (!file) throw notFound('File');
    const ownerPersonIds = [
      ...file.documents.map((d) => d.personId),
      ...(file.timesheetPdf ? [file.timesheetPdf.assignment.personId] : []),
    ];
    const isOwner =
      file.uploadedById === user.userId ||
      (user.personId != null && ownerPersonIds.includes(user.personId));
    const isDocStaff =
      hasRole(user, 'hr', 'super_admin', 'recruiter', 'delivery_manager') &&
      file.documents.length > 0;
    const isTimesheetStaff =
      hasRole(user, 'hr', 'finance', 'delivery_manager', 'super_admin') && !!file.timesheetPdf;
    if (!isOwner && !isDocStaff && !isTimesheetStaff) throw notFound('File');
    if (!isOwner) {
      if (
        hasRole(user, 'delivery_manager') &&
        !hasRole(user, 'hr', 'super_admin') &&
        !user.scopeAll.includes('delivery_manager')
      ) {
        const people = [
          ...file.documents.map((d) => d.person),
          ...(file.timesheetPdf ? [file.timesheetPdf.assignment.person] : []),
        ];
        if (!people.some((p) => p.managerId === user.userId)) throw notFound('File');
      }
      if (file.scanStatus === 'pending' || file.scanStatus === 'infected') {
        throw new BadRequestException({
          title: 'This file is still being checked for viruses',
          code: 'scan_pending',
        });
      }
      await this.audit.fromRequest(req, {
        action: 'file.download',
        entity: 'file',
        entityId: file.id,
      });
    }
    return {
      url: await this.storage.presignGet(file.storageKey, file.originalName),
      expiresInSeconds: 300,
    };
  }
}

function clamScan(data: Buffer, host: string, port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    let response = '';
    socket.setTimeout(60_000);
    socket.connect(port, host, () => {
      socket.write('zINSTREAM\0');
      for (let i = 0; i < data.length; i += 64 * 1024) {
        const chunk = data.subarray(i, i + 64 * 1024);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(chunk.length);
        socket.write(size);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.on('data', (d) => (response += d.toString()));
    socket.on('end', () => resolve(response.replace(/\0/g, '').trim()));
    socket.on('timeout', () => socket.destroy(new Error('ClamAV timeout')));
    socket.on('error', reject);
  });
}
