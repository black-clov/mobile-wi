import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Prisma } from '@prisma/client';
import {
  changePasswordSchema,
  daysFilled,
  LOCALES,
  PERSON_STATUSES,
  PRIVACY_NOTICE_VERSION,
  privacyAcceptSchema,
  profilePhotoSchema,
  TIMESHEET_STATUSES,
  TIMEZONE_BY_ENTITY,
  updateMeSchema,
  WORK_MODES,
  ENTITIES,
  ROLE_CODES,
  MUTABLE_NOTIFICATION_TYPES,
} from '@wirky/shared';
import { z } from 'zod';
import { AuditEntity, AuditService, SkipAutoAudit } from '../../common/audit';
import { CurrentUser, requirePerson, Roles, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { ReqLocale } from '../../common/locale';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull, notFound, personPhotoUrl } from '../../common/util';
import { ApiZodBody, ApiZodResponse, zod } from '../../common/zod';
import { AuthModule } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { DocumentsModule } from '../documents/documents.module';
import { FilesService } from '../documents/files.service';
import { OnboardingService } from '../documents/onboarding.service';
import { StorageService } from '../../common/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { notificationSchema } from '../notifications/notifications.module';
import { TimesheetsModule } from '../timesheets/timesheets.module';
import { TimesheetsService } from '../timesheets/timesheets.service';

const meSchema = z.object({
  id: z.string(),
  email: z.string(),
  locale: z.enum(LOCALES),
  roles: z.array(z.enum(ROLE_CODES)),
  isStaff: z.boolean(),
  firstName: z.string(),
  lastName: z.string(),
  phone: z.string().nullable(),
  person: z
    .object({
      id: z.string(),
      status: z.enum(PERSON_STATUSES),
      entity: z.enum(ENTITIES),
      employeeNumber: z.string().nullable(),
      /** Optional profile photo, shown to colleagues (club answers). */
      photoUrl: z.string().nullable(),
    })
    .nullable(),
  notificationPrefs: z.object({ mutedTypes: z.array(z.string()) }),
  mutableNotificationTypes: z.array(z.string()),
  privacy: z.object({
    requiredVersion: z.string(),
    acceptedVersion: z.string().nullable(),
    mustAccept: z.boolean(),
  }),
  deletionRequestedAt: z.string().nullable(),
  totpEnabled: z.boolean(),
  /** Staff only: note shown to the people they follow (welcome screen). */
  welcomeNote: z.string().nullable(),
  /** Staff only: backup while away, and until when. */
  backupUserId: z.string().nullable(),
  awayUntil: z.string().nullable(),
});

const homeSchema = z.object({
  firstName: z.string(),
  personStatus: z.enum(PERSON_STATUSES),
  assignment: z
    .object({
      id: z.string(),
      roleTitle: z.string(),
      clientName: z.string(),
      location: z.string().nullable(),
      workMode: z.enum(WORK_MODES),
      startDate: z.string(),
      endDate: z.string().nullable(),
    })
    .nullable(),
  manager: z
    .object({ name: z.string(), email: z.string(), phone: z.string().nullable() })
    .nullable(),
  timesheetDue: z
    .object({
      id: z.string(),
      status: z.enum(TIMESHEET_STATUSES),
      periodStart: z.string(),
      periodEnd: z.string(),
      dueDate: z.string(),
      daysFilled: z.number(),
      workingDays: z.number(),
      decisionComment: z.string().nullable(),
    })
    .nullable(),
  onboarding: z
    .object({
      done: z.number(),
      total: z.number(),
      firstDayDate: z.string().nullable(),
      toDo: z.number(),
    })
    .nullable(),
  tiles: z.object({ missionEnds: z.string().nullable(), leaveBalanceDays: z.number().nullable() }),
  notifications: z.array(notificationSchema),
  unreadCount: z.number(),
});

@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly timesheets: TimesheetsService,
    private readonly onboarding: OnboardingService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
    private readonly files: FilesService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
  ) {}

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { roles: true, person: { include: { photo: true } }, staffProfile: true },
    });
    const roles = u.roles.map((r) => r.role);
    const names = u.person ?? u.staffProfile;
    return {
      id: u.id,
      email: u.email,
      locale: u.locale,
      roles,
      isStaff: roles.some((r) => r !== 'collaborator'),
      firstName: names?.firstName ?? '',
      lastName: names?.lastName ?? '',
      phone: u.person?.phone ?? u.staffProfile?.phone ?? null,
      person: u.person
        ? {
            id: u.person.id,
            status: u.person.status,
            entity: u.person.entity,
            employeeNumber: u.person.employeeNumber,
            photoUrl: await personPhotoUrl(this.storage, u.person.photo),
          }
        : null,
      notificationPrefs: {
        mutedTypes: ((u.notificationPrefs as { mutedTypes?: string[] }) ?? {}).mutedTypes ?? [],
      },
      mutableNotificationTypes: [...MUTABLE_NOTIFICATION_TYPES],
      privacy: {
        requiredVersion: PRIVACY_NOTICE_VERSION,
        acceptedVersion: u.privacyAcceptedVersion,
        mustAccept: u.privacyAcceptedVersion !== PRIVACY_NOTICE_VERSION,
      },
      deletionRequestedAt: u.deletionRequestedAt?.toISOString() ?? null,
      totpEnabled: u.totpEnabled,
      welcomeNote: u.staffProfile?.welcomeNote ?? null,
      backupUserId: u.staffProfile?.backupUserId ?? null,
      awayUntil: isoOrNull(u.staffProfile?.awayUntil),
    };
  }

  /** Adds or replaces the profile photo (JPEG or PNG, checked like any upload). */
  async setPhoto(user: AuthUser, fileId: string) {
    const personId = requirePerson(user);
    await this.files.confirm(fileId, user.userId, ['image/jpeg', 'image/png']);
    await this.prisma.person.update({ where: { id: personId }, data: { photoFileId: fileId } });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'person.photo_set',
      entity: 'person',
      entityId: personId,
    });
    return this.me(user.userId);
  }

  async removePhoto(user: AuthUser) {
    const personId = requirePerson(user);
    await this.prisma.person.update({ where: { id: personId }, data: { photoFileId: null } });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'person.photo_remove',
      entity: 'person',
      entityId: personId,
    });
    return this.me(user.userId);
  }

  async update(userId: string, input: z.infer<typeof updateMeSchema>) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { person: true, staffProfile: true },
    });
    await this.prisma.$transaction(async (tx) => {
      const data: Prisma.UserUpdateInput = {};
      if (input.locale) data.locale = input.locale;
      if (input.notificationPrefs) data.notificationPrefs = input.notificationPrefs;
      await tx.user.update({ where: { id: userId }, data });
      if (u.staffProfile) {
        const staffData: Prisma.StaffProfileUncheckedUpdateInput = {};
        if (input.welcomeNote !== undefined) staffData.welcomeNote = input.welcomeNote;
        if (input.awayUntil !== undefined)
          staffData.awayUntil = input.awayUntil ? dbDate(input.awayUntil) : null;
        if (input.backupUserId !== undefined) {
          if (input.backupUserId) {
            const backup = await tx.user.findFirst({
              where: { id: input.backupUserId, isActive: true, staffProfile: { isNot: null } },
            });
            if (!backup || backup.id === userId) throw notFound('Backup');
          }
          staffData.backupUserId = input.backupUserId;
        }
        if (Object.keys(staffData).length)
          await tx.staffProfile.update({ where: { id: u.staffProfile.id }, data: staffData });
      }
      if (input.phone !== undefined) {
        if (u.person)
          await tx.person.update({ where: { id: u.person.id }, data: { phone: input.phone } });
        else if (u.staffProfile)
          await tx.staffProfile.update({
            where: { id: u.staffProfile.id },
            data: { phone: input.phone },
          });
      }
    });
    return this.me(userId);
  }

  /** AS-01: aggregated home. */
  async home(user: AuthUser, locale: 'fr' | 'en') {
    const personId = requirePerson(user);
    const person = await this.prisma.person.findUniqueOrThrow({
      where: { id: personId },
      include: { manager: { include: { staffProfile: true } } },
    });
    const assignment = await this.prisma.assignment.findFirst({
      where: { personId, status: 'active' },
      include: { client: true },
      orderBy: { startDate: 'desc' },
    });
    let timesheetDue = null;
    if (assignment) {
      const { current, history } = await this.timesheets.listForPerson(personId, locale);
      // The most urgent editable one: a rejected or overdue past period first, else the current one.
      const today = this.clock.today(TIMEZONE_BY_ENTITY[person.entity]);
      const pending = history.filter(
        (h) => h.status === 'rejected' || (h.status === 'draft' && h.periodEnd < today),
      );
      const target = pending.length
        ? await this.timesheets.getOwn(personId, pending[pending.length - 1]!.id, locale)
        : current;
      if (target && (target.status === 'draft' || target.status === 'rejected')) {
        const lastDay = target.days.length
          ? target.days[target.days.length - 1]!.date
          : target.periodEnd;
        timesheetDue = {
          id: target.id,
          status: target.status,
          periodStart: target.periodStart,
          periodEnd: target.periodEnd,
          dueDate: lastDay,
          daysFilled: daysFilled(target.days),
          workingDays: target.workingDays,
          decisionComment: target.decisionComment,
        };
      }
    }
    const { checklist } = await this.onboarding.getForPerson(personId, locale);
    const notes = await this.notifications.list(user.userId, undefined, 5);
    return {
      firstName: person.firstName,
      personStatus: person.status,
      assignment: assignment
        ? {
            id: assignment.id,
            roleTitle: assignment.roleTitle,
            clientName: assignment.client.name,
            location: assignment.location,
            workMode: assignment.workMode,
            startDate: iso(assignment.startDate),
            endDate: isoOrNull(assignment.endDate),
          }
        : null,
      manager: person.manager
        ? {
            name: fullName(person.manager.staffProfile) || person.manager.email,
            email: person.manager.email,
            phone: person.manager.staffProfile?.phone ?? null,
          }
        : null,
      timesheetDue,
      onboarding:
        checklist && !checklist.completedAt
          ? {
              done: checklist.done,
              total: checklist.total,
              firstDayDate: checklist.firstDayDate,
              toDo: checklist.items.filter((i) => i.status === 'todo' || i.status === 'rejected')
                .length,
            }
          : null,
      // Leave balance arrives with Release 2 (LE-02); null hides the tile.
      tiles: { missionEnds: isoOrNull(assignment?.endDate), leaveBalanceDays: null },
      notifications: notes.data,
      unreadCount: notes.unreadCount,
    };
  }

  /** Privacy rights: download own data as JSON (files are listed with their metadata). */
  async exportData(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true,
        locale: true,
        createdAt: true,
        lastLoginAt: true,
        notificationPrefs: true,
        privacyAcceptedVersion: true,
        person: {
          include: {
            assignments: {
              include: {
                client: { select: { name: true } },
                timesheets: { include: { days: true } },
              },
            },
            documents: {
              include: {
                type: { select: { code: true } },
                file: {
                  select: {
                    originalName: true,
                    mimeType: true,
                    sizeBytes: true,
                    sha256: true,
                    createdAt: true,
                  },
                },
                acceptance: true,
              },
            },
          },
        },
        notifications: {
          select: { type: true, title: true, body: true, createdAt: true, readAt: true },
        },
      },
    });
    // Daily rates are WIRKY commercial data, not personal data of the consultant.
    const person = user.person
      ? {
          ...user.person,
          assignments: user.person.assignments.map(({ dailyRateMinor: _r, ...a }) => a),
        }
      : null;
    return { exportedAt: new Date().toISOString(), ...user, person };
  }
}

@ApiTags('me')
@ApiBearerAuth()
@AuditEntity('user')
@Controller('me')
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @ApiZodResponse(meSchema)
  get(@CurrentUser() user: AuthUser) {
    return this.me.me(user.userId);
  }

  @Patch()
  @ApiZodBody(updateMeSchema)
  @ApiZodResponse(meSchema)
  update(
    @CurrentUser() user: AuthUser,
    @Body(zod(updateMeSchema)) body: z.infer<typeof updateMeSchema>,
  ) {
    return this.me.update(user.userId, body);
  }

  @Get('home')
  @Roles('collaborator')
  @ApiZodResponse(homeSchema)
  home(@CurrentUser() user: AuthUser, @ReqLocale() locale: 'fr' | 'en') {
    return this.me.home(user, locale);
  }

  @Get('assignments')
  @Roles('collaborator')
  @ApiZodResponse(
    z.array(
      z.object({
        id: z.string(),
        roleTitle: z.string(),
        clientName: z.string(),
        location: z.string().nullable(),
        workMode: z.enum(WORK_MODES),
        startDate: z.string(),
        endDate: z.string().nullable(),
        status: z.enum(['planned', 'active', 'ended']),
        timesheetFrequency: z.enum(['weekly', 'monthly']),
      }),
    ),
  )
  async assignments(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.assignment.findMany({
      where: { personId: requirePerson(user) },
      include: { client: { select: { name: true } } },
      orderBy: { startDate: 'desc' },
    });
    // The daily rate is staff-only (AS-02).
    return rows.map((a) => ({
      id: a.id,
      roleTitle: a.roleTitle,
      clientName: a.client.name,
      location: a.location,
      workMode: a.workMode,
      startDate: iso(a.startDate),
      endDate: isoOrNull(a.endDate),
      status: a.status,
      timesheetFrequency: a.timesheetFrequency,
    }));
  }

  @Post('password')
  @HttpCode(200)
  @SkipAutoAudit()
  @ApiZodBody(changePasswordSchema)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body(zod(changePasswordSchema)) body: z.infer<typeof changePasswordSchema>,
  ) {
    await this.auth.changePassword(user.userId, body.currentPassword, body.newPassword);
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'auth.password_changed',
      entity: 'user',
      entityId: user.userId,
    });
    return { status: 'ok' };
  }

  @Post('privacy/accept')
  @HttpCode(200)
  @ApiZodBody(privacyAcceptSchema)
  async acceptPrivacy(
    @CurrentUser() user: AuthUser,
    @Body(zod(privacyAcceptSchema)) body: z.infer<typeof privacyAcceptSchema>,
  ) {
    await this.prisma.user.update({
      where: { id: user.userId },
      data: { privacyAcceptedVersion: body.version, privacyAcceptedAt: new Date() },
    });
    return this.me.me(user.userId);
  }

  @Get('export')
  async exportData(@CurrentUser() user: AuthUser) {
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'privacy.export',
      entity: 'user',
      entityId: user.userId,
    });
    return this.me.exportData(user.userId);
  }

  /** Deletion request; HR completes it within 30 days. Accounting records are anonymised, not deleted. */
  @Post('deletion-request')
  @HttpCode(200)
  async requestDeletion(@CurrentUser() user: AuthUser) {
    const u = await this.prisma.user.update({
      where: { id: user.userId },
      data: { deletionRequestedAt: new Date() },
      include: { person: true, staffProfile: true },
    });
    const name = fullName(u.person ?? u.staffProfile) || u.email;
    await this.notifications.notifyRoles(['hr'], 'deletion_request', {
      fr: {
        title: 'Demande de suppression de compte',
        body: `${name} demande la suppression de ses données (délai : 30 jours).`,
      },
      en: {
        title: 'Account deletion request',
        body: `${name} asked for their data to be deleted (within 30 days).`,
      },
      link: u.person ? `/people/${u.person.id}` : undefined,
    });
    return { status: 'requested', requestedAt: u.deletionRequestedAt!.toISOString() };
  }

  @Put('photo')
  @Roles('collaborator')
  @SkipAutoAudit()
  @ApiZodBody(profilePhotoSchema)
  @ApiZodResponse(meSchema)
  setPhoto(
    @CurrentUser() user: AuthUser,
    @Body(zod(profilePhotoSchema)) body: z.infer<typeof profilePhotoSchema>,
  ) {
    return this.me.setPhoto(user, body.fileId);
  }

  @Delete('photo')
  @Roles('collaborator')
  @SkipAutoAudit()
  @ApiZodResponse(meSchema)
  removePhoto(@CurrentUser() user: AuthUser) {
    return this.me.removePhoto(user);
  }

  @Post('logout-everywhere')
  @HttpCode(200)
  async logoutEverywhere(@CurrentUser() user: AuthUser) {
    await this.auth.revokeAllSessions(user.userId);
    return { status: 'ok' };
  }
}

@Module({
  imports: [AuthModule, TimesheetsModule, DocumentsModule],
  controllers: [MeController],
  providers: [MeService],
})
export class MeModule {}
