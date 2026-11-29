import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

/** Event names used for the section 1 metrics (AN-01). */
export type AnalyticsName =
  | 'login'
  | 'timesheet_submitted'
  | 'timesheet_approved'
  | 'timesheet_rejected'
  | 'timesheet_approved_on_behalf'
  | 'document_uploaded'
  | 'document_reviewed'
  | 'onboarding_completed'
  | 'contract_accepted';

/** AN-01. Properties must never contain document contents or free-text notes. */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);
  constructor(private readonly prisma: PrismaService) {}

  async track(
    name: AnalyticsName,
    userId: string | null,
    properties: Record<string, string | number | boolean | null> = {},
  ): Promise<void> {
    try {
      await this.prisma.analyticsEvent.create({
        data: { name, userId, properties: properties as Prisma.InputJsonValue },
      });
    } catch (err) {
      this.logger.warn(`Analytics event "${name}" not stored: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AnalyticsService], exports: [AnalyticsService] })
export class AnalyticsModule {}
