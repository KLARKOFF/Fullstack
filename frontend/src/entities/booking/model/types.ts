import type { TimeInterval } from '@/shared/lib';

export interface ScheduleInterval extends TimeInterval { machineId: string; }

export interface Booking extends ScheduleInterval {
  id: string;
  userId: string;
}

export type BookingCreate = Omit<Booking, 'id'>;
