import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  acceptContractSchema,
  CHECKLIST_ITEM_STATUSES,
  DOCUMENT_STATUSES,
  documentTypeSchema,
  onboardingTemplateSchema,
  paginationSchema,
  registerDocumentSchema,
  reviewDocumentSchema,
  staffDocumentUploadSchema,
  uploadUrlSchema,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import {
  CurrentUser,
  requirePerson,
  Roles,
  type AuthedRequest,
  type AuthUser,
} from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { PrismaService } from '../../common/prisma.service';
import { notFound } from '../../common/util';
import { ApiZodBody, ApiZodQuery, ApiZodResponse, zod } from '../../common/zod';
import { DocumentsService } from './documents.service';
import { FilesService } from './files.service';
import { OnboardingService } from './onboarding.service';

export const documentViewSchema = z.object({
  id: z.string(),
  personId: z.string(),
  personName: z.string(),
  typeId: z.string(),
  typeCode: z.string(),
  typeLabel: z.string(),
  isContract: z.boolean(),
  hasExpiry: z.boolean(),
  status: z.enum(DOCUMENT_STATUSES),
  rejectionReason: z.string().nullable(),
  expiresAt: z.string().nullable(),
  fileId: z.string().nullable(),
  fileName: z.string().nullable(),
  mimeType: z.string().nullable(),
  scanStatus: z.string().nullable(),
  uploadedAt: z.string(),
  reviewedAt: z.string().nullable(),
  acceptedAt: z.string().nullable().optional(),
});

export const checklistSchema = z.object({
  checklist: z
    .object({
      id: z.string(),
      personName: z.string(),
      firstDayDate: z.string().nullable(),
      completedAt: z.string().nullable(),
      total: z.number(),
      done: z.number(),
      items: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          documentTypeId: z.string().nullable(),
          uploader: z.enum(['person', 'staff']),
          isContract: z.boolean(),
          required: z.boolean(),
          formats: z.array(z.string()),
          hasExpiry: z.boolean(),
          status: z.enum(CHECKLIST_ITEM_STATUSES),
          rejectionReason: z.string().nullable(),
          documentId: z.string().nullable(),
          fileId: z.string().nullable(),
          dueDate: z.string().nullable(),
        }),
      ),
    })
    .nullable(),
});

const uploadUrlResponse = z.object({
  fileId: z.string(),
  uploadUrl: z.string(),
  method: z.literal('PUT'),
  headers: z.record(z.string(), z.string()),
  expiresInSeconds: z.number(),
});

@ApiTags('files')
@ApiBearerAuth()
@AuditEntity('file')
@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post('upload-url')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiZodBody(uploadUrlSchema)
  @ApiZodResponse(uploadUrlResponse)
  uploadUrl(
    @CurrentUser() user: AuthUser,
    @Body(zod(uploadUrlSchema)) body: z.infer<typeof uploadUrlSchema>,
  ) {
    return this.files.createUploadUrl(user, body);
  }

  @Get(':id/download-url')
  @ApiZodResponse(z.object({ url: z.string(), expiresInSeconds: z.number() }))
  downloadUrl(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.files.downloadUrl(user, req, id);
  }
}

@ApiTags('documents')
@ApiBearerAuth()
@AuditEntity('document')
@Roles('collaborator')
@Controller('me')
export class MyDocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly onboarding: OnboardingService,
  ) {}

  @Get('onboarding')
  @ApiZodResponse(checklistSchema)
  checklist(@CurrentUser() user: AuthUser, @ReqLocale() locale: 'fr' | 'en') {
    return this.onboarding.getForPerson(requirePerson(user), locale);
  }

  @Get('documents')
  @ApiZodResponse(z.array(documentViewSchema))
  list(@CurrentUser() user: AuthUser, @ReqLocale() locale: 'fr' | 'en') {
    return this.documents.forPerson(requirePerson(user), locale);
  }

  @Get('documents/:id')
  @ApiZodResponse(documentViewSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.documents.getOwn(requirePerson(user), id, locale);
  }

  @Post('documents')
  @SkipAutoAudit()
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiZodBody(registerDocumentSchema)
  @ApiZodResponse(documentViewSchema, 201)
  register(
    @CurrentUser() user: AuthUser,
    @Body(zod(registerDocumentSchema)) body: z.infer<typeof registerDocumentSchema>,
  ) {
    return this.documents.registerOwn(user, requirePerson(user), body);
  }

  @Post('documents/:id/accept-contract')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(acceptContractSchema)
  @ApiZodResponse(documentViewSchema)
  acceptContract(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(acceptContractSchema)) body: z.infer<typeof acceptContractSchema>,
  ) {
    return this.documents.acceptContract(
      user,
      requirePerson(user),
      id,
      body.typedName,
      req.ip ?? null,
      req.headers['user-agent'] ?? null,
    );
  }
}

const reviewQuery = paginationSchema.extend({
  status: z.enum(['in_review', 'rejected', 'accepted', 'pending']).default('in_review'),
});

@ApiTags('admin: documents')
@ApiBearerAuth()
@AuditEntity('document')
@Controller('admin')
export class AdminDocumentsController {
  constructor(
    private readonly documents: DocumentsService,
    private readonly onboarding: OnboardingService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('documents')
  @Roles('hr', 'super_admin')
  @ApiZodQuery(reviewQuery)
  @ApiZodResponse(
    z.object({ data: z.array(documentViewSchema), nextCursor: z.string().nullable() }),
  )
  queue(@ReqLocale() locale: 'fr' | 'en', @Query(zod(reviewQuery)) q: z.infer<typeof reviewQuery>) {
    return this.documents.reviewQueue(q.status, locale, q.cursor, q.limit);
  }

  @Post('documents/:id/review')
  @HttpCode(200)
  @Roles('hr')
  @SkipAutoAudit()
  @ApiZodBody(reviewDocumentSchema)
  @ApiZodResponse(documentViewSchema)
  review(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(reviewDocumentSchema)) body: z.infer<typeof reviewDocumentSchema>,
  ) {
    return this.documents.review(user, id, body);
  }

  @Get('people/:id/documents')
  @Roles('hr', 'super_admin', 'delivery_manager', 'recruiter')
  @ApiZodResponse(z.array(documentViewSchema))
  async personDocuments(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const person = await this.prisma.person.findUnique({ where: { id } });
    if (!person) throw notFound('Person');
    const restricted =
      user.roles.includes('delivery_manager') &&
      !user.roles.some((r) => r === 'hr' || r === 'super_admin') &&
      !user.scopeAll.includes('delivery_manager');
    if (restricted && person.managerId !== user.userId) throw notFound('Person');
    return this.documents.forPerson(id, locale);
  }

  @Post('people/:id/documents')
  @Roles('hr')
  @SkipAutoAudit()
  @ApiZodBody(staffDocumentUploadSchema)
  @ApiZodResponse(documentViewSchema, 201)
  staffUpload(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(staffDocumentUploadSchema)) body: z.infer<typeof staffDocumentUploadSchema>,
  ) {
    return this.documents.staffUpload(user, id, body);
  }

  @Get('people/:id/onboarding')
  @Roles('hr', 'super_admin', 'delivery_manager', 'recruiter')
  @ApiZodResponse(checklistSchema)
  personChecklist(@ReqLocale() locale: 'fr' | 'en', @Param('id', ParseUUIDPipe) id: string) {
    return this.onboarding.getForPerson(id, locale);
  }

  @Post('onboarding-items/:id/done')
  @HttpCode(200)
  @Roles('hr')
  @ApiZodBody(z.object({ done: z.boolean() }))
  taskDone(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(z.object({ done: z.boolean() }))) body: { done: boolean },
  ) {
    return this.onboarding.markTaskDone(id, body.done);
  }

  // ───── Settings: document types (DO-01) and onboarding templates (B8) ─────

  @Get('document-types')
  @Roles('hr', 'super_admin', 'delivery_manager', 'recruiter')
  documentTypes() {
    return this.prisma.documentType.findMany({ orderBy: { code: 'asc' } });
  }

  @Post('document-types')
  @Roles('hr', 'super_admin')
  @ApiZodBody(documentTypeSchema)
  createDocumentType(@Body(zod(documentTypeSchema)) body: z.infer<typeof documentTypeSchema>) {
    return this.prisma.documentType.create({ data: body });
  }

  @Patch('document-types/:id')
  @Roles('hr', 'super_admin')
  @ApiZodBody(documentTypeSchema.partial())
  updateDocumentType(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(documentTypeSchema.partial())) body: Partial<z.infer<typeof documentTypeSchema>>,
  ) {
    return this.prisma.documentType.update({ where: { id }, data: body });
  }

  @Get('onboarding-templates')
  @Roles('hr', 'super_admin')
  onboardingTemplates() {
    return this.prisma.onboardingTemplate.findMany({
      orderBy: { name: 'asc' },
      include: { items: { orderBy: { position: 'asc' }, include: { documentType: true } } },
    });
  }

  @Post('onboarding-templates')
  @Roles('hr', 'super_admin')
  @ApiZodBody(onboardingTemplateSchema)
  createTemplate(
    @Body(zod(onboardingTemplateSchema)) body: z.infer<typeof onboardingTemplateSchema>,
  ) {
    return this.prisma.onboardingTemplate.create({
      data: {
        name: body.name,
        entity: body.entity,
        items: { create: body.items.map((it, i) => ({ ...it, position: i })) },
      },
      include: { items: true },
    });
  }

  @Patch('onboarding-templates/:id')
  @Roles('hr', 'super_admin')
  @ApiZodBody(onboardingTemplateSchema)
  async updateTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(onboardingTemplateSchema)) body: z.infer<typeof onboardingTemplateSchema>,
  ) {
    // Existing checklists keep their own copy of the items; only future checklists change.
    return this.prisma.$transaction(async (tx) => {
      await tx.onboardingItem.deleteMany({ where: { templateId: id } });
      return tx.onboardingTemplate.update({
        where: { id },
        data: {
          name: body.name,
          entity: body.entity,
          items: { create: body.items.map((it, i) => ({ ...it, position: i })) },
        },
        include: { items: true },
      });
    });
  }

  @Delete('onboarding-templates/:id')
  @Roles('hr', 'super_admin')
  async deleteTemplate(@Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.onboardingChecklist.updateMany({
      where: { templateId: id },
      data: { templateId: null },
    });
    await this.prisma.onboardingTemplate.delete({ where: { id } });
    return { id, deleted: true };
  }
}

@Module({
  controllers: [FilesController, MyDocumentsController, AdminDocumentsController],
  providers: [FilesService, DocumentsService, OnboardingService],
  exports: [OnboardingService, DocumentsService, FilesService],
})
export class DocumentsModule {}
