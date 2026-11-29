import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma, RoleCode } from '@prisma/client';
import { templates } from '@wirky/emails';
import {
  assignmentSchema,
  ASSIGNMENT_STATUSES,
  clientContactSchema,
  clientSchema,
  createPersonSchema,
  createStaffUserSchema,
  holidaySchema,
  isoDate,
  paginationSchema,
  PERSON_STATUSES,
  STAFF_ROLES,
  updatePersonSchema,
  updateUserSchema,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, AuditService } from '../../common/audit';
import { CurrentUser, Roles, StaffOnly, type AuthUser } from '../../common/auth';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, notFound, page } from '../../common/util';
import { ApiZodBody, ApiZodQuery, zod } from '../../common/zod';
import { AuthModule } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { DocumentsModule } from '../documents/documents.module';
import { TimesheetsModule } from '../timesheets/timesheets.module';
import { AssignmentsService } from './assignments.service';
import { IMPORT_TEMPLATES, ImportsService, type ImportKind } from './imports.service';
import { KpisService } from './kpis.service';
import { PeopleService } from './people.service';

const peopleQuery = paginationSchema.extend({
  search: z.string().max(100).optional(),
  status: z.enum(PERSON_STATUSES).optional(),
  managerId: z.uuid().optional(),
});
const startOnboardingSchema = z.object({
  templateId: z.uuid(),
  firstDayDate: isoDate.nullable().optional(),
});

@ApiTags('admin: people')
@ApiBearerAuth()
@AuditEntity('person')
@Controller('admin/people')
export class AdminPeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get()
  @Roles('hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin')
  @ApiZodQuery(peopleQuery)
  list(@CurrentUser() user: AuthUser, @Query(zod(peopleQuery)) q: z.infer<typeof peopleQuery>) {
    return this.people.list(user, q);
  }

  @Get(':id')
  @Roles('hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.people.get(user, id);
  }

  @Post()
  @Roles('hr', 'super_admin')
  @ApiZodBody(createPersonSchema)
  create(
    @CurrentUser() user: AuthUser,
    @Body(zod(createPersonSchema)) body: z.infer<typeof createPersonSchema>,
  ) {
    return this.people.create(user, body);
  }

  @Patch(':id')
  @Roles('hr', 'super_admin')
  @ApiZodBody(updatePersonSchema)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updatePersonSchema)) body: z.infer<typeof updatePersonSchema>,
  ) {
    return this.people.update(user, id, body);
  }

  @Post(':id/invite')
  @HttpCode(200)
  @Roles('hr', 'super_admin')
  invite(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.people.resendInvitation(user, id);
  }

  @Post(':id/onboarding')
  @Roles('hr')
  @ApiZodBody(startOnboardingSchema)
  startOnboarding(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(startOnboardingSchema)) body: z.infer<typeof startOnboardingSchema>,
  ) {
    return this.people.startOnboarding(user, id, body.templateId, body.firstDayDate ?? null);
  }

  @Post(':id/anonymise')
  @HttpCode(200)
  @Roles('hr', 'super_admin')
  anonymise(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.people.anonymise(user, id);
  }
}

@ApiTags('admin: clients')
@ApiBearerAuth()
@AuditEntity('client')
@Controller('admin/clients')
export class AdminClientsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @StaffOnly()
  @ApiZodQuery(paginationSchema.extend({ search: z.string().max(100).optional() }))
  async list(
    @Query(zod(paginationSchema.extend({ search: z.string().max(100).optional() })))
    q: {
      search?: string;
      cursor?: string;
      limit: number;
    },
  ) {
    const rows = await this.prisma.client.findMany({
      where: {
        deletedAt: null,
        ...(q.search ? { name: { contains: q.search, mode: 'insensitive' } } : {}),
      },
      include: {
        _count: { select: { assignments: { where: { status: 'active' } } } },
        contacts: { where: { deletedAt: null, isApprover: true }, select: { id: true } },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    return page(
      rows.map((c) => ({
        id: c.id,
        name: c.name,
        legalName: c.legalName,
        country: c.country,
        billingEmail: c.billingEmail,
        activeAssignments: c._count.assignments,
        approvers: c.contacts.length,
      })),
      q.limit,
    );
  }

  @Get(':id')
  @StaffOnly()
  async get(@Param('id', ParseUUIDPipe) id: string) {
    const c = await this.prisma.client.findFirst({
      where: { id, deletedAt: null },
      include: {
        contacts: { where: { deletedAt: null }, orderBy: { name: 'asc' } },
        assignments: { include: { person: true }, orderBy: { startDate: 'desc' } },
      },
    });
    if (!c) throw notFound('Client');
    return {
      ...c,
      assignments: c.assignments.map((a) => ({
        id: a.id,
        personId: a.personId,
        personName: fullName(a.person),
        roleTitle: a.roleTitle,
        status: a.status,
        startDate: iso(a.startDate),
        endDate: a.endDate ? iso(a.endDate) : null,
      })),
    };
  }

  @Post()
  @Roles('hr', 'delivery_manager', 'super_admin')
  @ApiZodBody(clientSchema)
  create(@Body(zod(clientSchema)) body: z.infer<typeof clientSchema>) {
    return this.prisma.client.create({ data: body });
  }

  @Patch(':id')
  @Roles('hr', 'delivery_manager', 'super_admin')
  @ApiZodBody(clientSchema.partial())
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(clientSchema.partial())) body: Partial<z.infer<typeof clientSchema>>,
  ) {
    return this.prisma.client.update({ where: { id }, data: body });
  }

  @Post(':id/contacts')
  @Roles('hr', 'delivery_manager', 'super_admin')
  @ApiZodBody(clientContactSchema)
  addContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(clientContactSchema)) body: z.infer<typeof clientContactSchema>,
  ) {
    return this.prisma.clientContact.create({ data: { ...body, clientId: id } });
  }

  @Patch(':id/contacts/:contactId')
  @Roles('hr', 'delivery_manager', 'super_admin')
  @ApiZodBody(clientContactSchema.partial())
  updateContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
    @Body(zod(clientContactSchema.partial())) body: Partial<z.infer<typeof clientContactSchema>>,
  ) {
    return this.prisma.clientContact.update({ where: { id: contactId, clientId: id }, data: body });
  }

  @Delete(':id/contacts/:contactId')
  @Roles('hr', 'delivery_manager', 'super_admin')
  async deleteContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contactId', ParseUUIDPipe) contactId: string,
  ) {
    const used = await this.prisma.assignmentApprover.count({
      where: { contactId, assignment: { status: 'active' } },
    });
    if (used)
      throw new ConflictException({
        title: 'This contact approves an active assignment. Replace them first.',
      });
    await this.prisma.clientContact.update({
      where: { id: contactId, clientId: id },
      data: { deletedAt: new Date() },
    });
    return { id: contactId, deleted: true };
  }
}

const assignmentsQuery = paginationSchema.extend({
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
  clientId: z.uuid().optional(),
  personId: z.uuid().optional(),
  endingWithinDays: z.coerce.number().int().min(0).max(365).optional(),
});

@ApiTags('admin: assignments')
@ApiBearerAuth()
@AuditEntity('assignment')
@Controller('admin/assignments')
export class AdminAssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @Roles('hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin')
  @ApiZodQuery(assignmentsQuery)
  list(
    @CurrentUser() user: AuthUser,
    @Query(zod(assignmentsQuery)) q: z.infer<typeof assignmentsQuery>,
  ) {
    return this.assignments.list(user, q);
  }

  @Get(':id')
  @Roles('hr', 'delivery_manager', 'recruiter', 'finance', 'super_admin')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.assignments.get(user, id);
  }

  @Post()
  @Roles('delivery_manager')
  @ApiZodBody(assignmentSchema)
  create(
    @CurrentUser() user: AuthUser,
    @Body(zod(assignmentSchema)) body: z.infer<typeof assignmentSchema>,
  ) {
    return this.assignments.create(user, body);
  }

  @Patch(':id')
  @Roles('delivery_manager')
  @ApiZodBody(assignmentSchema)
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(assignmentSchema)) body: z.infer<typeof assignmentSchema>,
  ) {
    return this.assignments.update(user, id, body);
  }
}

const holidayQuery = z.object({
  country: z.enum(['MA', 'PT']).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});
const importBody = z.object({
  csv: z.string().min(1).max(5_000_000),
  dryRun: z.boolean().default(false),
});
const importKind = z.enum(['people', 'clients', 'assignments']);
const auditQuery = paginationSchema.extend({
  entity: z.string().max(50).optional(),
  entityId: z.string().max(60).optional(),
  actorId: z.string().max(60).optional(),
});

@ApiTags('admin: settings')
@ApiBearerAuth()
@AuditEntity('settings')
@Controller('admin')
export class AdminSettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly imports: ImportsService,
    private readonly kpis: KpisService,
    private readonly audit: AuditService,
  ) {}

  // ───── Users and roles (B10, super admin) ─────

  @Get('users')
  @Roles('super_admin', 'hr', 'delivery_manager', 'recruiter', 'finance')
  async users(
    @Query(
      zod(z.object({ staffOnly: z.coerce.boolean().default(true), role: z.string().optional() })),
    )
    q: {
      staffOnly: boolean;
      role?: string;
    },
  ) {
    const rows = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(q.staffOnly ? { roles: { some: { role: { in: STAFF_ROLES as RoleCode[] } } } } : {}),
        ...(q.role ? { roles: { some: { role: q.role as RoleCode } } } : {}),
      },
      include: { roles: true, staffProfile: true, person: true },
      orderBy: { email: 'asc' },
    });
    return rows.map((u) => ({
      id: u.id,
      email: u.email,
      name: fullName(u.staffProfile ?? u.person) || u.email,
      roles: u.roles.map((r) => r.role),
      scopeAll: u.roles.filter((r) => r.scope === 'all').map((r) => r.role),
      isActive: u.isActive,
      totpEnabled: u.totpEnabled,
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    }));
  }

  @Post('users')
  @Roles('super_admin')
  @ApiZodBody(createStaffUserSchema)
  async createUser(@Body(zod(createStaffUserSchema)) body: z.infer<typeof createStaffUserSchema>) {
    if (await this.prisma.user.findUnique({ where: { email: body.email } }))
      throw new ConflictException({ title: 'A user with this email already exists' });
    const u = await this.prisma.user.create({
      data: {
        email: body.email,
        locale: body.locale,
        roles: { create: body.roles.map((role) => ({ role })) },
        staffProfile: { create: { firstName: body.firstName, lastName: body.lastName } },
      },
    });
    await this.auth.sendInvitation(u.id);
    return { id: u.id, email: u.email };
  }

  @Patch('users/:id')
  @Roles('super_admin')
  @ApiZodBody(updateUserSchema)
  async updateUser(
    @CurrentUser() me: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(updateUserSchema)) body: z.infer<typeof updateUserSchema>,
  ) {
    if (
      id === me.userId &&
      (body.isActive === false || (body.roles && !body.roles.includes('super_admin')))
    ) {
      throw new ConflictException({ title: 'You cannot remove your own super admin access' });
    }
    await this.prisma.$transaction(async (tx) => {
      if (body.roles) {
        await tx.userRole.deleteMany({ where: { userId: id, role: { notIn: body.roles } } });
        for (const role of body.roles)
          await tx.userRole.upsert({
            where: { userId_role: { userId: id, role } },
            create: { userId: id, role },
            update: {},
          });
      }
      if (body.scopeAll !== undefined)
        await tx.userRole.updateMany({
          where: { userId: id },
          data: { scope: body.scopeAll ? 'all' : 'own' },
        });
      if (body.isActive !== undefined)
        await tx.user.update({ where: { id }, data: { isActive: body.isActive } });
    });
    if (body.isActive === false || body.roles) await this.auth.revokeAllSessions(id);
    return { id, updated: true };
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  @Roles('super_admin')
  async revokeSessions(@Param('id', ParseUUIDPipe) id: string) {
    await this.auth.revokeAllSessions(id);
    return { id, revoked: true };
  }

  @Post('users/:id/reset-2fa')
  @HttpCode(200)
  @Roles('super_admin')
  async reset2fa(@Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.user.update({
      where: { id },
      data: { totpEnabled: false, totpSecret: null },
    });
    await this.auth.revokeAllSessions(id);
    return { id, reset: true };
  }

  // ───── Public holidays (TS-03) ─────

  @Get('holidays')
  @StaffOnly()
  @ApiZodQuery(holidayQuery)
  async holidays(@Query(zod(holidayQuery)) q: z.infer<typeof holidayQuery>) {
    const where: Prisma.PublicHolidayWhereInput = {
      ...(q.country ? { country: q.country } : {}),
      ...(q.year
        ? { date: { gte: dbDate(`${q.year}-01-01`), lte: dbDate(`${q.year}-12-31`) } }
        : {}),
    };
    const rows = await this.prisma.publicHoliday.findMany({
      where,
      orderBy: [{ date: 'asc' }, { country: 'asc' }],
    });
    return rows.map((h) => ({ ...h, date: iso(h.date) }));
  }

  @Post('holidays')
  @Roles('hr', 'super_admin')
  @ApiZodBody(holidaySchema)
  async createHoliday(@Body(zod(holidaySchema)) body: z.infer<typeof holidaySchema>) {
    const h = await this.prisma.publicHoliday.create({
      data: { ...body, date: dbDate(body.date) },
    });
    return { ...h, date: iso(h.date) };
  }

  @Patch('holidays/:id')
  @Roles('hr', 'super_admin')
  @ApiZodBody(holidaySchema.partial())
  async updateHoliday(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(zod(holidaySchema.partial())) body: Partial<z.infer<typeof holidaySchema>>,
  ) {
    const h = await this.prisma.publicHoliday.update({
      where: { id },
      data: { ...body, date: body.date ? dbDate(body.date) : undefined },
    });
    return { ...h, date: iso(h.date) };
  }

  @Delete('holidays/:id')
  @Roles('hr', 'super_admin')
  async deleteHoliday(@Param('id', ParseUUIDPipe) id: string) {
    await this.prisma.publicHoliday.delete({ where: { id } });
    return { id, deleted: true };
  }

  // ───── CSV imports (BO-02) ─────

  @Get('imports/:kind/template')
  @Roles('hr', 'super_admin')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  template(@Param('kind', zod(importKind)) kind: ImportKind) {
    return IMPORT_TEMPLATES[kind];
  }

  @Post('imports/:kind')
  @HttpCode(200)
  @Roles('hr', 'super_admin')
  @ApiZodBody(importBody)
  runImport(
    @CurrentUser() user: AuthUser,
    @Param('kind', zod(importKind)) kind: ImportKind,
    @Body(zod(importBody)) body: z.infer<typeof importBody>,
  ) {
    return this.imports.run(user, kind, body.csv, body.dryRun);
  }

  // ───── Audit log (BO-03), KPIs (AN-01), dashboard (B2) ─────

  @Get('audit-log')
  @Roles('super_admin', 'delivery_manager', 'hr')
  @ApiZodQuery(auditQuery)
  async auditLog(@Query(zod(auditQuery)) q: z.infer<typeof auditQuery>) {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(q.entity ? { entity: q.entity } : {}),
        ...(q.entityId ? { entityId: q.entityId } : {}),
        ...(q.actorId ? { actorId: q.actorId } : {}),
      },
      orderBy: [{ at: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const actorIds = [...new Set(rows.map((r) => r.actorId).filter(Boolean))] as string[];
    const users = await this.prisma.user.findMany({
      where: { id: { in: actorIds } },
      include: { staffProfile: true, person: true },
    });
    const contacts = await this.prisma.clientContact.findMany({ where: { id: { in: actorIds } } });
    const name = new Map<string, string>([
      ...users.map(
        (u) => [u.id, fullName(u.staffProfile ?? u.person) || u.email] as [string, string],
      ),
      ...contacts.map((c) => [c.id, `${c.name} (client)`] as [string, string]),
    ]);
    return page(
      rows.map((r) => ({
        ...r,
        at: r.at.toISOString(),
        actorName: r.actorId ? (name.get(r.actorId) ?? r.actorId) : 'System',
      })),
      q.limit,
    );
  }

  @Get('kpis')
  @Roles('super_admin', 'delivery_manager', 'finance', 'hr')
  kpiPage() {
    return this.kpis.kpis();
  }

  @Get('dashboard')
  @StaffOnly()
  dashboard(@CurrentUser() user: AuthUser) {
    return this.kpis.dashboard(user);
  }

  /** B10: preview of the transactional email templates (FR/EN) with sample data. */
  @Get('email-templates')
  @Roles('super_admin', 'hr')
  emailTemplates() {
    const sample: Record<string, Record<string, unknown>> = {
      invitation: { firstName: 'Salma', url: 'https://app.example/set-password' },
      passwordReset: { url: 'https://app.example/reset-password' },
      loginCode: { code: '123456' },
      timesheetReminder: {
        firstName: 'Salma',
        periodLabel: '8 – 12 Dec 2026',
        url: 'https://app.example/timesheet',
      },
      approvalRequest: {
        approverName: 'Karim',
        consultantName: 'Salma Benali',
        clientName: 'Atlas Bank',
        roleTitle: 'Senior Java Developer',
        periodLabel: '8 – 12 Dec 2026',
        daysWorked: '4.5',
        approveUrl: '#',
        rejectUrl: '#',
      },
      approvalResult: {
        firstName: 'Salma',
        periodLabel: '8 – 12 Dec 2026',
        approved: false,
        comment: 'Thursday was a public holiday',
        deciderName: 'Karim',
        url: '#',
      },
      timesheetEscalated: {
        managerName: 'Youssef',
        consultantName: 'Salma Benali',
        clientName: 'Atlas Bank',
        periodLabel: '8 – 12 Dec 2026',
        url: '#',
      },
      documentRejected: {
        firstName: 'Salma',
        documentLabel: 'Highest diploma',
        reason: 'The photo is blurry',
        url: '#',
      },
      documentExpiring: {
        firstName: 'Salma',
        documentLabel: 'National ID card',
        expiresOn: '2027-01-15',
        url: '#',
      },
      generic: { subject: 'Subject', title: 'Title', body: 'Body text', url: '#', cta: 'Open' },
    };
    return Object.keys(templates).map((name) => {
      const fn = templates[name as keyof typeof templates] as unknown as (
        l: 'fr' | 'en',
        v: Record<string, unknown>,
      ) => { subject: string; html: string };
      return { name, fr: fn('fr', sample[name] ?? {}), en: fn('en', sample[name] ?? {}) };
    });
  }
}

@Module({
  imports: [AuthModule, DocumentsModule, TimesheetsModule],
  controllers: [
    AdminPeopleController,
    AdminClientsController,
    AdminAssignmentsController,
    AdminSettingsController,
  ],
  providers: [PeopleService, AssignmentsService, ImportsService, KpisService],
})
export class AdminModule {}
