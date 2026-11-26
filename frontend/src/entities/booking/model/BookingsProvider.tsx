import { useCallback, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useSession } from '@/entities/user';
import { useResource } from '@/shared/lib';
import { cancelBooking, createBooking, getMyBookings, getSchedule, updateBooking } from '../api/bookingApi';
import { BookingsContext } from './BookingsContext';
import type { BookingsContextValue } from './BookingsContext';
import type { Booking, ScheduleInterval } from './types';

const NO_BOOKINGS: Booking[] = [];
const NO_SCHEDULE: ScheduleInterval[] = [];

export function BookingsProvider({ children }: { children: ReactNode }) {
  const userId = useSession().user?.id;
  const { data: scheduleData, status: scheduleStatus, error: scheduleError, reload: reloadSchedule, setData: setSchedule } = useResource(
    getSchedule, NO_SCHEDULE, 'Не удалось загрузить расписание',
  );
  const loadMine = useCallback(() => userId ? getMyBookings(userId) : Promise.resolve(NO_BOOKINGS), [userId]);
  const { data: myData, status: myStatus, error: myError, reload: reloadMine, setData: setMine } = useResource(
    loadMine, NO_BOOKINGS, 'Не удалось загрузить брони',
  );
  const reload = useCallback(() => { reloadSchedule(); reloadMine(); }, [reloadSchedule, reloadMine]);
  const refresh = useCallback(() => { reloadSchedule(true); reloadMine(true); }, [reloadSchedule, reloadMine]);

  useEffect(() => {
    const onFocus = () => refresh();
    const timer = window.setInterval(() => { if (!document.hidden) refresh(); }, 30_000);
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('focus', onFocus); window.clearInterval(timer); };
  }, [refresh]);

  const value = useMemo<BookingsContextValue>(() => ({
    bookings: scheduleData,
    myBookings: userId ? myData.filter(b => b.userId === userId) : NO_BOOKINGS,
    status: scheduleStatus,
    error: scheduleError,
    myStatus,
    myError,
    reload,
    create: async (data) => {
      try {
        const created = await createBooking(data);
        setMine(prev => [...prev.filter(b => b.id !== created.id), created]);
        return created;
      } finally { refresh(); }
    },
    update: async (id, startAt) => {
      try {
        const updated = await updateBooking(id, startAt);
        setMine(prev => prev.map(b => b.id === id ? updated : b));
        return updated;
      } finally { refresh(); }
    },
    cancel: async (id) => {
      try {
        await cancelBooking(id);
        setMine(prev => prev.filter(b => b.id !== id));
      } finally { refresh(); }
    },
    forgetMachine: (machineId) => {
      setSchedule(prev => prev.filter(b => b.machineId !== machineId));
      setMine(prev => prev.filter(b => b.machineId !== machineId));
      refresh();
    },
  }), [scheduleData, scheduleStatus, scheduleError, myData, myStatus, myError, userId, reload, refresh, setMine, setSchedule]);

  return <BookingsContext value={value}>{children}</BookingsContext>;
}
