import { addDays, toISODate, type ISODate } from './dates';

export interface HolidaySeed {
  country: 'MA' | 'PT';
  date: ISODate;
  labelFr: string;
  labelEn: string;
}

/** Gregorian Easter Sunday (Anonymous Gregorian algorithm). */
export function easterSunday(year: number): ISODate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toISODate(new Date(Date.UTC(year, month - 1, day)));
}

const fixed = (y: number, md: string) => `${y}-${md}`;

/** Moroccan fixed-date public holidays. */
export function moroccanFixedHolidays(year: number): HolidaySeed[] {
  const list: [string, string, string][] = [
    ['01-01', "Jour de l'an", "New Year's Day"],
    ['01-11', "Manifeste de l'indépendance", 'Independence Manifesto Day'],
    ['01-14', 'Nouvel an amazigh', 'Amazigh New Year'],
    ['05-01', 'Fête du travail', 'Labour Day'],
    ['07-30', 'Fête du Trône', 'Throne Day'],
    ['08-14', 'Allégeance Oued Eddahab', 'Oued Eddahab Day'],
    ['08-20', 'Révolution du Roi et du Peuple', 'Revolution of the King and the People'],
    ['08-21', 'Fête de la Jeunesse', 'Youth Day'],
    ['10-31', "Fête de l'Unité", 'Unity Day'],
    ['11-06', 'Marche Verte', 'Green March'],
    ['11-18', "Fête de l'Indépendance", 'Independence Day'],
  ];
  return list.map(([md, fr, en]) => ({
    country: 'MA',
    date: fixed(year, md),
    labelFr: fr,
    labelEn: en,
  }));
}

/**
 * Moroccan religious holidays follow the Hijri calendar and are announced by the authorities.
 * These are ESTIMATES; HR confirms them in the staff-editable calendar (TS-03).
 */
const MOROCCAN_RELIGIOUS_ESTIMATES: Record<number, [string, string, string][]> = {
  2026: [
    ['03-20', 'Aïd al-Fitr (estimation)', 'Eid al-Fitr (estimate)'],
    ['03-21', 'Aïd al-Fitr, 2e jour (estimation)', 'Eid al-Fitr, day 2 (estimate)'],
    ['05-27', 'Aïd al-Adha (estimation)', 'Eid al-Adha (estimate)'],
    ['05-28', 'Aïd al-Adha, 2e jour (estimation)', 'Eid al-Adha, day 2 (estimate)'],
    ['06-17', 'Nouvel an hégirien (estimation)', 'Islamic New Year (estimate)'],
    ['08-26', 'Aïd al-Mawlid (estimation)', 'Mawlid (estimate)'],
    ['08-27', 'Aïd al-Mawlid, 2e jour (estimation)', 'Mawlid, day 2 (estimate)'],
  ],
  2027: [
    ['03-10', 'Aïd al-Fitr (estimation)', 'Eid al-Fitr (estimate)'],
    ['03-11', 'Aïd al-Fitr, 2e jour (estimation)', 'Eid al-Fitr, day 2 (estimate)'],
    ['05-17', 'Aïd al-Adha (estimation)', 'Eid al-Adha (estimate)'],
    ['05-18', 'Aïd al-Adha, 2e jour (estimation)', 'Eid al-Adha, day 2 (estimate)'],
    ['06-06', 'Nouvel an hégirien (estimation)', 'Islamic New Year (estimate)'],
    ['08-15', 'Aïd al-Mawlid (estimation)', 'Mawlid (estimate)'],
    ['08-16', 'Aïd al-Mawlid, 2e jour (estimation)', 'Mawlid, day 2 (estimate)'],
  ],
};

export function moroccanHolidays(year: number): HolidaySeed[] {
  const religious = (MOROCCAN_RELIGIOUS_ESTIMATES[year] ?? []).map(
    ([md, fr, en]): HolidaySeed => ({
      country: 'MA',
      date: fixed(year, md),
      labelFr: fr,
      labelEn: en,
    }),
  );
  return [...moroccanFixedHolidays(year), ...religious].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
}

/** Portuguese national public holidays (WIRKY Portugal). */
export function portugueseHolidays(year: number): HolidaySeed[] {
  const easter = easterSunday(year);
  const list: HolidaySeed[] = [
    ['01-01', "Jour de l'an", "New Year's Day"],
    ['04-25', 'Jour de la Liberté', 'Freedom Day'],
    ['05-01', 'Fête du travail', 'Labour Day'],
    ['06-10', 'Jour du Portugal', 'Portugal Day'],
    ['08-15', 'Assomption', 'Assumption Day'],
    ['10-05', 'Proclamation de la République', 'Republic Day'],
    ['11-01', 'Toussaint', "All Saints' Day"],
    ['12-01', "Restauration de l'indépendance", 'Restoration of Independence'],
    ['12-08', 'Immaculée Conception', 'Immaculate Conception'],
    ['12-25', 'Noël', 'Christmas Day'],
  ].map(([md, fr, en]) => ({
    country: 'PT' as const,
    date: fixed(year, md!),
    labelFr: fr!,
    labelEn: en!,
  }));
  list.push(
    { country: 'PT', date: addDays(easter, -2), labelFr: 'Vendredi saint', labelEn: 'Good Friday' },
    { country: 'PT', date: easter, labelFr: 'Pâques', labelEn: 'Easter Sunday' },
    { country: 'PT', date: addDays(easter, 60), labelFr: 'Fête-Dieu', labelEn: 'Corpus Christi' },
  );
  return list.sort((a, b) => a.date.localeCompare(b.date));
}
