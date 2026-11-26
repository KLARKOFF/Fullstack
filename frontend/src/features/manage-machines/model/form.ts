import {
  MACHINE_STATUS_LABELS,
  normalizeMachineNumber,
  validateCapacity,
  validateMachineNumber,
} from '@/entities/machine';
import type { Machine, MachineType } from '@/entities/machine';
import type { FormErrors } from '@/shared/lib';

export type NewMachineFormValues = {
  number: string;
  type: string;
  capacity: string;
};

export type EditMachineFormValues = {
  number: string;
  type: string;
  capacity: string;
  availability: string;
};

export type Availability = 'available' | 'maintenance';

export const AVAILABILITY_LABELS: Record<Availability, string> = {
  available: 'Доступна',
  maintenance: MACHINE_STATUS_LABELS.maintenance,
};

export function validateNewMachine(
  values: NewMachineFormValues,
  existingNumbers: string[],
): FormErrors<NewMachineFormValues> {
  const numberError = validateMachineNumber(values.number);
  const number = normalizeMachineNumber(values.number);
  return {
    // Занятый номер проверяем сразу, не дожидаясь ответа сервера
    number:
      numberError ?? (existingNumbers.includes(number) ? `Машина №${number} уже существует` : undefined),
    capacity: validateCapacity(values.capacity),
  };
}

export const validateMachineEdit = (values: EditMachineFormValues, existingNumbers: string[]): FormErrors<EditMachineFormValues> =>
  validateNewMachine(values, existingNumbers);

export const toEditValues = (machine: Machine): EditMachineFormValues => ({
  number: machine.number,
  type: machine.type,
  capacity: String(machine.capacity),
  availability: machine.isUnderMaintenance ? 'maintenance' : 'available',
});

export const fromEditValues = (values: EditMachineFormValues) => ({
  // <select> предлагает только допустимые типы, поэтому приведение безопасно
  number: normalizeMachineNumber(values.number),
  type: values.type as MachineType,
  capacity: Number(values.capacity),
  isUnderMaintenance: values.availability === 'maintenance',
});
