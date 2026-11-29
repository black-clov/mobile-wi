import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addDays, assignmentSchema } from '@wirky/shared';
import type { z } from 'zod';
import { AuditService } from '../../common/audit';
import { hasRole, type AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull, notFound } from '../../common/util';

type AssignmentInput = z.infer<typeof assignmentSchema>;

const include = {
  person: { include: { manager: { include: { staffProfile: true } } } },
  client: true,
  approvers: { include: { contact: true } },
} satisfies Prisma.AssignmentInclude;

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  private scope(user: AuthUser): Prisma.AssignmentWhereInput {
    if (
      hasRole(user, 'hr', 'finance', 'super_admin', 'recruiter') ||
      user.scopeAll.includes('delivery_manager')
    )
      return {};
    return { person: { managerId: user.userId } };
  }

  private view(a: Prisma.AssignmentGetPayload<{ include: typeof include }>, user: AuthUser) {
    const showRate = hasRole(user, 'delivery_manager', 'finance', 'super_admin', 'hr');
    return {
      id: a.id,
      personId: a.personId,
      personName: fullName(a.person),
      managerName: fullName(a.person.manager?.staffProfile) || null,
      clientId: a.clientId,
      clientName: a.client.name,
      roleTitle: a.roleTitle,
      startDate: iso(a.startDate),
      endDate: isoOrNull(a.endDate),
      workMode: a.workMode,
      location: a.location,
      timesheetFrequency: a.timesheetFrequency,
      dailyRateMinor: showRate ? a.dailyRateMinor : null,
      currency: a.currency,
      status: a.status,
      approvers: a.approvers.map((ap) => ({
        contactId: ap.contactId,
        name: ap.contact.name,
        email: ap.contact.email,
      })),
    };
  }

  async list(
    user: AuthUser,
    q: {
      status?: string;
      clientId?: string;
      personId?: string;
      endingWithinDays?: number;
      cursor?: string;
      limit: number;
    },
  ) {
    const today = this.clock.today();
    const where: Prisma.AssignmentWhereInput = {
      ...this.scope(user),
      ...(q.status ? { status: q.status as Prisma.EnumAssignmentStatusFilter['equals'] } : {}),
      ...(q.clientId ? { clientId: q.clientId } : {}),
      ...(q.personId ? { personId: q.personId } : {}),
      ...(q.endingWithinDays != null
        ? {
            status: 'active',
            endDate: { gte: dbDate(today), lte: dbDate(addDays(today, q.endingWithinDays)) },
          }
        : {}),
    };
    const rows = await this.prisma.assignment.findMany({
      where,
      include,
      orderBy:
        q.endingWithinDays != null
          ? [{ endDate: 'asc' }, { id: 'asc' }]
          : [{ startDate: 'desc' }, { id: 'asc' }],
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    const data = (hasMore ? rows.slice(0, q.limit) : rows).map((a) => this.view(a, user));
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null };
  }

  async get(user: AuthUser, id: string) {
    const a = await this.prisma.assignment.findFirst({
      where: { id, ...this.scope(user) },
      include,
    });
    if (!a) throw notFound('Assignment');
    return this.view(a, user);
  }

  private async validate(
    input: AssignmentInput,
    excludeId?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const person = await tx.person.findUnique({ where: { id: input.personId } });
    if (!person || person.deletedAt)
      throw new BadRequestException({
        title: 'Unknown consultant',
        errors: [{ field: 'personId', message: 'Not found' }],
      });
    const contacts = await tx.clientContact.findMany({
      where: { id: { in: input.approverContactIds }, clientId: input.clientId, deletedAt: null },
    });
    if (contacts.length !== input.approverContactIds.length) {
      throw new BadRequestException({
        title: 'Approvers must be contacts of the selected client',
        errors: [{ field: 'approverContactIds', message: 'Invalid approver' }],
      });
    }
    if (input.status === 'active') {
      // AS-03: zero or one active assignment per consultant.
      const other = await tx.assignment.findFirst({
        where: {
          personId: input.personId,
          status: 'active',
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
      });
      if (other)
        throw new ConflictException({
          title: 'This consultant already has an active assignment. End it first.',
          code: 'active_assignment_exists',
        });
    }
  }

  private data(input: AssignmentInput) {
    return {
      personId: input.personId,
      clientId: input.clientId,
      roleTitle: input.roleTitle,
      startDate: dbDate(input.startDate),
      endDate: input.endDate ? dbDate(input.endDate) : null,
      workMode: input.workMode,
      location: input.location ?? null,
      timesheetFrequency: input.timesheetFrequency,
      dailyRateMinor: input.dailyRateMinor,
      currency: input.currency,
      status: input.status,
    };
  }

  async create(user: AuthUser, input: AssignmentInput, tx?: Prisma.TransactionClient) {
    const run = async (t: Prisma.TransactionClient) => {
      await this.validate(input, undefined, t);
      const a = await t.assignment.create({
        data: {
          ...this.data(input),
          approvers: {
            create: input.approverContactIds.map((contactId, i) => ({
              contactId,
              isPrimary: i === 0,
            })),
          },
        },
      });
      if (input.status === 'active') {
        await t.person.updateMany({
          where: { id: input.personId, status: 'onboarding' },
          data: { status: 'consultant' },
        });
      }
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'assignment.create',
          entity: 'assignment',
          entityId: a.id,
          after: input,
        },
        t,
      );
      return a;
    };
    const a = tx ? await run(tx) : await this.prisma.$transaction(run);
    return tx ? a : this.get(user, a.id);
  }

  async update(user: AuthUser, id: string, input: AssignmentInput) {
    const before = await this.prisma.assignment.findFirst({
      where: { id, ...this.scope(user) },
      include: { approvers: true },
    });
    if (!before) throw notFound('Assignment');
    await this.prisma.$transaction(async (tx) => {
      await this.validate(input, id, tx);
      await tx.assignment.update({ where: { id }, data: this.data(input) });
      await tx.assignmentApprover.deleteMany({ where: { assignmentId: id } });
      await tx.assignmentApprover.createMany({
        data: input.approverContactIds.map((contactId, i) => ({
          assignmentId: id,
          contactId,
          isPrimary: i === 0,
        })),
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'assignment.update',
          entity: 'assignment',
          entityId: id,
          before,
          after: input,
        },
        tx,
      );
    });
    return this.get(user, id);
  }
}
