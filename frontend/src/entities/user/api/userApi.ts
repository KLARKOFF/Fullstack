import { request, store, hasSession, refreshAccess, endSession } from '@/shared/api';
import type { Tokens } from '@/shared/api';
import type { ProfileUpdate, User } from '../model/types';
export const ADMIN_EMAIL = 'admin@laundry.ru';
type ApiUser = Omit<User, 'id' | 'room'> & { id: number; room: string | null };
const toUser = (u: ApiUser): User => ({ ...u, id: String(u.id), room: u.room ?? undefined });
async function me(): Promise<User> { return toUser(await request<ApiUser>('/auth/me', 'GET', undefined, true)); }
export async function getSessionUser(): Promise<User | null> {
  if (!hasSession()) return null;
  await refreshAccess();
  return me();
}
export async function login(name: string, email: string, password: string, register: boolean): Promise<User> {
  store(await request<Tokens>(register ? '/auth/register' : '/auth/login', 'POST',
    register ? { name, email, password } : { email, password }));
  return me();
}
export const logout = endSession;
export async function updateProfile(id: string, patch: ProfileUpdate): Promise<User> {
  return toUser(await request<ApiUser>(`/users/${id}`, 'PATCH', patch, true));
}
