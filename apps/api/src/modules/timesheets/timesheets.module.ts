import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Patch,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import {
  approvalApproveSchema,
  approvalRejectSchema,
  approveOnBehalfSchema,
  DAY_VALUES,
  isoDate,
  OFF_REASONS,
  paginationSchema,
  periodMonthSchema,
  TIMESHEET_FILTER_STATUSES,
  TIMESHEET_STATUSES,
  updateTimesheetSchema,
  WORK_LOCATIONS,
} from '@wirky/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { AuditEntity, AuditService, SkipAutoAudit } from '../../common/audit';
import {
  CurrentUser,
  Public,
  requirePerson,
  Roles,
  StaffOnly,
  type AuthedRequest,
  type AuthUser,
} from '../../common/auth';
import { ReqLocale } from '../../common/locale';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { notFound } from '../../common/util';
import { ApiZodBody, ApiZodQuery, ApiZodResponse, zod } from '../../common/zod';
import { ExportsService } from './exports.service';
import { HolidaysService } from './holidays.service';
import { PdfService } from './pdf.service';
import { staffTimesheetViewSchema, timesheetViewSchema } from './timesheet-view';
import { TimesheetsService } from './timesheets.service';

const meListQuery = z.object({
  period: isoDate.optional().describe('Any date inside the wanted period; defaults to today'),
});
const meListResponse = z.object({
  current: timesheetViewSchema.nullable(),
  history: z.array(
    z.object({
      id: z.string(),
      periodStart: z.string(),
      periodEnd: z.string(),
      status: z.enum(TIMESHEET_STATUSES),
      clientName: z.string(),
      daysWorked: z.number(),
      decidedAt: z.string().nullable(),
    }),
  ),
});

@ApiTags('timesheets')
@ApiBearerAuth()
@AuditEntity('timesheet')
@Roles('collaborator')
@Controller('me/timesheets')
export class MyTimesheetsController {
  constructor(private readonly timesheets: TimesheetsService) {}

  @Get()
  @ApiZodQuery(meListQuery)
  @ApiZodResponse(meListResponse)
  list(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Query(zod(meListQuery)) q: z.infer<typeof meListQuery>,
  ) {
    return this.timesheets.listForPerson(requirePerson(user), locale, q.period);
  }

  @Get(':id')
  @ApiZodResponse(timesheetViewSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheets.getOwn(requirePerson(user), id, locale);
  }

  @Patch(':id')
  @SkipAutoAudit()
  @ApiZodBody(updateTimesheetSchema)
  @ApiZodResponse(timesheetViewSchema)
  update(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateTimesheetSchema)) body: z.infer<typeof updateTimesheetSchema>,
  ) {
    return this.timesheets.updateOwn(user, requirePerson(user), id, body, locale);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiZodResponse(timesheetViewSchema)
  submit(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheets.submitOwn(user, requirePerson(user), id, locale);
  }
}

const approvalViewSchema = z.object({
  state: z.enum(['valid', 'used', 'expired', 'decided']),
  approverName: z.string(),
  consultantName: z.string(),
  clientName: z.string(),
  roleTitle: z.string(),
  periodStart: z.string(),
  periodEnd: z.string(),
  status: z.enum(TIMESHEET_STATUSES),
  days: z.array(
    z.object({
      date: z.string(),
      value: z.enum(DAY_VALUES).nullable(),
      offReason: z.enum(OFF_REASONS).nullable(),
      location: z.enum(WORK_LOCATIONS).nullable(),
      holidayLabel: z.string().nullable(),
    }),
  ),
  daysWorked: z.number(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  locale: z.enum(['fr', 'en']),
});

/** TS-06: works without an account; the token in the URL is the credential. */
@ApiTags('approvals')
@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@SkipAutoAudit() // decisions are audited inside the service, attributed to the client contact
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly timesheets: TimesheetsService) {}

  @Get(':token')
  @ApiZodResponse(approvalViewSchema)
  get(@Param('token') token: string) {
    return this.timesheets.getApproval(token);
  }

  @Post(':token/approve')
  @HttpCode(200)
  @ApiZodBody(approvalApproveSchema)
  @ApiZodResponse(approvalViewSchema)
  approve(@Req() req: AuthedRequest, @Param('token') token: string) {
    return this.timesheets.decideByToken(token, 'approve', null, req.ip ?? null);
  }

  @Post(':token/reject')
  @HttpCode(200)
  @ApiZodBody(approvalRejectSchema)
  @ApiZodResponse(approvalViewSchema)
  reject(
    @Req() req: AuthedRequest,
    @Param('token') token: string,
    @Body(zod(approvalRejectSchema)) body: z.infer<typeof approvalRejectSchema>,
  ) {
    return this.timesheets.decideByToken(token, 'reject', body.comment, req.ip ?? null);
  }
}

const adminListQuery = paginationSchema.extend({
  period: periodMonthSchema.optional(),
  status: z.enum(TIMESHEET_FILTER_STATUSES).optional(),
  clientId: z.uuid().optional(),
  managerId: z.uuid().optional(),
});
const adminListResponse = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      periodStart: z.string(),
      periodEnd: z.string(),
      status: z.enum(TIMESHEET_STATUSES),
      overdue: z.boolean(),
      consultantName: z.string(),
      personId: z.string(),
      clientName: z.string(),
      clientId: z.string(),
      managerName: z.string().nullable(),
      daysWorked: z.number(),
      submittedAt: z.string().nullable(),
      escalatedAt: z.string().nullable(),
      decidedByName: z.string().nullable(),
      onBehalf: z.boolean(),
      hasPdf: z.boolean(),
    }),
  ),
  nextCursor: z.string().nullable(),
});
const exportQuery = z.object({
  period: periodMonthSchema,
  format: z.enum(['csv', 'xlsx']).default('xlsx'),
});

@ApiTags('admin: timesheets')
@ApiBearerAuth()
@AuditEntity('timesheet')
@Controller('admin')
export class AdminTimesheetsController {
  constructor(
    private readonly timesheets: TimesheetsService,
    private readonly pdf: PdfService,
    private readonly exportsService: ExportsService,
    private readonly storage: StorageService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('timesheets')
  @Roles('hr', 'delivery_manager', 'finance', 'super_admin')
  @ApiZodQuery(adminListQuery)
  @ApiZodResponse(adminListResponse)
  list(
    @CurrentUser() user: AuthUser,
    @Query(zod(adminListQuery)) q: z.infer<typeof adminListQuery>,
  ) {
    return this.timesheets.adminList(user, q);
  }

  @Get('timesheets/:id')
  @Roles('hr', 'delivery_manager', 'finance', 'super_admin')
  @ApiZodResponse(staffTimesheetViewSchema)
  get(
    @CurrentUser() user: AuthUser,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.timesheets.adminGet(user, id, locale);
  }

  @Post('timesheets/:id/approve-on-behalf')
  @HttpCode(200)
  @Roles('delivery_manager')
  @SkipAutoAudit()
  @ApiZodBody(approveOnBehalfSchema)
  @ApiZodResponse(staffTimesheetViewSchema)
  approveOnBehalf(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @ReqLocale() locale: 'fr' | 'en',
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(approveOnBehalfSchema)) body: z.infer<typeof approveOnBehalfSchema>,
  ) {
    return this.timesheets.approveOnBehalf(user, id, body.reason, req.ip ?? null, locale);
  }

  @Post('timesheets/:id/resend-approval')
  @HttpCode(200)
  @Roles('hr', 'delivery_manager', 'super_admin')
  @SkipAutoAudit()
  resend(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.timesheets.resendApproval(user, id);
  }

  /** Returns a 5-minute presigned URL to the approved timesheet PDF (generated on demand if missing). */
  @Get('timesheets/:id/pdf')
  @StaffOnly()
  @ApiZodResponse(z.object({ url: z.string() }))
  async getPdf(
    @CurrentUser() user: AuthUser,
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.timesheets.adminGet(user, id, 'fr'); // record-level access check
    const ts = await this.prisma.timesheet.findUnique({ where: { id } });
    if (!ts || ts.status !== 'approved') throw notFound('Timesheet PDF');
    const fileId = ts.pdfFileId ?? (await this.pdf.generate(id)).fileId;
    const file = await this.prisma.file.findUniqueOrThrow({ where: { id: fileId } });
    await this.audit.fromRequest(req, {
      action: 'file.download',
      entity: 'file',
      entityId: file.id,
      after: { timesheetId: id },
    });
    return { url: await this.storage.presignGet(file.storageKey, file.originalName) };
  }

  @Get('exports/timesheets')
  @Roles('finance', 'super_admin', 'hr')
  @ApiZodQuery(exportQuery)
  @ApiProduces('text/csv', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  @Header('Cache-Control', 'no-store')
  async export(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Query(zod(exportQuery)) q: z.infer<typeof exportQuery>,
  ) {
    const rows = await this.exportsService.rows(q.period);
    await this.audit.fromRequest(req, {
      action: 'export.timesheets',
      entity: 'export',
      after: { period: q.period, format: q.format, rows: rows.length },
    });
    if (q.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="wirky-timesheets-${q.period}.csv"`,
      );
      return new StreamableFile(Buffer.from(this.exportsService.toCsv(rows), 'utf8'));
    }
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="wirky-timesheets-${q.period}.xlsx"`,
    );
    return new StreamableFile(await this.exportsService.toXlsx(rows, q.period));
  }
}

@Module({
  controllers: [MyTimesheetsController, ApprovalsController, AdminTimesheetsController],
  providers: [TimesheetsService, HolidaysService, PdfService, ExportsService],
  exports: [TimesheetsService, HolidaysService],
})
export class TimesheetsModule {}
