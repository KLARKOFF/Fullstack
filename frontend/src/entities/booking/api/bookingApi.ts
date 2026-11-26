import { request } from '@/shared/api';
import type { Booking, BookingCreate, ScheduleInterval } from '../model/types';

type ApiInterval = { machine_id: number; start_at: string; end_at: string };
type ApiBooking = ApiInterval & { id: number; user_id: number };

const interval = (b: ApiInterval): ScheduleInterval => ({
  machineId: String(b.machine_id), startAt: b.start_at, endAt: b.end_at,
});
const convert = (b: ApiBooking): Booking => ({
  ...interval(b), id: String(b.id), userId: String(b.user_id),
});

export async function getSchedule(): Promise<ScheduleInterval[]> {
  return (await request<ApiInterval[]>('/bookings/schedule')).map(interval);
}

export async function getMyBookings(userId: string): Promise<Booking[]> {
  // Явный фильтр нужен также для администратора, который может читать все брони.
  return (await request<ApiBooking[]>(`/bookings?user_id=${userId}`, 'GET', undefined, true)).map(convert);
}

export async function createBooking(data: BookingCreate): Promise<Booking> {
  return convert(await request<ApiBooking>('/bookings', 'POST', {
    user_id: Number(data.userId),
    machine_id: Number(data.machineId),
    start_at: data.startAt,
  }, true));
}

export async function updateBooking(id: string, startAt: string): Promise<Booking> {
  return convert(await request<ApiBooking>(`/bookings/${id}`, 'PATCH', { start_at: startAt }, true));
}

export function cancelBooking(id: string): Promise<void> {
  return request(`/bookings/${id}`, 'DELETE', undefined, true);
}
