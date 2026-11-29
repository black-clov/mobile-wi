import { Injectable } from '@nestjs/common';
import { amountMinor, dayWorth, endOfMonth } from '@wirky/shared';
import ExcelJS from 'exceljs';
import { PrismaService } from '../../common/prisma.service';
import { dbDate, fullName, iso } from '../../common/util';

export interface ExportRow {
  consultant: string;
  employeeNumber: string;
  client: string;
  assignment: string;
  periodStart: string;
  periodEnd: string;
  daysWorked: number;
  dailyRate: number;
  currency: string;
  amountExclTax: number;
  approvedBy: string;
  approvedAt: string;
}

const HEADERS: [keyof ExportRow, string][] = [
  ['consultant', 'Consultant'],
  ['employeeNumber', 'Employee number'],
  ['client', 'Client'],
  ['assignment', 'Assignment'],
  ['periodStart', 'Period start'],
  ['periodEnd', 'Period end'],
  ['daysWorked', 'Days worked'],
  ['dailyRate', 'Daily rate'],
  ['currency', 'Currency'],
  ['amountExclTax', 'Amount excl. tax'],
  ['approvedBy', 'Approved by'],
  ['approvedAt', 'Approved at'],
];

/**
 * TS-11: approved timesheets for a month. A weekly timesheet that spans two months is split:
 * only the days inside the requested month are counted, so each month's invoice is exact.
 */
@Injectable()
export class ExportsService {
  constructor(private readonly prisma: PrismaService) {}

  async rows(month: string): Promise<ExportRow[]> {
    const start = `${month}-01`;
    const end = endOfMonth(start);
    const sheets = await this.prisma.timesheet.findMany({
      where: {
        status: 'approved',
        periodStart: { lte: dbDate(end) },
        periodEnd: { gte: dbDate(start) },
      },
      include: { days: true, assignment: { include: { person: true, client: true } } },
      orderBy: [{ periodStart: 'asc' }],
    });
    return sheets
      .map((ts) => {
        const inMonth = ts.days.filter((d) => iso(d.date) >= start && iso(d.date) <= end);
        const worked = inMonth.reduce((s, d) => s + dayWorth(d.value), 0);
        const a = ts.assignment;
        return {
          consultant: fullName(a.person),
          employeeNumber: a.person.employeeNumber ?? '',
          client: a.client.name,
          assignment: a.roleTitle,
          periodStart: iso(ts.periodStart) < start ? start : iso(ts.periodStart),
          periodEnd: iso(ts.periodEnd) > end ? end : iso(ts.periodEnd),
          daysWorked: worked,
          dailyRate: a.dailyRateMinor / 100,
          currency: a.currency,
          amountExclTax: amountMinor(worked, a.dailyRateMinor) / 100,
          approvedBy: ts.onBehalf
            ? `${ts.decidedByName ?? ''} (on behalf)`
            : (ts.decidedByName ?? ''),
          approvedAt: ts.decidedAt?.toISOString() ?? '',
        };
      })
      .sort((x, y) => x.client.localeCompare(y.client) || x.consultant.localeCompare(y.consultant));
  }

  toCsv(rows: ExportRow[]): string {
    const esc = (v: string | number) => {
      const s = String(v);
      // Neutralise spreadsheet formula injection.
      const safe = /^[=+\-@]/.test(s) && typeof v === 'string' ? `'${s}` : s;
      return /[",;\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = [HEADERS.map(([, h]) => h).join(',')];
    for (const r of rows) lines.push(HEADERS.map(([k]) => esc(r[k])).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  async toXlsx(rows: ExportRow[], month: string): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'WIRKY Connect';
    const ws = wb.addWorksheet(`Timesheets ${month}`);
    ws.columns = HEADERS.map(([key, header]) => ({
      header,
      key,
      width: Math.max(14, header.length + 4),
    }));
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF12203A' } };
    rows.forEach((r) => ws.addRow(r));
    ws.getColumn('dailyRate').numFmt = '#,##0.00';
    ws.getColumn('amountExclTax').numFmt = '#,##0.00';
    ws.getColumn('daysWorked').numFmt = '0.0';
    const total = ws.addRow({
      consultant: 'Total',
      daysWorked: rows.reduce((s, r) => s + r.daysWorked, 0),
    });
    total.font = { bold: true };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
