import { type Result } from '../shared/result.js';
import { publicHolidays } from './index.js';

/** The `PublicHoliday` model of Nager.Date (https://date.nager.at/swagger). */
export interface NagerHoliday {
  /** yyyy-mm-dd */
  date: string;
  /** Vietnamese name. */
  localName: string;
  /** English name. */
  name: string;
  countryCode: 'VN';
  /** Always false: the holiday data carries no fixed-date marker, so none is claimed. */
  fixed: boolean;
  global: true;
  counties: null;
  launchYear: null;
  types: ['Public'];
}

/**
 * A year's days off in Nager.Date format, one entry per day off (nghỉ bù and swapped days included, named after the
 * day they substitute for). Returns `{ ok: true, holidays }` rather than a bare array because `Result<T>` is
 * `{ ok: true } & T`, which cannot carry an array payload.
 */
export function holidaysToNager(year: number): Result<{ year: number; holidays: NagerHoliday[] }> {
  const p = publicHolidays(year);
  if (!p.ok) return p;
  const holidays = p.daysOff.map((d): NagerHoliday => ({
    date: d.date,
    localName: d.name,
    name: d.nameEn,
    countryCode: 'VN',
    fixed: false,
    global: true,
    counties: null,
    launchYear: null,
    types: ['Public'],
  }));
  return { ok: true, year, holidays };
}
