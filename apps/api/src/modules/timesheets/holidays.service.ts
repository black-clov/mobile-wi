import { Injectable } from '@nestjs/common';
import { COUNTRY_BY_ENTITY, type Entity } from '@wirky/shared';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, iso } from '../../common/util';

/** TS-03: staff-editable public-holiday calendar. */
@Injectable()
export class HolidaysService {
  constructor(private readonly prisma: PrismaService) {}

  async map(
    entity: Entity,
    from: string,
    to: string,
  ): Promise<Map<string, { labelFr: string; labelEn: string }>> {
    const rows = await this.prisma.publicHoliday.findMany({
      where: { country: COUNTRY_BY_ENTITY[entity], date: { gte: dbDate(from), lte: dbDate(to) } },
    });
    return new Map(rows.map((r) => [iso(r.date), { labelFr: r.labelFr, labelEn: r.labelEn }]));
  }

  async set(country: 'MA' | 'PT', from: string, to: string): Promise<Set<string>> {
    const rows = await this.prisma.publicHoliday.findMany({
      where: { country, date: { gte: dbDate(from), lte: dbDate(to) } },
      select: { date: true },
    });
    return new Set(rows.map((r) => iso(r.date)));
  }
}
