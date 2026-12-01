import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  attestationSettingsSchema,
  createRequestSchema,
  ENTITIES,
  LOCALES,
  REQUEST_CATEGORIES,
  REQUEST_STATUSES,
  requestAdvanceSchema,
  requestAssignSchema,
  requestCommentSchema,
  requestDocumentSchema,
  requestRejectSchema,
  requestTypeUpdateSchema,
  ROLE_CODES,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, SkipAutoAudit } from '../../common/audit';
import { CurrentUser, requirePerson, Roles, StaffOnly, type AuthUser } from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { ApiZodBody, ApiZodQuery, ApiZodResponse, zod } from '../../common/zod';
import { DocumentsModule } from '../documents/documents.module';
import { AttestationService } from './attestation.service';
import { RequestsService } from './requests.service';

type Locale = 'fr' | 'en';

const typeViewSchema = z.object({
  id: z.string(),
  code: z.string(),
  category: z.enum(REQUEST_CATEGORIES),
  label: z.string(),
  description: z.string().nullable(),
  instantDocument: z.boolean(),
  askDate: z.boolean(),
  popular: z.boolean(),
  steps: z.array(z.string()),
});
const adminTypeSchema = typeViewSchema.extend({
  labelFr: z.string(),
  labelEn: z.string(),
  descriptionFr: z.string().nullable(),
  descriptionEn: z.string().nullable(),
  handlerRole: z.enum(ROLE_CODES),
  active: z.boolean(),
});
const requestViewSchema = z.object({
  id: z.string(),
  reference: z.string(),
  type: z.object({
    id: z.string(),
    code: z.string(),
    category: z.enum(REQUEST_CATEGORIES),
    label: z.string(),
  }),
  status: z.enum(REQUEST_STATUSES),
  step: z.number(),
  steps: z.array(z.string()),
  details: z.string().nullable(),
  date: z.string().nullable(),
  docLocale: z.enum(LOCALES),
  hasDocument: z.boolean(),
  person: z.object({ id: z.string(), name: z.string() }),
  assignee: z.object({ userId: z.string(), name: z.string() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  closedAt: z.string().nullable(),
});
const requestDetailSchema = requestViewSchema.extend({
  events: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      step: z.number().nullable(),
      note: z.string().nullable(),
      createdAt: z.string(),
      actor: z.object({ name: z.string(), staff: z.boolean() }).nullable(),
    }),
  ),
});
const staffDetailSchema = requestDetailSchema.extend({
  /** For attestation requests: what HR must complete before issuing it. */
  attestationGaps: z.array(z.string()),
});
const urlSchema = z.object({ url: z.string() });
const settingsViewSchema = attestationSettingsSchema.extend({
  id: z.string(),
  entity: z.enum(ENTITIES),
  registration: z.string().nullable(),
});
const listQuery = z.object({
  status: z.enum(REQUEST_STATUSES).optional(),
  category: z.enum(REQUEST_CATEGORIES).optional(),
  mine: z.coerce.boolean().optional(),
});

/** Screens 5–7 for collaborators: catalogue, my requests, instant attestation, tracking. */
@ApiTags('requests')
@ApiBearerAuth()
@AuditEntity('request')
@Roles('collaborator')
@Controller('me')
export class MyRequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get('request-types')
  @ApiZodResponse(z.array(typeViewSchema))
  catalogue(@ReqLocale() l: Locale) {
    return this.requests.catalogue(l);
  }

  @Get('requests')
  @ApiZodResponse(z.array(requestViewSchema))
  mine(@CurrentUser() user: AuthUser, @ReqLocale() l: Locale) {
    return this.requests.mine(requirePerson(user), l);
  }

  @Post('requests')
  @SkipAutoAudit()
  @ApiZodBody(createRequestSchema)
  @ApiZodResponse(requestDetailSchema, 201)
  create(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Body(zod(createRequestSchema)) body: z.infer<typeof createRequestSchema>,
  ) {
    return this.requests.create(user, requirePerson(user), body, l);
  }

  @Get('requests/:id')
  @ApiZodResponse(requestDetailSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.getOwn(requirePerson(user), id, l);
  }

  @Post('requests/:id/comments')
  @SkipAutoAudit()
  @ApiZodBody(requestCommentSchema)
  @ApiZodResponse(requestDetailSchema, 201)
  comment(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestCommentSchema)) body: z.infer<typeof requestCommentSchema>,
  ) {
    return this.requests.commentAsPerson(user, requirePerson(user), id, body.body, l);
  }

  @Post('requests/:id/cancel')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodResponse(requestDetailSchema)
  cancel(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.cancel(user, requirePerson(user), id, l);
  }

  @Get('requests/:id/document')
  @ApiZodResponse(urlSchema)
  document(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.ownDocumentUrl(requirePerson(user), id);
  }
}

/** Back-office request queue: HR (all), super admin (IT), HR contacts (their people). */
@ApiTags('admin: requests')
@ApiBearerAuth()
@AuditEntity('request')
@StaffOnly()
@Controller('admin')
export class AdminRequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get('requests')
  @ApiZodQuery(listQuery)
  @ApiZodResponse(z.object({ data: z.array(requestViewSchema), openCount: z.number() }))
  list(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Query(zod(listQuery)) q: z.infer<typeof listQuery>,
  ) {
    return this.requests.list(user, q, l);
  }

  @Get('requests/:id')
  @ApiZodResponse(staffDetailSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.getForStaff(user, id, l);
  }

  @Post('requests/:id/advance')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(requestAdvanceSchema)
  @ApiZodResponse(staffDetailSchema)
  advance(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestAdvanceSchema)) body: z.infer<typeof requestAdvanceSchema>,
  ) {
    return this.requests.advance(user, id, body.note, l);
  }

  @Post('requests/:id/reject')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(requestRejectSchema)
  @ApiZodResponse(staffDetailSchema)
  reject(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestRejectSchema)) body: z.infer<typeof requestRejectSchema>,
  ) {
    return this.requests.reject(user, id, body.reason, l);
  }

  @Post('requests/:id/assign')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(requestAssignSchema)
  @ApiZodResponse(staffDetailSchema)
  assign(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestAssignSchema)) body: z.infer<typeof requestAssignSchema>,
  ) {
    return this.requests.assign(user, id, body.assigneeId, l);
  }

  @Post('requests/:id/comments')
  @SkipAutoAudit()
  @ApiZodBody(requestCommentSchema)
  @ApiZodResponse(staffDetailSchema, 201)
  comment(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestCommentSchema)) body: z.infer<typeof requestCommentSchema>,
  ) {
    return this.requests.commentAsStaff(user, id, body.body, l);
  }

  @Post('requests/:id/document')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(requestDocumentSchema)
  @ApiZodResponse(staffDetailSchema)
  attach(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestDocumentSchema)) body: z.infer<typeof requestDocumentSchema>,
  ) {
    return this.requests.attach(user, id, body.fileId, l);
  }

  @Post('requests/:id/generate')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodResponse(staffDetailSchema)
  generate(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.requests.generate(user, id, l);
  }

  @Get('requests/:id/document')
  @ApiZodResponse(urlSchema)
  document(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.staffDocumentUrl(user, id);
  }

  @Get('request-types')
  @ApiZodResponse(z.array(adminTypeSchema))
  types(@ReqLocale() l: Locale) {
    return this.requests.adminTypes(l);
  }

  @Patch('request-types/:id')
  @Roles('hr', 'super_admin')
  @SkipAutoAudit()
  @ApiZodBody(requestTypeUpdateSchema)
  @ApiZodResponse(adminTypeSchema)
  updateType(
    @CurrentUser() user: AuthUser,
    @ReqLocale() l: Locale,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(requestTypeUpdateSchema)) body: z.infer<typeof requestTypeUpdateSchema>,
  ) {
    return this.requests.updateType(user, id, body, l);
  }

  @Get('attestation-settings')
  @Roles('hr', 'super_admin')
  @ApiZodResponse(z.array(settingsViewSchema))
  settings() {
    return this.requests.settings();
  }

  @Put('attestation-settings/:entity')
  @Roles('hr', 'super_admin')
  @SkipAutoAudit()
  @ApiZodBody(attestationSettingsSchema)
  @ApiZodResponse(settingsViewSchema)
  saveSettings(
    @CurrentUser() user: AuthUser,
    @Param('entity') entity: string,
    @Body(zod(attestationSettingsSchema)) body: z.infer<typeof attestationSettingsSchema>,
  ) {
    const e = z.enum(ENTITIES).parse(entity);
    return this.requests.saveSettings(user, e, body);
  }
}

@Module({
  imports: [DocumentsModule],
  controllers: [MyRequestsController, AdminRequestsController],
  providers: [RequestsService, AttestationService],
})
export class RequestsModule {}
