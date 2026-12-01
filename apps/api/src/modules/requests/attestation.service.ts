import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { AttestationSettings, Person } from '@prisma/client';
import { escapeHtml } from '@wirky/emails';
import type { Browser } from 'playwright';
import { randomUUID } from 'node:crypto';
import { Clock } from '../../common/clock';
import { sha256 } from '../../common/crypto';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/storage.service';
import { fullName, iso } from '../../common/util';

/** What stops an attestation from being generated at once (HR then handles the request). */
export type AttestationGap = 'job_title' | 'hire_date' | 'not_started' | 'company_details';

const TEXT = {
  fr: {
    title: 'Attestation de travail',
    body: (o: Vars) =>
      `Nous soussignés, <strong>${o.company}</strong>, ${o.address}, attestons que <strong>${o.name}</strong>` +
      `${o.number ? `, matricule ${o.number},` : ''} fait partie de notre personnel depuis le ` +
      `<strong>${o.since}</strong> et occupe à ce jour le poste de <strong>${o.job}</strong>.`,
    purpose:
      'Cette attestation est délivrée à la demande de l’intéressé(e) pour servir et valoir ce que de droit.',
    done: (city: string, date: string) => `Fait à ${city}, le ${date}.`,
    footer: (ref: string) =>
      `Document généré électroniquement par WIRKY Connect · Référence ${ref}. ` +
      'Pour vérifier son authenticité, contactez les ressources humaines de WIRKY en indiquant cette référence.',
  },
  en: {
    title: 'Employment certificate',
    body: (o: Vars) =>
      `We, <strong>${o.company}</strong>, ${o.address}, certify that <strong>${o.name}</strong>` +
      `${o.number ? `, employee number ${o.number},` : ''} has been employed by our company since ` +
      `<strong>${o.since}</strong> and currently holds the position of <strong>${o.job}</strong>.`,
    purpose:
      'This certificate is issued at the request of the employee for whatever purpose it may serve.',
    done: (city: string, date: string) => `Issued in ${city} on ${date}.`,
    footer: (ref: string) =>
      `Document generated electronically by WIRKY Connect · Reference ${ref}. ` +
      'To check that it is genuine, contact WIRKY human resources with this reference.',
  },
} as const;

interface Vars {
  company: string;
  address: string;
  name: string;
  number: string | null;
  since: string;
  job: string;
}

/**
 * Step 2 · "Attestation de travail → prête en quelques secondes": an official PDF built from the person's
 * record and the entity's legal details (set by HR), rendered with headless Chromium and stored privately.
 */
@Injectable()
export class AttestationService implements OnModuleDestroy {
  private readonly logger = new Logger(AttestationService.name);
  private browser?: Browser;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly clock: Clock,
  ) {}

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

  /** Lists what is missing before an attestation can be issued automatically. */
  async gaps(
    person: Person,
  ): Promise<{ gaps: AttestationGap[]; settings: AttestationSettings | null }> {
    const settings = await this.prisma.attestationSettings.findUnique({
      where: { entity: person.entity },
    });
    const gaps: AttestationGap[] = [];
    if (!person.jobTitle) gaps.push('job_title');
    if (!person.hireDate) gaps.push('hire_date');
    else if (iso(person.hireDate) > this.clock.today()) gaps.push('not_started');
    if (!settings) gaps.push('company_details');
    return { gaps, settings };
  }

  async generate(input: {
    person: Person;
    reference: string;
    locale: 'fr' | 'en';
  }): Promise<{ fileId: string } | { gaps: AttestationGap[] }> {
    const { gaps, settings } = await this.gaps(input.person);
    if (gaps.length || !settings) return { gaps };

    const html = this.html(input.person, settings, input.reference, input.locale);
    const page = await (await this.getBrowser()).newPage();
    let pdf: Buffer;
    try {
      await page.setContent(html, { waitUntil: 'load' });
      pdf = Buffer.from(
        await page.pdf({
          format: 'A4',
          printBackground: true,
          margin: { top: '20mm', bottom: '20mm', left: '20mm', right: '20mm' },
        }),
      );
    } finally {
      await page.close();
    }
    const key = `attestations/${input.person.id}/${randomUUID()}.pdf`;
    await this.storage.put(key, pdf, 'application/pdf');
    const prefix = input.locale === 'fr' ? 'attestation-de-travail' : 'employment-certificate';
    const file = await this.prisma.file.create({
      data: {
        storageKey: key,
        originalName: `${prefix}-${fullName(input.person).replace(/\s+/g, '-')}-${input.reference}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: pdf.length,
        sha256: sha256(pdf),
        confirmedAt: this.clock.now(),
        scanStatus: 'clean',
      },
    });
    this.logger.log(`Attestation ${input.reference} generated`);
    return { fileId: file.id };
  }

  html(person: Person, s: AttestationSettings, reference: string, locale: 'fr' | 'en'): string {
    const e = escapeHtml;
    const T = TEXT[locale];
    const longDate = (d: Date) =>
      new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
        timeZone: 'UTC',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    const vars: Vars = {
      company: e(s.legalName),
      address: e(`${s.address}, ${s.city}`),
      name: e(fullName(person)),
      number: person.employeeNumber ? e(person.employeeNumber) : null,
      since: e(longDate(person.hireDate!)),
      job: e(person.jobTitle!),
    };
    return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; }
      body { font-family: 'Poppins', 'Segoe UI', Arial, sans-serif; color: #171717; font-size: 12pt; line-height: 1.6; margin: 0; }
      .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #FDBB30; padding-bottom: 14px; }
      .brand { background: #171717; color: #fff; font-weight: 700; letter-spacing: 1px; padding: 8px 16px; border-radius: 999px; font-size: 13pt; }
      .company { text-align: right; font-size: 9.5pt; color: #5F5270; }
      .company strong { color: #171717; font-size: 10.5pt; }
      h1 { font-size: 20pt; text-align: center; margin: 56px 0 36px; text-transform: uppercase; letter-spacing: 1px; }
      p { margin: 0 0 16px; text-align: justify; }
      .sign { margin-top: 48px; margin-left: auto; width: 46%; }
      .sign .name { font-weight: 700; margin-top: 56px; }
      .foot { position: fixed; bottom: 0; left: 0; right: 0; font-size: 8pt; color: #5F5270; border-top: 1px solid rgba(23,23,23,.12); padding-top: 8px; }
    </style></head><body>
      <div class="head">
        <div class="brand">WIRKY</div>
        <div class="company"><strong>${e(s.legalName)}</strong><br>${e(s.address)}<br>${e(s.city)}${s.registration ? `<br>${e(s.registration)}` : ''}</div>
      </div>
      <h1>${T.title}</h1>
      <p>${T.body(vars)}</p>
      <p>${T.purpose}</p>
      <div class="sign">
        <div>${e(T.done(s.city, longDate(this.clock.now())))}</div>
        <div class="name">${e(s.signatoryName)}</div>
        <div>${e(s.signatoryTitle)}</div>
      </div>
      <div class="foot">${e(T.footer(reference))}</div>
    </body></html>`;
  }
}
