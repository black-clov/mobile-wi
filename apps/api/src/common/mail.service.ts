import { Global, Injectable, Logger, Module, OnModuleInit } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { templates, type EmailLocale, type RenderedEmail } from '@wirky/emails';
import { env } from '../config/env';
import { JobRegistry, QueueService } from './queue';

export type TemplateName = keyof typeof templates;
export type TemplateVars<N extends TemplateName> = Parameters<(typeof templates)[N]>[1];

interface SendJob extends Record<string, unknown> {
  to: string;
  template: TemplateName;
  locale: EmailLocale;
  vars: Record<string, unknown>;
}

/**
 * Transactional email (NO-02). Sending is always a background job, so a slow provider
 * never slows down a request. Providers: SMTP (Mailpit locally), Brevo or Postmark (EU sending).
 */
@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private smtp?: Transporter;

  constructor(
    private readonly queue: QueueService,
    private readonly registry: JobRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register('email.send', (data) => this.deliver(data as SendJob));
  }

  async send<N extends TemplateName>(
    to: string,
    template: N,
    locale: EmailLocale,
    vars: TemplateVars<N>,
  ): Promise<void> {
    await this.queue.enqueue('email.send', { to, template, locale, vars } satisfies SendJob);
  }

  render(
    template: TemplateName,
    locale: EmailLocale,
    vars: Record<string, unknown>,
  ): RenderedEmail {
    const fn = templates[template] as (l: EmailLocale, v: Record<string, unknown>) => RenderedEmail;
    return fn(locale, vars);
  }

  private async deliver(job: SendJob): Promise<void> {
    const email = this.render(job.template, job.locale, job.vars);
    const e = env();
    if (e.EMAIL_PROVIDER === 'smtp') {
      this.smtp ??= nodemailer.createTransport({
        host: e.SMTP_HOST,
        port: e.SMTP_PORT,
        secure: false,
      });
      await this.smtp.sendMail({
        from: e.EMAIL_FROM,
        to: job.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
    } else if (e.EMAIL_PROVIDER === 'brevo') {
      const from = parseFrom(e.EMAIL_FROM);
      await post(
        'https://api.brevo.com/v3/smtp/email',
        { 'api-key': e.EMAIL_API_KEY },
        {
          sender: { name: from.name, email: from.email },
          to: [{ email: job.to }],
          subject: email.subject,
          htmlContent: email.html,
          textContent: email.text,
        },
      );
    } else {
      await post(
        'https://api.postmarkapp.com/email',
        { 'X-Postmark-Server-Token': e.EMAIL_API_KEY },
        {
          From: e.EMAIL_FROM,
          To: job.to,
          Subject: email.subject,
          HtmlBody: email.html,
          TextBody: email.text,
          MessageStream: 'outbound',
        },
      );
    }
    this.logger.log(`Sent "${job.template}" email`);
  }
}

function parseFrom(from: string): { name: string; email: string } {
  const m = /^(.*)<(.+)>$/.exec(from.trim());
  return m
    ? { name: m[1]!.trim().replace(/^"|"$/g, ''), email: m[2]!.trim() }
    : { name: 'WIRKY Connect', email: from };
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Email provider responded ${res.status}: ${await res.text()}`);
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
