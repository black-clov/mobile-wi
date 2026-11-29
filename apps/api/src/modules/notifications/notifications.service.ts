import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ESSENTIAL_NOTIFICATION_TYPES, type NotificationType } from '@wirky/shared';
import { MailService, type TemplateName, type TemplateVars } from '../../common/mail.service';
import { PrismaService } from '../../common/prisma.service';

export interface NotifyContent {
  fr: { title: string; body: string };
  en: { title: string; body: string };
  /** Deep link inside the app (M8), e.g. "/timesheet" or "/onboarding". */
  link?: string;
}

export interface NotifyEmail<N extends TemplateName = TemplateName> {
  template: N;
  vars: TemplateVars<N>;
}

/** NO-01/NO-02/NO-03: in-app notification centre plus transactional email; essential types cannot be muted. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  isMuted(prefs: Prisma.JsonValue, type: NotificationType): boolean {
    if (ESSENTIAL_NOTIFICATION_TYPES.includes(type)) return false;
    const muted = (prefs as { mutedTypes?: string[] } | null)?.mutedTypes ?? [];
    return muted.includes(type);
  }

  async notify<N extends TemplateName>(
    userId: string,
    type: NotificationType,
    content: NotifyContent,
    email?: NotifyEmail<N>,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, locale: true, notificationPrefs: true, isActive: true },
    });
    if (!user || !user.isActive) return;
    if (this.isMuted(user.notificationPrefs, type)) return;

    const text = content[user.locale];
    await this.prisma.notification.create({
      data: { userId, type, title: text.title, body: text.body, link: content.link ?? null },
    });
    if (email) await this.mail.send(user.email, email.template, user.locale, email.vars);
  }

  /** Notifies every active user holding one of the roles (e.g. all HR officers). */
  async notifyRoles(
    roles: ('hr' | 'super_admin' | 'delivery_manager' | 'finance')[],
    type: NotificationType,
    content: NotifyContent,
  ): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { isActive: true, deletedAt: null, roles: { some: { role: { in: roles } } } },
      select: { id: true },
    });
    for (const u of users) await this.notify(u.id, type, content);
  }

  async list(userId: string, cursor: string | undefined, limit: number) {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const unreadCount = await this.prisma.notification.count({ where: { userId, readAt: null } });
    const hasMore = rows.length > limit;
    const data = (hasMore ? rows.slice(0, limit) : rows).map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      link: n.link,
      readAt: n.readAt?.toISOString() ?? null,
      createdAt: n.createdAt.toISOString(),
    }));
    return { data, nextCursor: hasMore ? data[data.length - 1]!.id : null, unreadCount };
  }

  async markRead(userId: string, ids: string[] | undefined): Promise<{ updated: number }> {
    const r = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return { updated: r.count };
  }
}
