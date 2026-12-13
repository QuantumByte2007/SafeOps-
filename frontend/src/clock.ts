/**
 * The one and only "today" of Tiko: the date in Tiko's zone, a fixed UTC+0 (Morocco keeps UTC+0 all
 * year), whatever the browser's time zone or the version of its time zone data.
 * Due dates, the daily job, prorata and "today" statistics all use this file. Days are plain
 * strings (yyyy-mm-dd) so no browser clock or time zone can shift them.
 */
export const TIME_ZONE = 'UTC';

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** The Casablanca day of a moment (default: now), as yyyy-mm-dd. */
export function dayOf(moment: Date | string | number = Date.now()): string {
  const parts = Object.fromEntries(dayFormat.formatToParts(new Date(moment)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export const today = () => dayOf();

const parts = (day: string) => day.split('-').map(Number) as [number, number, number];
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(day: string, days: number): string {
  const [y, m, d] = parts(day);
  return fromUtc(new Date(Date.UTC(y, m - 1, d + days)));
}

export function firstOfNextMonth(day: string): string {
  const [y, m] = parts(day);
  return fromUtc(new Date(Date.UTC(y, m, 1)));
}

export function lastOfMonth(day: string): string {
  const [y, m] = parts(day);
  return fromUtc(new Date(Date.UTC(y, m, 0)));
}

export const dayOfMonth = (day: string) => parts(day)[2];
export const daysInMonth = (day: string) => dayOfMonth(lastOfMonth(day));

/** Offset of Tiko's zone from UTC at a moment, in minutes (0: the zone is a fixed UTC+0). */
function offsetMinutes(utcMillis: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(utcMillis)).map(x => [x.type, x.value]));
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return Math.round((asUtc - utcMillis) / 60000);
}

/** A wall-clock time of Tiko's zone, UTC+0 (day + "HH:MM"), as an ISO instant. */
export function casablancaTime(day: string, time: string): string {
  const [y, m, d] = parts(day);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  return new Date(guess - offsetMinutes(guess - offsetMinutes(guess) * 60000) * 60000).toISOString();
}
