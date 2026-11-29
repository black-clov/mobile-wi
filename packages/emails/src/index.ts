/**
 * Transactional email templates, FR and EN (NO-02).
 * Each template returns { subject, html, text }. Layout follows the design tokens.
 */

export type EmailLocale = 'fr' | 'en';

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

interface Button {
  label: string;
  url: string;
  variant?: 'primary' | 'secondary';
}

// WIRKY Group brand (wirkygroup.com): near-black, yellow, light grey, white, Poppins.
const DARK = '#171717';
const ACCENT = '#FDBB30';
const BG = '#F5F5F5';
const SURFACE = '#FFFFFF';
const MUTED = '#5F5270';
const LINE = '#F4F4F4';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(opts: {
  locale: EmailLocale;
  title: string;
  paragraphs: string[];
  buttons?: Button[];
  table?: [string, string][];
  footnote?: string;
}): { html: string; text: string } {
  const p = opts.paragraphs
    .map((t) => `<p style="margin:0 0 14px;line-height:1.5">${escapeHtml(t)}</p>`)
    .join('');
  const table = opts.table?.length
    ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:8px 0 18px">${opts.table
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 0;color:${MUTED};border-bottom:1px solid ${LINE}">${escapeHtml(k)}</td><td style="padding:6px 0;text-align:right;border-bottom:1px solid ${LINE}"><strong>${escapeHtml(v)}</strong></td></tr>`,
        )
        .join('')}</table>`
    : '';
  const buttons = (opts.buttons ?? [])
    .map((b) => {
      const primary = b.variant !== 'secondary';
      return `<a href="${escapeHtml(b.url)}" style="display:inline-block;margin:4px 8px 4px 0;padding:12px 22px;border-radius:999px;font-weight:600;text-decoration:none;${
        primary
          ? `background:${ACCENT};color:${DARK}`
          : `background:#FFFFFF;color:${DARK};border:1.5px solid ${ACCENT}`
      }">${escapeHtml(b.label)}</a>`;
    })
    .join('');
  const footnote = opts.footnote
    ? `<p style="margin:18px 0 0;font-size:13px;color:${MUTED}">${escapeHtml(opts.footnote)}</p>`
    : '';
  const brandFoot =
    opts.locale === 'fr'
      ? 'Vous recevez cet email car vous utilisez WIRKY Connect.'
      : 'You are receiving this email because you use WIRKY Connect.';
  const html = `<!doctype html><html lang="${opts.locale}"><body style="margin:0;background:${BG};font-family:Poppins,Arial,sans-serif;color:${DARK}">
<table role="presentation" width="100%" style="background:${BG};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px">
<tr><td style="padding:0 0 16px"><div style="display:inline-block;background:${DARK};border-radius:999px;padding:10px 20px;font-size:18px;font-weight:700;color:#FFFFFF">WIRKY <span style="color:${ACCENT}">Connect</span></div></td></tr>
<tr><td style="background:${SURFACE};border:1px solid ${LINE};border-radius:18px;padding:28px">
<h1 style="margin:0 0 16px;font-size:22px">${escapeHtml(opts.title)}</h1>${p}${table}${buttons}${footnote}
</td></tr>
<tr><td style="padding:16px 4px;font-size:12px;color:${MUTED}">${escapeHtml(brandFoot)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    opts.title,
    '',
    ...opts.paragraphs,
    ...(opts.table ?? []).map(([k, v]) => `${k}: ${v}`),
    '',
    ...(opts.buttons ?? []).map((b) => `${b.label}: ${b.url}`),
    opts.footnote ?? '',
  ].join('\n');
  return { html, text };
}

function render(subject: string, body: Parameters<typeof layout>[0]): RenderedEmail {
  return { subject, ...layout(body) };
}

const t = <T>(locale: EmailLocale, fr: T, en: T): T => (locale === 'fr' ? fr : en);

export const templates = {
  invitation(locale: EmailLocale, v: { firstName: string; url: string }): RenderedEmail {
    return render(t(locale, 'Bienvenue sur WIRKY Connect', 'Welcome to WIRKY Connect'), {
      locale,
      title: t(locale, `Bonjour ${v.firstName},`, `Hi ${v.firstName},`),
      paragraphs: [
        t(
          locale,
          'WIRKY vous invite à rejoindre WIRKY Connect : vos feuilles de temps, documents et votre intégration au même endroit.',
          'WIRKY invites you to WIRKY Connect: your timesheets, documents and onboarding in one place.',
        ),
        t(
          locale,
          'Choisissez votre mot de passe pour commencer.',
          'Choose your password to get started.',
        ),
      ],
      buttons: [{ label: t(locale, 'Créer mon mot de passe', 'Set my password'), url: v.url }],
      footnote: t(locale, 'Ce lien expire dans 72 heures.', 'This link expires in 72 hours.'),
    });
  },

  passwordReset(locale: EmailLocale, v: { url: string }): RenderedEmail {
    return render(t(locale, 'Réinitialiser votre mot de passe', 'Reset your password'), {
      locale,
      title: t(locale, 'Réinitialisation du mot de passe', 'Password reset'),
      paragraphs: [
        t(
          locale,
          "Vous avez demandé à réinitialiser votre mot de passe. Si ce n'est pas vous, ignorez cet email.",
          "You asked to reset your password. If this wasn't you, ignore this email.",
        ),
      ],
      buttons: [
        {
          label: t(locale, 'Choisir un nouveau mot de passe', 'Choose a new password'),
          url: v.url,
        },
      ],
      footnote: t(locale, 'Ce lien expire dans 1 heure.', 'This link expires in 1 hour.'),
    });
  },

  loginCode(locale: EmailLocale, v: { code: string }): RenderedEmail {
    return render(
      t(locale, `Votre code de connexion : ${v.code}`, `Your sign-in code: ${v.code}`),
      {
        locale,
        title: t(locale, 'Votre code de connexion', 'Your sign-in code'),
        paragraphs: [v.code],
        footnote: t(locale, 'Ce code expire dans 10 minutes.', 'This code expires in 10 minutes.'),
      },
    );
  },

  timesheetReminder(
    locale: EmailLocale,
    v: { firstName: string; periodLabel: string; url: string },
  ): RenderedEmail {
    return render(
      t(locale, `Feuille de temps à envoyer : ${v.periodLabel}`, `Timesheet due: ${v.periodLabel}`),
      {
        locale,
        title: t(locale, `Bonjour ${v.firstName},`, `Hi ${v.firstName},`),
        paragraphs: [
          t(
            locale,
            `Votre feuille de temps (${v.periodLabel}) n'est pas encore envoyée. Cela prend une minute.`,
            `Your timesheet for ${v.periodLabel} hasn't been submitted yet. It takes a minute.`,
          ),
        ],
        buttons: [
          { label: t(locale, 'Remplir ma feuille de temps', 'Fill in my timesheet'), url: v.url },
        ],
      },
    );
  },

  approvalRequest(
    locale: EmailLocale,
    v: {
      approverName: string;
      consultantName: string;
      clientName: string;
      roleTitle: string;
      periodLabel: string;
      daysWorked: string;
      approveUrl: string;
      rejectUrl: string;
    },
  ): RenderedEmail {
    return render(
      t(
        locale,
        `Feuille de temps à valider : ${v.consultantName}, ${v.periodLabel}`,
        `Timesheet to approve: ${v.consultantName}, ${v.periodLabel}`,
      ),
      {
        locale,
        title: t(locale, `Bonjour ${v.approverName},`, `Hello ${v.approverName},`),
        paragraphs: [
          t(
            locale,
            `${v.consultantName} a envoyé sa feuille de temps. Merci de la valider ou de la refuser avec un commentaire.`,
            `${v.consultantName} has submitted a timesheet. Please approve it, or reject it with a comment.`,
          ),
        ],
        table: [
          [t(locale, 'Consultant', 'Consultant'), v.consultantName],
          [t(locale, 'Mission', 'Assignment'), `${v.roleTitle} · ${v.clientName}`],
          [t(locale, 'Période', 'Period'), v.periodLabel],
          [t(locale, 'Jours travaillés', 'Days worked'), v.daysWorked],
        ],
        buttons: [
          { label: t(locale, 'Valider', 'Approve'), url: v.approveUrl },
          { label: t(locale, 'Refuser', 'Reject'), url: v.rejectUrl, variant: 'secondary' },
        ],
        footnote: t(
          locale,
          "Aucun compte n'est nécessaire. Ce lien personnel expire dans 14 jours et ne peut servir qu'une fois.",
          'No account needed. This personal link expires in 14 days and can be used once.',
        ),
      },
    );
  },

  approvalResult(
    locale: EmailLocale,
    v: {
      firstName: string;
      periodLabel: string;
      approved: boolean;
      comment?: string | null;
      deciderName: string;
      url: string;
    },
  ): RenderedEmail {
    const subject = v.approved
      ? t(
          locale,
          `Feuille de temps validée : ${v.periodLabel}`,
          `Timesheet approved: ${v.periodLabel}`,
        )
      : t(
          locale,
          `Feuille de temps à corriger : ${v.periodLabel}`,
          `Timesheet needs changes: ${v.periodLabel}`,
        );
    const paragraphs = v.approved
      ? [
          t(
            locale,
            `${v.deciderName} a validé votre feuille de temps (${v.periodLabel}). Rien d'autre à faire.`,
            `${v.deciderName} approved your timesheet for ${v.periodLabel}. Nothing else to do.`,
          ),
        ]
      : [
          t(
            locale,
            `${v.deciderName} a refusé votre feuille de temps (${v.periodLabel}). Corrigez-la puis renvoyez-la.`,
            `${v.deciderName} rejected your timesheet for ${v.periodLabel}. Please correct it and resubmit.`,
          ),
          `${t(locale, 'Commentaire', 'Comment')} : ${v.comment ?? ''}`,
        ];
    return render(subject, {
      locale,
      title: t(locale, `Bonjour ${v.firstName},`, `Hi ${v.firstName},`),
      paragraphs,
      buttons: [{ label: t(locale, 'Ouvrir WIRKY Connect', 'Open WIRKY Connect'), url: v.url }],
    });
  },

  timesheetEscalated(
    locale: EmailLocale,
    v: {
      managerName: string;
      consultantName: string;
      clientName: string;
      periodLabel: string;
      url: string;
    },
  ): RenderedEmail {
    return render(
      t(
        locale,
        `Sans réponse du client : ${v.consultantName}, ${v.periodLabel}`,
        `No client answer: ${v.consultantName}, ${v.periodLabel}`,
      ),
      {
        locale,
        title: t(locale, `Bonjour ${v.managerName},`, `Hi ${v.managerName},`),
        paragraphs: [
          t(
            locale,
            `${v.clientName} n'a pas répondu depuis 3 jours ouvrés à la feuille de temps de ${v.consultantName} (${v.periodLabel}). Vous pouvez relancer le client ou la valider pour son compte.`,
            `${v.clientName} has not answered ${v.consultantName}'s timesheet (${v.periodLabel}) for 3 working days. You can chase the client or approve it on their behalf.`,
          ),
        ],
        buttons: [
          { label: t(locale, 'Voir la feuille de temps', 'View the timesheet'), url: v.url },
        ],
      },
    );
  },

  documentRejected(
    locale: EmailLocale,
    v: { firstName: string; documentLabel: string; reason: string; url: string },
  ): RenderedEmail {
    return render(
      t(locale, `Document à renvoyer : ${v.documentLabel}`, `Please re-upload: ${v.documentLabel}`),
      {
        locale,
        title: t(locale, `Bonjour ${v.firstName},`, `Hi ${v.firstName},`),
        paragraphs: [
          t(
            locale,
            `Nous n'avons pas pu accepter votre document « ${v.documentLabel} ».`,
            `We couldn't accept your document "${v.documentLabel}".`,
          ),
          `${t(locale, 'Raison', 'Reason')} : ${v.reason}`,
        ],
        buttons: [{ label: t(locale, 'Renvoyer le document', 'Upload it again'), url: v.url }],
      },
    );
  },

  documentExpiring(
    locale: EmailLocale,
    v: { firstName: string; documentLabel: string; expiresOn: string; url: string },
  ): RenderedEmail {
    return render(
      t(
        locale,
        `Document bientôt expiré : ${v.documentLabel}`,
        `Document expiring soon: ${v.documentLabel}`,
      ),
      {
        locale,
        title: t(locale, `Bonjour ${v.firstName},`, `Hi ${v.firstName},`),
        paragraphs: [
          t(
            locale,
            `Votre document « ${v.documentLabel} » expire le ${v.expiresOn}. Merci d'envoyer la nouvelle version.`,
            `Your document "${v.documentLabel}" expires on ${v.expiresOn}. Please upload the new one.`,
          ),
        ],
        buttons: [
          {
            label: t(locale, 'Envoyer le nouveau document', 'Upload the new document'),
            url: v.url,
          },
        ],
      },
    );
  },

  generic(
    locale: EmailLocale,
    v: { subject: string; title: string; body: string; url?: string; cta?: string },
  ): RenderedEmail {
    return render(v.subject, {
      locale,
      title: v.title,
      paragraphs: [v.body],
      buttons: v.url ? [{ label: v.cta ?? t(locale, 'Ouvrir', 'Open'), url: v.url }] : [],
    });
  },
};

export type TemplateName = keyof typeof templates;
