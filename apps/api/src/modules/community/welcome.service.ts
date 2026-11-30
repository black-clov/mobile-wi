import { Injectable } from '@nestjs/common';
import type { FirstDayPlanInput } from '@wirky/shared';
import type { z } from 'zod';
import type { welcomeProfileSchema } from '@wirky/shared';
import { AuditService } from '../../common/audit';
import type { AuthUser } from '../../common/auth';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull, notFound } from '../../common/util';
import { OnboardingService } from '../documents/onboarding.service';

const planInclude = { items: { orderBy: { position: 'asc' } } } as const;

/**
 * Step 1 · "Welcome to WIRKY" and "Your first day" (V1 intranet, screens 1–2).
 * HR prepares the plan and the HR contact; the new joiner reads them in the app.
 */
@Injectable()
export class WelcomeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly onboarding: OnboardingService,
    private readonly audit: AuditService,
  ) {}

  /** Screen 1: start date, job, HR contact and what is left in the onboarding file. */
  async welcome(personId: string, locale: 'fr' | 'en') {
    const person = await this.prisma.person.findUniqueOrThrow({
      where: { id: personId },
      include: {
        hrContact: { include: { staffProfile: true } },
        firstDay: true,
        assignments: { where: { status: 'active' }, take: 1 },
      },
    });
    const { checklist } = await this.onboarding.getForPerson(personId, locale);
    const contact = person.hrContact;
    const remaining =
      checklist?.items
        .filter((i) => i.required && (i.status === 'todo' || i.status === 'rejected'))
        .map((i) => i.label) ?? [];
    return {
      firstName: person.firstName,
      jobTitle: person.jobTitle ?? person.assignments[0]?.roleTitle ?? null,
      team: person.team,
      startDate: isoOrNull(person.firstDay?.date ?? null) ?? checklist?.firstDayDate ?? null,
      hrContact: contact
        ? {
            userId: contact.id,
            name: fullName(contact.staffProfile) || contact.email,
            jobTitle: contact.staffProfile?.jobTitle ?? null,
            welcomeNote: contact.staffProfile?.welcomeNote ?? null,
            email: contact.email,
          }
        : null,
      onboarding: checklist
        ? {
            done: checklist.done,
            total: checklist.total,
            remaining,
            completed: !!checklist.completedAt,
          }
        : null,
      hasFirstDayPlan: !!person.firstDay,
    };
  }

  private planView(plan: Awaited<ReturnType<WelcomeService['loadPlan']>>) {
    if (!plan) return null;
    return {
      date: iso(plan.date),
      locationLabel: plan.locationLabel,
      address: plan.address,
      arrivalTime: plan.arrivalTime,
      meetingPoint: plan.meetingPoint,
      bring: plan.bring,
      items: plan.items.map((i) => ({
        time: i.time,
        title: i.title,
        subtitle: i.subtitle,
        highlight: i.highlight,
      })),
    };
  }

  private loadPlan(personId: string) {
    return this.prisma.firstDayPlan.findUnique({ where: { personId }, include: planInclude });
  }

  /** Screen 2: the person's own first-day plan (or null if HR has not prepared it yet). */
  async firstDay(personId: string) {
    return { plan: this.planView(await this.loadPlan(personId)) };
  }

  // ───── Back-office (HR) ─────

  async adminGet(personId: string) {
    const person = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!person || person.deletedAt) throw notFound('Person');
    return {
      jobTitle: person.jobTitle,
      team: person.team,
      hrContactId: person.hrContactId,
      plan: this.planView(await this.loadPlan(personId)),
    };
  }

  async savePlan(user: AuthUser, personId: string, input: FirstDayPlanInput) {
    const person = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!person || person.deletedAt) throw notFound('Person');
    const before = await this.loadPlan(personId);
    const data = {
      date: dbDate(input.date),
      locationLabel: input.locationLabel,
      address: input.address ?? null,
      arrivalTime: input.arrivalTime,
      meetingPoint: input.meetingPoint ?? null,
      bring: input.bring,
    };
    await this.prisma.$transaction(async (tx) => {
      const plan = await tx.firstDayPlan.upsert({
        where: { personId },
        create: { personId, ...data },
        update: data,
      });
      await tx.firstDayItem.deleteMany({ where: { planId: plan.id } });
      await tx.firstDayItem.createMany({
        data: input.items.map((it, position) => ({
          planId: plan.id,
          time: it.time,
          title: it.title,
          subtitle: it.subtitle ?? null,
          highlight: it.highlight,
          position,
        })),
      });
      // Keep the onboarding checklist's first-day date in line with the plan.
      await tx.onboardingChecklist.updateMany({
        where: { personId, completedAt: null },
        data: { firstDayDate: data.date },
      });
      await this.audit.log(
        {
          actorType: 'user',
          actorId: user.userId,
          action: 'first_day.save',
          entity: 'person',
          entityId: personId,
          before: this.planView(before),
          after: input,
        },
        tx,
      );
    });
    return this.adminGet(personId);
  }

  async saveProfile(user: AuthUser, personId: string, input: z.infer<typeof welcomeProfileSchema>) {
    const person = await this.prisma.person.findUnique({ where: { id: personId } });
    if (!person || person.deletedAt) throw notFound('Person');
    if (input.hrContactId) {
      const staff = await this.prisma.user.findFirst({
        where: { id: input.hrContactId, isActive: true, staffProfile: { isNot: null } },
      });
      if (!staff) throw notFound('HR contact');
    }
    await this.prisma.person.update({
      where: { id: personId },
      data: { jobTitle: input.jobTitle, team: input.team, hrContactId: input.hrContactId },
    });
    await this.audit.log({
      actorType: 'user',
      actorId: user.userId,
      action: 'person.welcome_profile',
      entity: 'person',
      entityId: personId,
      before: { jobTitle: person.jobTitle, team: person.team, hrContactId: person.hrContactId },
      after: input,
    });
    return this.adminGet(personId);
  }
}
