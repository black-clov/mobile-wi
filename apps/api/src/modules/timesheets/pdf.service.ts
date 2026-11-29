import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { escapeHtml } from '@wirky/emails';
import { daysWorked } from '@wirky/shared';
import type { Browser } from 'playwright';
import { randomUUID } from 'node:crypto';
import { AuditService } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { PrismaService } from '../../common/prisma.service';
import { JobRegistry } from '../../common/queue';
import { StorageService } from '../../common/storage.service';
import { formatPeriod, fullName, iso } from '../../common/util';
import { timesheetInclude, type TimesheetWithRelations } from './timesheet-view';

const VALUE_LABEL = { full: 'Journée complète', half: 'Demi-journée', off: 'Absent' } as const;
const OFF_LABEL = {
  leave: 'Congé',
  sick: 'Maladie',
  public_holiday: 'Jour férié',
  other: 'Autre',
} as const;
const LOCATION_LABEL = { on_site: 'Sur site', remote: 'À distance' } as const;

/** TS-12: branded PDF of each approved timesheet, rendered with headless Chromium and stored privately. */
@Injectable()
export class PdfService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PdfService.name);
  private browser?: Browser;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly registry: JobRegistry,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    this.registry.register('timesheets.pdf', (d) => this.generate(String(d.timesheetId)));
  }

  async onModuleDestroy(): Promise<void> {
    await this.browser?.close();
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browser?.isConnected()) {
      const { chromium } = await import('playwright');
      this.browser = await chromium.launch({ args: ['--no-sandbox'] });
    }
    return this.browser;
  }

  async generate(timesheetId: string): Promise<{ fileId: string }> {
    const ts = await this.prisma.timesheet.findUniqueOrThrow({
      where: { id: timesheetId },
      include: timesheetInclude,
    });
    if (ts.status !== 'approved') throw new Error('Only approved timesheets get a PDF');
    if (ts.pdfFileId) return { fileId: ts.pdfFileId };

    const page = await (await this.getBrowser()).newPage();
    let pdf: Buffer;
    try {
      await page.setContent(this.html(ts), { waitUntil: 'load' });
      pdf = Buffer.from(
        await page.pdf({
          format: 'A4',
          printBackground: true,
          margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' },
        }),
      );
    } finally {
      await page.close();
    }
    const key = `timesheets/${ts.id}/${randomUUID()}.pdf`;
    await this.storage.put(key, pdf, 'application/pdf');
    const name = `timesheet-${fullName(ts.assignment.person).replace(/\s+/g, '-')}-${iso(ts.periodStart)}.pdf`;
    const file = await this.prisma.file.create({
      data: {
        storageKey: key,
        originalName: name,
        mimeType: 'application/pdf',
        sizeBytes: pdf.length,
        sha256: sha256(pdf),
        confirmedAt: new Date(),
        scanStatus: 'clean',
      },
    });
    await this.prisma.timesheet.update({ where: { id: ts.id }, data: { pdfFileId: file.id } });
    await this.audit.log({
      actorType: 'system',
      action: 'timesheet.pdf_generated',
      entity: 'timesheet',
      entityId: ts.id,
      after: { fileId: file.id },
    });
    this.logger.log(`PDF generated for timesheet ${ts.id}`);
    return { fileId: file.id };
  }

  html(ts: TimesheetWithRelations): string {
    const e = escapeHtml;
    const rows = ts.days
      .map((d) => {
        const date = new Intl.DateTimeFormat('fr-FR', {
          timeZone: 'UTC',
          weekday: 'short',
          day: '2-digit',
          month: 'short',
        }).format(d.date);
        const value = d.value ? VALUE_LABEL[d.value] : '—';
        const detail =
          d.value === 'off' && d.offReason
            ? OFF_LABEL[d.offReason]
            : d.location
              ? LOCATION_LABEL[d.location]
              : '';
        const worth = d.value === 'full' ? '1' : d.value === 'half' ? '0,5' : '0';
        return `<tr><td>${e(date)}</td><td>${e(value)}</td><td>${e(detail)}</td><td class="num">${worth}</td></tr>`;
      })
      .join('');
    const person = ts.assignment.person;
    const decided = ts.decidedAt
      ? new Intl.DateTimeFormat('fr-FR', {
          dateStyle: 'long',
          timeStyle: 'short',
          timeZone: 'Africa/Casablanca',
        }).format(ts.decidedAt)
      : '';
    const approver = ts.onBehalf
      ? `${ts.decidedByName ?? ''} (WIRKY, pour le compte du client)`
      : (ts.decidedByName ?? '');
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>
      body{font-family:Poppins,Arial,sans-serif;color:#171717;font-size:12px}
      .brand{display:inline-block;background:#171717;color:#FFFFFF;border-radius:999px;padding:8px 18px;font-size:20px;font-weight:700;margin-bottom:8px}.brand span{color:#FDBB30}
      .card{background:#171717;color:#FFFFFF;border-radius:14px;padding:16px 18px;margin:16px 0}
      .card h1{margin:0 0 6px;font-size:18px}.muted{color:rgba(255,255,255,0.72)}
      table{width:100%;border-collapse:collapse;margin-top:8px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid #F4F4F4}
      th{color:#5F5270;font-weight:600}.num{text-align:right}.total td{font-weight:700;border-bottom:none}
      .grid{display:flex;gap:24px;margin-top:18px}.grid div{flex:1}.label{color:#5F5270;font-size:11px;text-transform:uppercase;letter-spacing:.04em}
      .stamp{margin-top:22px;padding:12px 14px;border:1.5px solid #1E7A55;border-radius:10px;color:#17603F}
    </style></head><body>
      <div class="brand">WIRKY <span>Connect</span></div>
      <div style="color:#5F5270">Feuille de temps / Timesheet</div>
      <div class="card"><h1>${e(ts.assignment.roleTitle)}</h1>
        <div class="muted">${e(fullName(person))} · ${e(ts.assignment.client.name)} · ${e(formatPeriod(iso(ts.periodStart), iso(ts.periodEnd), 'fr'))}</div></div>
      <table><thead><tr><th>Jour</th><th>Présence</th><th>Détail</th><th class="num">Jours</th></tr></thead>
      <tbody>${rows}<tr class="total"><td colspan="3">Total jours travaillés</td><td class="num">${String(daysWorked(ts.days)).replace('.', ',')}</td></tr></tbody></table>
      <div class="grid">
        <div><div class="label">Consultant</div>${e(fullName(person))}${person.employeeNumber ? ` · ${e(person.employeeNumber)}` : ''}</div>
        <div><div class="label">Client</div>${e(ts.assignment.client.legalName ?? ts.assignment.client.name)}</div>
      </div>
      <div class="stamp"><strong>Validée</strong> par ${e(approver)} le ${e(decided)}</div>
    </body></html>`;
  }
}
