import { useState } from 'react';
import type { FormEvent } from 'react';
import { getDaySlots, overlaps, useBookings } from '@/entities/booking';
import type { Booking } from '@/entities/booking';
import { errorText, formatTime, fromDateInputValue, ms, toDateInputValue, useNow } from '@/shared/lib';
import { Button, InputField, SelectField, Modal, FormError, useToast } from '@/shared/ui';
import { getBookingDayRange, validateBookingDay } from '../model/validation';

/** Перенос будущей брони на другой слот той же машины. */
export function RescheduleBooking({ booking }: { booking: Booking }) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(toDateInputValue(new Date(booking.startAt)));
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { bookings, update, status, error: scheduleError, reload } = useBookings();
  const toast = useToast();
  const now = useNow();
  const { min, max } = getBookingDayRange(now);
  const dayError = validateBookingDay(day, now);
  const slots = dayError ? [] : getDaySlots(fromDateInputValue(day)).filter(s =>
    s.start > now && !bookings.some(b =>
      b.machineId === booking.machineId && ms(b.startAt) !== ms(booking.startAt) && overlaps(s, b),
    ),
  );
  const chosen = selected ? slots.find(s => s.start.toISOString() === selected) : slots[0];

  const show = () => {
    setDay(toDateInputValue(new Date(booking.startAt)));
    setSelected(new Date(booking.startAt).toISOString());
    setError('');
    setOpen(true);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!chosen || saving || status !== 'success') return;
    setSaving(true);
    setError('');
    try {
      await update(booking.id, chosen.start.toISOString());
      toast.show('Бронирование перенесено');
      setOpen(false);
    } catch (err) {
      setError(errorText(err, 'Не удалось перенести бронь'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="small" onClick={show}>Перенести</Button>
      <Modal isOpen={open} title="Перенос бронирования" onClose={() => { if (!saving) setOpen(false); }}>
        <form className="form" onSubmit={submit} noValidate>
          <p className="muted">Время прачечной: Москва (UTC+3)</p>
          <InputField label="Дата" type="date" min={min} max={max} value={day} error={dayError}
            onChange={e => { setDay(e.target.value); setSelected(''); }} />
          {slots.length ? (
            <SelectField label="Время" value={chosen?.start.toISOString() ?? ''} onChange={e => setSelected(e.target.value)}>
              {!chosen && <option value="" disabled>Выберите свободный слот</option>}
              {slots.map(s => (
                <option key={s.start.toISOString()} value={s.start.toISOString()}>{formatTime(s.start)}–{formatTime(s.end)}</option>
              ))}
            </SelectField>
          ) : <p className="muted">Свободных слотов нет.</p>}
          {status === 'error' && <><FormError message={scheduleError} /><Button onClick={reload}>Повторить</Button></>}
          {status === 'loading' && <p className="muted">Обновляем расписание…</p>}
          <FormError message={error} />
          <Button type="submit" variant="primary" disabled={!chosen || status !== 'success'} isLoading={saving} loadingText="Сохраняем…">Сохранить</Button>
        </form>
      </Modal>
    </>
  );
}
