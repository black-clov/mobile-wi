import { BadRequestException, ConflictException, Injectable, OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MIME_BY_FORMAT, addDays, type FileFormat } from '@wirky/shared';
import { AnalyticsService } from '../../common/analytics.service';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { JobRegistry } from '../../common/queue';
import { dbDate, fullName, iso, isoOrNull, notFound } from '../../common/util';
import { env } from '../../config/env';
import { NotificationsService } from '../notifications/notifications.service';
import { FilesService } from './files.service';
import { OnboardingService } from './onboarding.service';

/** DO-05 */
const EXPIRY_REMINDER_DAYS = 30;

const normaliseName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

@Injectable()
export class DocumentsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly onboarding: OnboardingService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly analytics: AnalyticsService,
    private readonly registry: JobRegistry,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.registry.register('documents.expiry-reminders', () => this.sendExpiryReminders());
  }

  private allowedMimes(formats: string[]): string[] {
    return formats.map((f) => MIME_BY_FORMAT[f as FileFormat]).filter(Boolean);
  }

  /** POST /me/documents: the person registers an uploaded file as a document of a type (DO-03). */
  async registerOwn(
    user: AuthUser,
    personId: string,
    input: { documentTypeId: string; fileId: string; expiresAt?: string | null },
  ) {
    const type = await this.prisma.documentType.findUnique({ where: { id: input.documentTypeId } });
    if (!type) throw notFound('Document type');
    if (type.uploader !== 'person')
      throw new BadRequestException({
        title: 'WIRKY provides this document',
        code: 'staff_document',
      });
    const latest = await this.prisma.document.findFirst({
      where: { personId, typeId: type.id, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (
      latest &&
      (latest.status === 'in_review' || latest.status === 'accepted') &&
      !type.hasExpiry
    ) {
      throw new ConflictException({
        title: 'This document was already sent',
        code: 'already_uploaded',
      });
    }
    await this.files.confirm(input.fileId, user.userId, this.allowedMimes(type.formats));
    const doc = await this.prisma.document.create({
      data: {
        personId,
        typeId: type.id,
        fileId: input.fileId,
        status: 'in_review',
        expiresAt: input.expiresAt ? dbDate(input.expiresAt) : null,
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'document.upload',
      entity: 'document',
      entityId: doc.id,
      after: { type: type.code, status: 'in_review' },
    });
    await this.analytics.track('document_uploaded', user.userId, {
      type: type.code,
      reupload: latest?.status === 'rejected',
    });
    return this.toView(doc.id, 'en');
  }

  /** HR/WIRKY uploads a document for a person (contracts to accept, client forms). */
  async staffUpload(
    user: AuthUser,
    personId: string,
    input: { documentTypeId: string; fileId: string },
  ) {
    const [type, person] = await Promise.all([
      this.prisma.documentType.findUnique({ where: { id: input.documentTypeId } }),
      this.prisma.person.findUnique({ where: { id: personId } }),
    ]);
    if (!type) throw notFound('Document type');
    if (!person || person.deletedAt) throw notFound('Person');
    await this.files.confirm(input.fileId, user.userId, this.allowedMimes(type.formats));
    const doc = await this.prisma.document.create({
      data: {
        personId,
        typeId: type.id,
        fileId: input.fileId,
        // A contract waits for the person's acceptance (DO-06); other WIRKY documents are final.
        status: type.isContract ? 'pending' : 'accepted',
        reviewedById: type.isContract ? null : user.userId,
        reviewedAt: type.isContract ? null : new Date(),
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'document.staff_upload',
      entity: 'document',
      entityId: doc.id,
      after: { type: type.code, personId },
    });
    if (type.isContract) {
      await this.notifications.notify(
        person.userId,
        'contract_to_sign',
        {
          fr: {
            title: 'Document à signer',
            body: `${type.labelFr} est prêt à être lu et accepté.`,
          },
          en: { title: 'Document to sign', body: `${type.labelEn} is ready to read and accept.` },
          link: `/onboarding/contract/${doc.id}`,
        },
        {
          template: 'generic',
          vars: {
            subject: `WIRKY Connect · ${type.labelEn}`,
            title: type.labelEn,
            body: 'A document is ready for you to read and accept in WIRKY Connect.',
            url: `${env().APP_PUBLIC_URL}/onboarding/contract/${doc.id}`,
            cta: 'Open',
          },
        },
      );
    } else {
      await this.onboarding.checkCompletion(personId);
    }
    return this.toView(doc.id, 'en');
  }

  /** DO-06: typed full name + consent checkbox; stores timestamp, IP, device and the file hash. */
  async acceptContract(
    user: AuthUser,
    personId: string,
    documentId: string,
    typedName: string,
    ip: string | null,
    userAgent: string | null,
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { type: true, file: true, person: true },
    });
    if (!doc || doc.personId !== personId || doc.deletedAt) throw notFound('Document');
    if (!doc.type.isContract)
      throw new BadRequestException({ title: 'This document does not need acceptance' });
    if (doc.status !== 'pending')
      throw new ConflictException({
        title: 'This document was already accepted',
        code: 'already_accepted',
      });
    if (!doc.file?.sha256)
      throw new ConflictException({ title: 'The document file is not ready yet' });
    if (normaliseName(typedName) !== normaliseName(fullName(doc.person))) {
      throw new BadRequestException({
        title: 'Type your full name exactly as shown',
        errors: [{ field: 'typedName', message: `Expected "${fullName(doc.person)}"` }],
      });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.contractAcceptance.create({
        data: {
          documentId,
          typedName,
          ip,
          userAgent: userAgent?.slice(0, 500) ?? null,
          fileSha256: doc.file!.sha256!,
        },
      });
      await tx.document.update({
        where: { id: documentId },
        data: { status: 'accepted', reviewedAt: new Date() },
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'document.contract_accepted',
          entity: 'document',
          entityId: documentId,
          ip,
          after: { typedName, fileSha256: doc.file!.sha256 },
        },
        tx,
      );
    });
    await this.analytics.track('contract_accepted', user.userId, { type: doc.type.code });
    await this.onboarding.checkCompletion(personId);
    return this.toView(documentId, 'en');
  }

  async getOwn(personId: string, documentId: string, locale: 'fr' | 'en') {
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc || doc.personId !== personId || doc.deletedAt) throw notFound('Document');
    return this.toView(documentId, locale);
  }

  /** DO-04: accept, or reject with a reason (the person is notified and re-uploads). */
  async review(
    user: AuthUser,
    documentId: string,
    input:
      | { decision: 'accept'; expiresAt?: string | null }
      | { decision: 'reject'; reason: string },
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { type: true, person: true, file: true },
    });
    if (!doc || doc.deletedAt) throw notFound('Document');
    if (doc.status !== 'in_review')
      throw new ConflictException({
        title: 'This document is not waiting for review',
        code: 'not_in_review',
      });
    if (doc.file && (doc.file.scanStatus === 'pending' || doc.file.scanStatus === 'infected')) {
      throw new ConflictException({
        title: 'The file has not passed the virus check yet',
        code: 'scan_pending',
      });
    }
    const accepted = input.decision === 'accept';
    await this.prisma.document.update({
      where: { id: documentId },
      data: {
        status: accepted ? 'accepted' : 'rejected',
        rejectionReason: accepted ? null : input.reason,
        reviewedById: user.userId,
        reviewedAt: new Date(),
        ...(accepted && input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? dbDate(input.expiresAt) : null }
          : {}),
      },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: accepted ? 'document.accept' : 'document.reject',
      entity: 'document',
      entityId: documentId,
      before: { status: doc.status },
      after: { status: accepted ? 'accepted' : 'rejected', reason: accepted ? null : input.reason },
    });
    await this.analytics.track('document_reviewed', user.userId, { type: doc.type.code, accepted });
    if (accepted) {
      await this.notifications.notify(doc.person.userId, 'document_accepted', {
        fr: { title: 'Document accepté', body: doc.type.labelFr },
        en: { title: 'Document accepted', body: doc.type.labelEn },
        link: '/onboarding',
      });
      await this.onboarding.checkCompletion(doc.personId);
    } else {
      const reason = (input as { reason: string }).reason;
      await this.notifications.notify(
        doc.person.userId,
        'document_rejected',
        {
          fr: { title: 'Document à renvoyer', body: `${doc.type.labelFr} · ${reason}` },
          en: { title: 'Please re-upload a document', body: `${doc.type.labelEn} · ${reason}` },
          link: `/onboarding/upload/${doc.typeId}`,
        },
        {
          template: 'documentRejected',
          vars: {
            firstName: doc.person.firstName,
            documentLabel: doc.type.labelEn,
            reason,
            url: `${env().APP_PUBLIC_URL}/onboarding/upload/${doc.typeId}`,
          },
        },
      );
    }
    return this.toView(documentId, 'en');
  }

  async reviewQueue(
    status: 'in_review' | 'rejected' | 'accepted' | 'pending',
    locale: 'fr' | 'en',
    cursor: string | undefined,
    limit: number,
  ) {
    const rows = await this.prisma.document.findMany({
      where: { status, deletedAt: null },
      include: { type: true, person: true, file: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const data = (hasMore ? rows.slice(0, limit) : rows).map((d) => this.rowView(d, locale));
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
  }

  rowView(
    d: Prisma.DocumentGetPayload<{ include: { type: true; person: true; file: true } }>,
    locale: 'fr' | 'en',
  ) {
    return {
      id: d.id,
      personId: d.personId,
      personName: fullName(d.person),
      typeId: d.typeId,
      typeCode: d.type.code,
      typeLabel: locale === 'fr' ? d.type.labelFr : d.type.labelEn,
      isContract: d.type.isContract,
      hasExpiry: d.type.hasExpiry,
      status: d.status,
      rejectionReason: d.rejectionReason,
      expiresAt: isoOrNull(d.expiresAt),
      fileId: d.fileId,
      fileName: d.file?.originalName ?? null,
      mimeType: d.file?.mimeType ?? null,
      scanStatus: d.file?.scanStatus ?? null,
      uploadedAt: d.createdAt.toISOString(),
      reviewedAt: d.reviewedAt?.toISOString() ?? null,
    };
  }

  private async toView(id: string, locale: 'fr' | 'en') {
    const d = await this.prisma.document.findUniqueOrThrow({
      where: { id },
      include: { type: true, person: true, file: true, acceptance: true },
    });
    return {
      ...this.rowView(d, locale),
      acceptedAt: d.acceptance?.acceptedAt.toISOString() ?? null,
    };
  }

  async forPerson(personId: string, locale: 'fr' | 'en') {
    const docs = await this.prisma.document.findMany({
      where: { personId, deletedAt: null },
      include: { type: true, person: true, file: true },
      orderBy: { createdAt: 'desc' },
    });
    return docs.map((d) => this.rowView(d, locale));
  }

  /** DO-05: reminders 30 days before expiry (once per document). */
  async sendExpiryReminders(): Promise<{ sent: number }> {
    const today = this.clock.today();
    const limit = addDays(today, EXPIRY_REMINDER_DAYS);
    const docs = await this.prisma.document.findMany({
      where: {
        status: 'accepted',
        deletedAt: null,
        expiryRemindedAt: null,
        expiresAt: { not: null, lte: dbDate(limit) },
      },
      include: { type: true, person: { include: { user: true } } },
    });
    for (const d of docs) {
      const expiresOn = iso(d.expiresAt!);
      await this.prisma.document.update({
        where: { id: d.id },
        data: { expiryRemindedAt: new Date() },
      });
      await this.notifications.notify(
        d.person.userId,
        'document_expiring',
        {
          fr: { title: 'Document bientôt expiré', body: `${d.type.labelFr} · ${expiresOn}` },
          en: { title: 'Document expiring soon', body: `${d.type.labelEn} · ${expiresOn}` },
          link: `/onboarding/upload/${d.typeId}`,
        },
        {
          template: 'documentExpiring',
          vars: {
            firstName: d.person.firstName,
            documentLabel: d.person.user.locale === 'fr' ? d.type.labelFr : d.type.labelEn,
            expiresOn,
            url: `${env().APP_PUBLIC_URL}/onboarding/upload/${d.typeId}`,
          },
        },
      );
    }
    return { sent: docs.length };
  }
}
