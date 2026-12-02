import type { Club } from '@/lib/clubs';
import { BookOpen, Footprints, Gamepad, Goal, Music, Users, type LucideIcon } from './icons';

/** Step 3 · one icon per club kind (screen 11). */
export const CLUB_ICONS: Record<Club['icon'], LucideIcon> = {
  football: Goal,
  gaming: Gamepad,
  running: Footprints,
  music: Music,
  reading: BookOpen,
  other: Users,
};
