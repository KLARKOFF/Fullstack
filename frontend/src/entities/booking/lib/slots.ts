import { FIRST_SLOT_HOUR, LAST_SLOT_HOUR, SLOT_MINUTES } from '@/shared/config';
import { LAUNDRY_UTC_OFFSET, MINUTE, ms, toDateInputValue } from '@/shared/lib';
import type { TimeInterval } from '@/shared/lib';

/** Часовой слот расписания. */
export interface Slot {
  start: Date;
  end: Date;
}

/** Слоты на день, в который попадает date (по времени прачечной). */
export function getDaySlots(date: Date): Slot[] {
  const slots: Slot[] = [];
  for (let hour = FIRST_SLOT_HOUR; hour <= LAST_SLOT_HOUR; hour++) {
    const start = new Date(`${toDateInputValue(date)}T${String(hour).padStart(2, '0')}:00:00${LAUNDRY_UTC_OFFSET}`);
    slots.push({ start, end: new Date(start.getTime() + SLOT_MINUTES * MINUTE) });
  }
  return slots;
}

export function overlaps(slot: Slot, interval: TimeInterval): boolean {
  return slot.start.getTime() < ms(interval.endAt) && ms(interval.startAt) < slot.end.getTime();
}

export const slotToInterval = (slot: Slot): TimeInterval => ({
  startAt: slot.start.toISOString(),
  endAt: slot.end.toISOString(),
});
