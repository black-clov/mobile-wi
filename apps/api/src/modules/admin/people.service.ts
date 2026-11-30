import { ConflictException, Injectable } from '@nestjs/common';
import type { Prisma, RoleCode } from '@prisma/client';
import { createPersonSchema, updatePersonSchema } from '@wirky/shared';
import type { z } from 'zod';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull, notFound } from '../../common/util';
import { AuthService } from '../auth/auth.service';
import { OnboardingService } from '../documents/onboarding.service';

type CreatePerson = z.infer<typeof createPersonSchema>;
type UpdatePerson = z.infer<typeof updatePersonSchema>;

/** AU-06: one account for life; every collaborator (new hire or active) uses the app (ADR 0011). */
export function roleForStatus(status: string): RoleCode | null {
  if (status === 'onboarding' || status === 'active') return 'collaborator';
  return null; // alumni keep their account but lose app roles
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly onboarding: OnboardingService,
    private readonly audit: AuditService,
  ) {}

  /** Delivery managers see only their portfolio; recruiters only new hires and the people they follow unless "all". */
  scope(user: AuthUser): Prisma.PersonWhereInput {
    if (hasRole(user, 'hr', 'super_admin', 'finance')) return {};
    if (hasRole(user, 'delivery_manager') && !user.scopeAll.includes('delivery_manager'))
      return { managerId: user.userId };
    if (
      hasRole(user, 'recruiter') &&
      !hasRole(user, 'delivery_manager') &&
      !user.scopeAll.includes('recruiter')
    )
      return { OR: [{ status: 'onboarding' }, { hrContactId: user.userId }] };
    return {};
  }

  async list(
    user: AuthUser,
    q: { search?: string; status?: string; managerId?: string; cursor?: string; limit: number },
  ) {
    const where: Prisma.PersonWhereInput = {
      deletedAt: null,
      ...this.scope(user),
      ...(q.status ? { status: q.status as Prisma.EnumPersonStatusFilter['equals'] } : {}),
      ...(q.managerId ? { managerId: q.managerId } : {}),
      ...(q.search
        ? {
            OR: [
              { firstName: { contains: q.search, mode: 'insensitive' } },
              { lastName: { contains: q.search, mode: 'insensitive' } },
              { employeeNumber: { contains: q.search, mode: 'insensitive' } },
              { user: { email: { contains: q.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const rows = await this.prisma.person.findMany({
      where,
      include: {
        user: { select: { email: true, lastLoginAt: true, passwordHash: true } },
        manager: { include: { staffProfile: true } },
        assignments: {
          where: { status: 'active' },
          include: { client: { select: { name: true } } },
          take: 1,
        },
      },
      orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const data = (hasMore ? rows.slice(0, q.limit) : rows).map((p) => ({
      id: p.id,
      name: fullName(p),
      email: p.user.email,
      employeeNumber: p.employeeNumber,
      status: p.status,
      entity: p.entity,
      managerName: fullName(p.manager?.staffProfile) || null,
      currentAssignment: p.assignments[0]
        ? `${p.assignments[0].roleTitle} · ${p.assignments[0].client.name}`
        : null,
      invitationAccepted: !!p.user.passwordHash,
      lastLoginAt: p.user.lastLoginAt?.toISOString() ?? null,
    }));
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
  }

  async get(user: AuthUser, id: string) {
    const p = await this.prisma.person.findFirst({
      where: { id, ...this.scope(user) },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            locale: true,
            lastLoginAt: true,
            isActive: true,
            passwordHash: true,
            deletionRequestedAt: true,
          },
        },
        manager: { include: { staffProfile: true } },
        assignments: {
          include: { client: true, approvers: { include: { contact: true } } },
          orderBy: { startDate: 'desc' },
        },
      },
    });
    if (!p) throw notFound('Person');
    const showRates = hasRole(user, 'delivery_manager', 'finance', 'super_admin', 'hr');
    return {
      id: p.id,
      userId: p.user.id,
      firstName: p.firstName,
      lastName: p.lastName,
      email: p.user.email,
      phone: p.phone,
      employeeNumber: p.employeeNumber,
      status: p.status,
      entity: p.entity,
      locale: p.user.locale,
      managerId: p.managerId,
      managerName: fullName(p.manager?.staffProfile) || null,
      invitationAccepted: !!p.user.passwordHash,
      isActive: p.user.isActive,
      lastLoginAt: p.user.lastLoginAt?.toISOString() ?? null,
      deletionRequestedAt: p.user.deletionRequestedAt?.toISOString() ?? null,
      assignments: p.assignments.map((a) => ({
        id: a.id,
        roleTitle: a.roleTitle,
        clientId: a.clientId,
        clientName: a.client.name,
        startDate: iso(a.startDate),
        endDate: isoOrNull(a.endDate),
        status: a.status,
        workMode: a.workMode,
        timesheetFrequency: a.timesheetFrequency,
        dailyRateMinor: showRates ? a.dailyRateMinor : null,
        currency: a.currency,
        approvers: a.approvers.map((ap) => ({
          id: ap.contactId,
          name: ap.contact.name,
          email: ap.contact.email,
        })),
      })),
    };
  }

  async create(staff: AuthUser, input: CreatePerson) {
    const existing = await this.prisma.user.findUnique({ where: { email: input.email } });
    if (existing)
      throw new ConflictException({
        title: 'A user with this email already exists',
        code: 'email_taken',
      });
    const role = roleForStatus(input.status);
    const person = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          locale: input.locale,
          roles: role ? { create: { role } } : undefined,
        },
      });
      const p = await tx.person.create({
        data: {
          userId: user.id,
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone ?? null,
          employeeNumber: input.employeeNumber || null,
          status: input.status,
          entity: input.entity,
          managerId: input.managerId ?? null,
        },
      });
      if (input.onboardingTemplateId) {
        await this.onboarding.createFromTemplate(
          p.id,
          input.onboardingTemplateId,
          input.firstDayDate ?? null,
          tx,
        );
      }
      await this.audit.log(
        {
          actorType: 'user',
          actorId: staff.userId,
          action: 'person.create',
          entity: 'person',
          entityId: p.id,
          after: { ...input },
        },
        tx,
      );
      return p;
    });
    if (input.sendInvitation) await this.auth.sendInvitation(person.userId);
    return this.get({ ...staff, roles: ['super_admin'] }, person.id);
  }

  async update(staff: AuthUser, id: string, input: UpdatePerson) {
    const before = await this.prisma.person.findFirst({
      where: { id, ...this.scope(staff) },
      include: { user: { include: { roles: true } } },
    });
    if (!before) throw notFound('Person');
    await this.prisma.$transaction(async (tx) => {
      await tx.person.update({
        where: { id },
        data: {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone,
          employeeNumber: input.employeeNumber === '' ? null : input.employeeNumber,
          status: input.status,
          entity: input.entity,
          managerId: input.managerId,
        },
      });
      if (input.locale)
        await tx.user.update({ where: { id: before.userId }, data: { locale: input.locale } });
      if (input.status && input.status !== before.status) {
        // AU-06: status moves onboarding → active → alumni on the same account.
        await tx.userRole.deleteMany({
          where: { userId: before.userId, role: 'collaborator' },
        });
        const role = roleForStatus(input.status);
        if (role) await tx.userRole.create({ data: { userId: before.userId, role } });
      }
      if (input.firstDayDate !== undefined) {
        const cl = await tx.onboardingChecklist.findFirst({
          where: { personId: id },
          orderBy: { createdAt: 'desc' },
        });
        if (cl)
          await tx.onboardingChecklist.update({
            where: { id: cl.id },
            data: { firstDayDate: input.firstDayDate ? dbDate(input.firstDayDate) : null },
          });
      }
      await this.audit.log(
        {
          actorType: 'user',
          actorId: staff.userId,
          action: 'person.update',
          entity: 'person',
          entityId: id,
          before: { ...before, user: undefined },
          after: input,
        },
        tx,
      );
    });
    return this.get(staff, id);
  }

  async startOnboarding(
    staff: AuthUser,
    id: string,
    templateId: string,
    firstDayDate: string | null,
  ) {
    const p = await this.prisma.person.findFirst({ where: { id, ...this.scope(staff) } });
    if (!p) throw notFound('Person');
    const cl = await this.onboarding.createFromTemplate(id, templateId, firstDayDate);
    await this.audit.log({
      actorType: 'user',
      actorId: staff.userId,
      action: 'onboarding.start',
      entity: 'person',
      entityId: id,
      after: { templateId, firstDayDate },
    });
    return { checklistId: cl.id };
  }

  async resendInvitation(staff: AuthUser, id: string) {
    const p = await this.prisma.person.findFirst({ where: { id, ...this.scope(staff) } });
    if (!p) throw notFound('Person');
    await this.auth.sendInvitation(p.userId);
    await this.audit.log({
      actorType: 'user',
      actorId: staff.userId,
      action: 'person.invite',
      entity: 'person',
      entityId: id,
    });
    return { status: 'sent' };
  }

  /**
   * Completes a deletion request: personal fields are anonymised, the account is closed,
   * timesheets stay for accounting (section 8 / privacy requirements).
   */
  async anonymise(staff: AuthUser, id: string) {
    const p = await this.prisma.person.findUnique({ where: { id } });
    if (!p || p.deletedAt) throw notFound('Person');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.person.update({
        where: { id },
        data: {
          firstName: 'Anonymised',
          lastName: `#${id.slice(0, 8)}`,
          phone: null,
          status: 'alumni',
          deletedAt: now,
        },
      });
      await tx.user.update({
        where: { id: p.userId },
        data: {
          email: `deleted+${p.userId}@wirky.invalid`,
          passwordHash: null,
          totpSecret: null,
          isActive: false,
          deletedAt: now,
        },
      });
      await tx.userRole.deleteMany({ where: { userId: p.userId } });
      await tx.refreshToken.updateMany({
        where: { userId: p.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.document.updateMany({ where: { personId: id }, data: { deletedAt: now } });
      await tx.notification.deleteMany({ where: { userId: p.userId } });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: staff.userId,
          action: 'person.anonymise',
          entity: 'person',
          entityId: id,
        },
        tx,
      );
    });
    return { id, anonymised: true };
  }
}
