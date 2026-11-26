import { ApiError, request } from '@/shared/api';
import type { Laundry } from '../model/types';
type ApiLaundry = { id: number; name: string };
const convert = (x: ApiLaundry): Laundry => ({ ...x, id: String(x.id) });
export async function getLaundry(): Promise<Laundry> {
  const items = await request<ApiLaundry[]>('/laundries');
  if (!items.length) throw new ApiError('Прачечная не создана. Выполните make db.', 404);
  return convert(items[0]);
}
export async function updateLaundry(name: string): Promise<Laundry> {
  const laundry = await getLaundry();
  return convert(await request<ApiLaundry>(`/laundries/${laundry.id}`, 'PATCH', { name }, true));
}
