import type { TimeInterval } from '@/shared/lib';

export type MachineType = 'washer' | 'dryer';
export type MachineStatus = 'free' | 'in_use' | 'waiting' | 'maintenance';

export interface Machine {
  /** Первичный ключ записи на backend. */
  id: string;
  /** Номер машины в прачечной, например "07". */
  number: string;
  laundryId: string;
  type: MachineType;
  /** Загрузка, кг. */
  capacity: number;
  isUnderMaintenance: boolean;
}

export type MachineInput = Omit<Machine, 'id' | 'laundryId'>;
export type MachineUpdate = Partial<Omit<Machine, 'id' | 'laundryId'>>;

/** Состояние машины в текущий момент. Вычисляется по расписанию, в хранилище не лежит. */
export type MachineState =
  | { status: 'maintenance' }
  | { status: 'free'; nextBooking?: TimeInterval }
  | { status: 'in_use'; booking: TimeInterval }
  | { status: 'waiting'; booking: TimeInterval };
