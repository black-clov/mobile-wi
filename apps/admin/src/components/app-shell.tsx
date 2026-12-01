'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Briefcase,
  Building2,
  CalendarDays,
  ClipboardList,
  Clock,
  FileCheck2,
  FileSpreadsheet,
  Gauge,
  Inbox,
  Stamp,
  ListOrdered,
  History,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Menu,
  MessagesSquare,
  Newspaper,
  PartyPopper,
  UserRound,
  ShieldCheck,
  Ticket,
  Trophy,
  Upload,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n, type MessageKey } from '@/i18n';
import { client, unwrap } from '@/lib/api';
import { useSession } from '@/lib/auth';
import { fmtDateTime, initials } from '@/lib/format';
import { TIMESHEETS_ENABLED } from '@/lib/features';
import { can, type Perm } from '@/lib/roles';
import { useInbox } from '@/lib/messages';
import { useRequestQueue } from '@/lib/requests';
import { logout } from '@/lib/session';
import { PrivacyGate } from './privacy-gate';
import { Loading } from './states';
import { cn } from './ui/cn';

interface NavItem {
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  perm: Perm;
}

const MAIN: NavItem[] = [
  { href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
  // Parked: timesheets run in BoondManager. Shown only with NEXT_PUBLIC_FEATURE_TIMESHEETS=true.
  ...(TIMESHEETS_ENABLED
    ? [
        {
          href: '/timesheets',
          label: 'nav.timesheets',
          icon: Clock,
          perm: 'timesheets.view',
        } as NavItem,
      ]
    : []),
  { href: '/requests', label: 'nav.requests', icon: Inbox, perm: 'requests.view' },
  { href: '/messages', label: 'nav.messages', icon: MessagesSquare, perm: 'messages.view' },
  { href: '/feed', label: 'nav.feed', icon: Newspaper, perm: 'feed.manage' },
  { href: '/events', label: 'nav.events', icon: PartyPopper, perm: 'events.view' },
  { href: '/tombola', label: 'nav.tombola', icon: Ticket, perm: 'tombola.manage' },
  { href: '/clubs', label: 'nav.clubs', icon: Trophy, perm: 'clubs.manage' },
  { href: '/people', label: 'nav.people', icon: Users, perm: 'people.view' },
  { href: '/clients', label: 'nav.clients', icon: Building2, perm: 'clients.view' },
  { href: '/assignments', label: 'nav.assignments', icon: Briefcase, perm: 'assignments.view' },
  { href: '/documents', label: 'nav.documents', icon: FileCheck2, perm: 'documents.queue' },
  { href: '/imports', label: 'nav.imports', icon: Upload, perm: 'imports.run' },
  { href: '/audit', label: 'nav.audit', icon: History, perm: 'audit.view' },
  { href: '/kpis', label: 'nav.kpis', icon: Gauge, perm: 'kpis.view' },
];

const SETTINGS: NavItem[] = [
  { href: '/settings/users', label: 'nav.users', icon: ShieldCheck, perm: 'users.manage' },
  { href: '/settings/holidays', label: 'nav.holidays', icon: CalendarDays, perm: 'holidays.view' },
  {
    href: '/settings/document-types',
    label: 'nav.documentTypes',
    icon: FileSpreadsheet,
    perm: 'documentTypes.view',
  },
  {
    href: '/settings/onboarding-templates',
    label: 'nav.templates',
    icon: ListChecks,
    perm: 'templates.manage',
  },
  {
    href: '/settings/request-types',
    label: 'nav.requestTypes',
    icon: ListOrdered,
    perm: 'requests.settings',
  },
  {
    href: '/settings/attestations',
    label: 'nav.attestations',
    icon: Stamp,
    perm: 'requests.settings',
  },
  {
    href: '/settings/email-templates',
    label: 'nav.emailTemplates',
    icon: Mail,
    perm: 'emailTemplates.view',
  },
];

export function Logo({ className }: { className?: string }) {
  return (
    // WIRKY Group logo (white letters, made for dark backgrounds), on a dark pill like the website header.
    <span className={cn('inline-flex items-center rounded-full bg-navy px-4 py-2', className)}>
      <img src="/wirky-logo.svg" alt="WIRKY Group" width={104} height={33} />
    </span>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const pathname = usePathname();
  const { user } = useSession();
  const inbox = useInbox(30_000, can(user?.roles, 'messages.view'));
  const unreadMessages = inbox.data?.unreadTotal ?? 0;
  const openRequests =
    useRequestQueue({ status: 'open' }, 30_000, can(user?.roles, 'requests.view')).data
      ?.openCount ?? 0;
  const link = (item: NavItem) => {
    if (!can(user?.roles, item.perm)) return null;
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    const Icon = item.icon;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
            active ? 'bg-accent-soft text-accent-text' : 'text-ink hover:bg-neutral-soft',
          )}
        >
          <Icon className="size-5 shrink-0" aria-hidden />
          <span className="flex-1">{t(item.label)}</span>
          {item.href === '/requests' && openRequests > 0 && (
            <span className="grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-ink">
              <span aria-hidden>{openRequests > 99 ? '99+' : openRequests}</span>
              <span className="sr-only">{t('req.openCount', { count: openRequests })}</span>
            </span>
          )}
          {item.href === '/messages' && unreadMessages > 0 && (
            <span className="grid min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-bold text-ink">
              <span aria-hidden>{unreadMessages > 99 ? '99+' : unreadMessages}</span>
              <span className="sr-only">{t('msg.unread', { count: unreadMessages })}</span>
            </span>
          )}
        </Link>
      </li>
    );
  };
  const settings = SETTINGS.map(link).filter(Boolean);
  return (
    <nav aria-label={t('common.menu')} className="flex flex-col gap-6">
      <ul className="flex flex-col gap-1">{MAIN.map(link)}</ul>
      {settings.length > 0 && (
        <div>
          <p className="mb-2 flex items-center gap-2 px-3 text-xs font-semibold uppercase tracking-wide text-muted">
            <ClipboardList className="size-4" aria-hidden />
            {t('nav.settings')}
          </p>
          <ul className="flex flex-col gap-1">{settings}</ul>
        </div>
      )}
    </nav>
  );
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

/** NO-01: notification centre with unread badge and deep links. */
function Notifications() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const q = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      unwrap(client.GET('/api/v1/me/notifications', { params: { query: { limit: 20 } } })),
    refetchInterval: 60_000,
  });
  const markRead = useMutation({
    mutationFn: (ids?: string[]) =>
      unwrap(client.POST('/api/v1/me/notifications/read', { body: { ids } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const unread = q.data?.unreadCount ?? 0;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${t('notif.title')}${unread ? ` (${t('notif.unread', { count: unread })})` : ''}`}
        className="relative grid size-11 place-items-center rounded-full border border-line bg-surface hover:bg-neutral-soft"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-ink">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-semibold">{t('notif.title')}</p>
            {unread > 0 && (
              <button
                type="button"
                className="min-h-9 text-sm font-semibold text-accent-text hover:underline"
                onClick={() => markRead.mutate(undefined)}
              >
                {t('notif.markAll')}
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {q.isLoading && (
              <li>
                <Loading />
              </li>
            )}
            {q.data?.data.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-muted">{t('notif.empty')}</li>
            )}
            {q.data?.data.map((n) => (
              <li key={n.id} className="border-b border-line last:border-b-0">
                <button
                  type="button"
                  className={cn(
                    'block w-full px-4 py-3 text-left hover:bg-bg',
                    !n.readAt && 'bg-accent-soft/40',
                  )}
                  onClick={() => {
                    if (!n.readAt) markRead.mutate([n.id]);
                    setOpen(false);
                    if (n.link) router.push(n.link);
                  }}
                >
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    {!n.readAt && <span className="size-2 rounded-full bg-accent" aria-hidden />}
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-muted">{fmtDateTime(n.createdAt, locale)}</p>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className="flex rounded-full border border-line bg-surface p-0.5"
    >
      {(['fr', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          className={cn(
            'min-h-10 min-w-10 rounded-full px-2 text-xs font-bold uppercase',
            locale === l ? 'bg-navy text-white' : 'text-muted hover:text-ink',
          )}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function UserMenu() {
  const { t } = useI18n();
  const { user } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  if (!user) return null;
  const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={name}
        className="grid size-11 place-items-center rounded-full bg-navy-soft text-sm font-bold text-white"
      >
        {initials(name)}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-2 shadow-xl">
          <div className="px-3 py-2">
            <p className="font-semibold">{name}</p>
            <p className="truncate text-sm text-muted">{user.email}</p>
            <p className="mt-1 text-xs text-muted">
              {user.roles.map((r) => t(`role.${r}` as MessageKey)).join(' · ')}
            </p>
          </div>
          <Link
            href="/settings/profile"
            onClick={() => setOpen(false)}
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-neutral-soft"
          >
            <UserRound className="size-4" aria-hidden />
            {t('nav.profile')}
          </Link>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-neutral-soft"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
          >
            <LogOut className="size-4" aria-hidden />
            {t('auth.logout')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Signed-in staff layout: sidebar on desktop, drawer on small screens, top bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const router = useRouter();
  const { status, user } = useSession();
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    if (status === 'signed_out') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    if (status === 'signed_in' && user && !user.isStaff) router.replace('/login?notStaff=1');
  }, [status, user, router, pathname]);

  if (status !== 'signed_in' || !user?.isStaff) {
    return (
      <div className="grid min-h-screen place-items-center">
        <Loading />
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[16rem_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2"
      >
        Skip to content
      </a>
      <aside className="hidden border-r border-line bg-surface px-4 py-6 lg:block">
        <Link href="/dashboard" className="mb-8 block px-3">
          <Logo />
          <span className="block text-xs font-medium text-muted">{t('app.backoffice')}</span>
        </Link>
        <NavLinks />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy/50"
            aria-label={t('common.close')}
            onClick={() => setDrawer(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[min(18rem,85vw)] overflow-y-auto bg-surface px-4 py-6 shadow-xl">
            <div className="mb-6 flex items-center justify-between px-3">
              <Logo />
              <button
                type="button"
                onClick={() => setDrawer(false)}
                className="grid size-11 place-items-center rounded-full hover:bg-neutral-soft"
                aria-label={t('common.close')}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <NavLinks onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            className="grid size-11 place-items-center rounded-full border border-line bg-surface lg:hidden"
            aria-label={t('common.menu')}
            aria-expanded={drawer}
          >
            <Menu className="size-5" aria-hidden />
          </button>
          <Logo className="text-lg lg:hidden" />
          <div className="ml-auto flex items-center gap-2">
            <LanguageSwitch />
            <Notifications />
            <UserMenu />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
      <PrivacyGate />
    </div>
  );
}
