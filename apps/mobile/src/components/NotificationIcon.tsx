import {
  AlertCircle,
  BadgeCheck,
  Bell,
  CalendarClock,
  ClipboardList,
  FileSignature,
  FileText,
  MessageCircle,
  PartyPopper,
  ShieldAlert,
} from './icons';
import { colors } from './ui';

/** Icon for a notification type (M8). */
export function NotificationIcon({ type, size = 24 }: { type: string; size?: number }) {
  switch (type) {
    case 'approval_result':
      return <BadgeCheck size={size} color={colors.success} />;
    case 'timesheet_reminder':
    case 'timesheet_escalated':
      return <CalendarClock size={size} color={colors.accentText} />;
    case 'document_rejected':
    case 'timesheet_rejected':
      return <AlertCircle size={size} color={colors.danger} />;
    case 'document_accepted':
    case 'document_expiring':
    case 'document_to_review':
      return <FileText size={size} color={colors.success} />;
    case 'contract_to_sign':
      return <FileSignature size={size} color={colors.accentText} />;
    case 'welcome_post':
    case 'event_update':
    case 'tombola_win':
    case 'club_meetup':
      return <PartyPopper size={size} color={colors.accentText} />;
    case 'request_update':
    case 'request_new':
      return <ClipboardList size={size} color={colors.accentText} />;
    case 'post_comment':
    case 'hr_message':
      return <MessageCircle size={size} color={colors.accentText} />;
    case 'security':
      return <ShieldAlert size={size} color={colors.danger} />;
    default:
      return <Bell size={size} color={colors.textMuted} />;
  }
}
