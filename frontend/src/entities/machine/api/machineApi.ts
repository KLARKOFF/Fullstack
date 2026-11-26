import { request } from '@/shared/api';
import { getLaundry } from '@/entities/laundry';
import { compareMachines } from '../model/state';
import type { Machine, MachineInput, MachineUpdate } from '../model/types';

type ApiMachine = {
  id: number;
  number: number;
  laundry_id: number;
  type: Machine['type'];
  capacity: number;
  is_under_maintenance: boolean;
};

const convert = (m: ApiMachine): Machine => ({
  id: String(m.id),
  number: String(m.number).padStart(2, '0'),
  laundryId: String(m.laundry_id),
  type: m.type,
  capacity: m.capacity,
  isUnderMaintenance: m.is_under_maintenance,
});

export async function getMachines(): Promise<Machine[]> {
  const laundry = await getLaundry();
  return (await request<ApiMachine[]>(`/machines?laundry_id=${laundry.id}`)).map(convert).sort(compareMachines);
}

export async function createMachine(data: MachineInput): Promise<Machine> {
  const laundry = await getLaundry();
  return convert(await request<ApiMachine>('/machines', 'POST', {
    laundry_id: Number(laundry.id),
    number: Number(data.number),
    type: data.type,
    capacity: data.capacity,
    is_under_maintenance: data.isUnderMaintenance,
  }, true));
}

export async function updateMachine(id: string, patch: MachineUpdate): Promise<Machine> {
  return convert(await request<ApiMachine>(`/machines/${id}`, 'PATCH', {
    number: patch.number === undefined ? undefined : Number(patch.number),
    type: patch.type,
    capacity: patch.capacity,
    is_under_maintenance: patch.isUnderMaintenance,
  }, true));
}

export function deleteMachine(id: string): Promise<void> {
  return request(`/machines/${id}`, 'DELETE', undefined, true);
}
