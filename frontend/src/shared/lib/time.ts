export const MINUTE = 60_000;

/** Любой интервал времени в формате ISO: бронь, слот и т. п. */
export interface TimeInterval {
  startAt: string;
  endAt: string;
}

export const ms = (iso: string) => new Date(iso).getTime();

// Расписание прачечной работает по Москве, независимо от часового пояса браузера.
export const LAUNDRY_TIMEZONE = 'Europe/Moscow';
export const LAUNDRY_UTC_OFFSET = '+03:00';
const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: LAUNDRY_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
export function toDateInputValue(d: Date): string {
  const parts = dateFormat.formatToParts(d);
  const get = (type: string) => parts.find(p => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export const fromDateInputValue = (value: string) => new Date(`${value}T00:00:00${LAUNDRY_UTC_OFFSET}`);
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * MINUTE);
}
const timeFormat = new Intl.DateTimeFormat('ru-RU', { timeZone: LAUNDRY_TIMEZONE, hour: '2-digit', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { timeZone: LAUNDRY_TIMEZONE, day: 'numeric', month: 'long', weekday: 'short' });

export const formatTime = (d: Date | string) => timeFormat.format(new Date(d));

export function formatDay(d: Date | string, now = new Date()): string {
  const day = toDateInputValue(new Date(d));
  if (day === toDateInputValue(now)) return 'Сегодня';
  if (day === toDateInputValue(addDays(now, 1))) return 'Завтра';
  return dayFormat.format(new Date(d));
}

export const formatInterval = ({ startAt, endAt }: TimeInterval) =>
  `${formatDay(startAt)}, ${formatTime(startAt)}–${formatTime(endAt)}`;
