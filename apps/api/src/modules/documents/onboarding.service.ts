import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addDays, type ChecklistItemStatus } from '@wirky/shared';
import { AnalyticsService } from '../../common/analytics.service';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso, isoOrNull, notFound } from '../../common/util';
import { NotificationsService } from '../notifications/notifications.service';

const checklistInclude = {
  items: { orderBy: { position: 'asc' }, include: { documentType: true } },
  person: {
    include: {
      documents: {
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        include: { acceptance: true },
      },
    },
  },
} satisfies Prisma.OnboardingChecklistInclude;

type ChecklistWithRelations = Prisma.OnboardingChecklistGetPayload<{
  include: typeof checklistInclude;
}>;

export interface ChecklistItemView {
  id: string;
  label: string;
  documentTypeId: string | null;
  uploader: 'person' | 'staff';
  isContract: boolean;
  required: boolean;
  formats: string[];
  hasExpiry: boolean;
  status: ChecklistItemStatus;
  rejectionReason: string | null;
  documentId: string | null;
  fileId: string | null;
  dueDate: string | null;
}

/** DO-02: onboarding checklist built from a template, with derived item statuses and progress. */
@Injectable()
export class OnboardingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly analytics: AnalyticsService,
  ) {}

  async createFromTemplate(
    personId: string,
    templateId: string,
    firstDayDate: string | null,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const template = await tx.onboardingTemplate.findUnique({
      where: { id: templateId },
      include: { items: { orderBy: { position: 'asc' } } },
    });
    if (!template) throw notFound('Onboarding template');
    return tx.onboardingChecklist.create({
      data: {
        personId,
        templateId,
        firstDayDate: firstDayDate ? dbDate(firstDayDate) : null,
        items: {
          create: template.items.map((it, i) => ({
            documentTypeId: it.documentTypeId,
            taskLabel: it.taskLabel,
            position: i,
            dueDate: firstDayDate ? dbDate(addDays(firstDayDate, it.dueOffsetDays)) : null,
          })),
        },
      },
    });
  }

  private itemView(
    cl: ChecklistWithRelations,
    item: ChecklistWithRelations['items'][number],
    locale: 'fr' | 'en',
  ): ChecklistItemView {
    const type = item.documentType;
    if (!type) {
      return {
        id: item.id,
        label: item.taskLabel ?? '',
        documentTypeId: null,
        uploader: 'staff',
        isContract: false,
        required: true,
        formats: [],
        hasExpiry: false,
        status: item.doneAt ? 'done' : 'staff_pending',
        rejectionReason: null,
        documentId: null,
        fileId: null,
        dueDate: isoOrNull(item.dueDate),
      };
    }
    const doc = cl.person.documents.find((d) => d.typeId === type.id);
    let status: ChecklistItemStatus;
    if (!doc) status = type.uploader === 'staff' ? 'staff_pending' : 'todo';
    else if (doc.status === 'pending') status = type.isContract ? 'todo' : 'staff_pending';
    else status = doc.status;
    return {
      id: item.id,
      label: locale === 'fr' ? type.labelFr : type.labelEn,
      documentTypeId: type.id,
      uploader: type.uploader,
      isContract: type.isContract,
      required: type.required,
      formats: type.formats,
      hasExpiry: type.hasExpiry,
      status,
      rejectionReason: doc?.status === 'rejected' ? doc.rejectionReason : null,
      documentId: doc?.id ?? null,
      fileId: doc?.fileId ?? null,
      dueDate: isoOrNull(item.dueDate),
    };
  }

  view(cl: ChecklistWithRelations, locale: 'fr' | 'en') {
    const items = cl.items.map((it) => this.itemView(cl, it, locale));
    const counted = items.filter((i) => i.required);
    return {
      id: cl.id,
      personName: fullName(cl.person),
      firstDayDate: isoOrNull(cl.firstDayDate),
      completedAt: cl.completedAt?.toISOString() ?? null,
      total: counted.length,
      done: counted.filter((i) => i.status === 'accepted' || i.status === 'done').length,
      items,
    };
  }

  async latestForPerson(personId: string) {
    return this.prisma.onboardingChecklist.findFirst({
      where: { personId },
      orderBy: { createdAt: 'desc' },
      include: checklistInclude,
    });
  }

  async getForPerson(personId: string, locale: 'fr' | 'en') {
    const cl = await this.latestForPerson(personId);
    return { checklist: cl ? this.view(cl, locale) : null };
  }

  /** Flow 2: when all required items are accepted, the checklist is complete and HR is notified. */
  async checkCompletion(personId: string): Promise<void> {
    const cl = await this.latestForPerson(personId);
    if (!cl || cl.completedAt) return;
    const v = this.view(cl, 'en');
    if (v.total === 0 || v.done < v.total) return;
    await this.prisma.onboardingChecklist.update({
      where: { id: cl.id },
      data: { completedAt: new Date() },
    });
    const name = fullName(cl.person);
    await this.notifications.notifyRoles(['hr'], 'onboarding_complete', {
      fr: { title: 'Dossier complet', body: `${name} a terminé son intégration.` },
      en: { title: 'Onboarding file complete', body: `${name} has completed onboarding.` },
      link: `/people/${personId}`,
    });
    const days = (Date.now() - cl.createdAt.getTime()) / 86_400_000;
    await this.analytics.track('onboarding_completed', cl.person.userId, {
      daysToComplete: Math.round(days * 10) / 10,
    });
  }

  async markTaskDone(itemId: string, done: boolean) {
    const item = await this.prisma.onboardingChecklistItem.findUnique({
      where: { id: itemId },
      include: { checklist: true },
    });
    if (!item || item.documentTypeId) throw notFound('Checklist task');
    await this.prisma.onboardingChecklistItem.update({
      where: { id: itemId },
      data: { doneAt: done ? new Date() : null },
    });
    await this.checkCompletion(item.checklist.personId);
    return { id: itemId, done };
  }

  firstDay(cl: { firstDayDate: Date | null }): string | null {
    return cl.firstDayDate ? iso(cl.firstDayDate) : null;
  }
}
