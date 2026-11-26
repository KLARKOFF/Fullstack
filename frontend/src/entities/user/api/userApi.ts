import { ApiError } from '@/shared/api';
import type { ProfileUpdate, User } from '../model/types';

export const ADMIN_EMAIL = 'admin@laundry.ru';
const KEY = 'laundry_refresh_v1';
const BASE = import.meta.env.VITE_API_URL || '/api';
type Tokens = { access_token: string; refresh_token: string };
type ApiUser = Omit<User, 'id' | 'room'> & { id: number; room: string | null };
let access: string | null = null;
let refreshing: Promise<void> | null = null;
const toUser = (u: ApiUser): User => ({ ...u, id: String(u.id), room: u.room ?? undefined });
function store(tokens: Tokens) {
  access = tokens.access_token;
  sessionStorage.setItem(KEY, tokens.refresh_token);
}
function clear() {
  access = null;
  sessionStorage.removeItem(KEY);
}
async function request<T>(path: string, method = 'GET', body?: unknown, protectedRoute = false, retry = true): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(protectedRoute && access ? { Authorization: `Bearer ${access}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 401 && protectedRoute && retry) {
    await refreshAccess();
    return request<T>(path, method, body, true, false);
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(typeof error.detail === 'string' ? error.detail : 'Ошибка запроса', response.status);
  }
  return response.status === 204 ? undefined as T : response.json();
}
async function refreshAccess() {
  if (!refreshing) {
    refreshing = (async () => {
      const token = sessionStorage.getItem(KEY);
      if (!token) throw new ApiError('Войдите в аккаунт', 401);
      try { store(await request<Tokens>('/auth/refresh', 'POST', { refresh_token: token })); }
      catch (error) { if (error instanceof ApiError && error.status === 401) { clear(); window.dispatchEvent(new Event('laundry-session-expired')); } throw error; }
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}
async function me(): Promise<User> { return toUser(await request<ApiUser>('/auth/me', 'GET', undefined, true)); }
export async function getSessionUser(): Promise<User | null> {
  if (!sessionStorage.getItem(KEY)) return null;
  await refreshAccess();
  return me();
}
export async function login(name: string, email: string, password: string, register: boolean): Promise<User> {
  store(await request<Tokens>(register ? '/auth/register' : '/auth/login', 'POST',
    register ? { name, email, password } : { email, password }));
  return me();
}
export async function logout(): Promise<void> {
  if (refreshing) await refreshing.catch(() => {});
  const token = sessionStorage.getItem(KEY);
  // Не сообщаем об успешном выходе, если сервер не подтвердил отзыв.
  if (token) await request<void>('/auth/logout', 'POST', { refresh_token: token });
  clear();
}
export async function updateProfile(id: string, patch: ProfileUpdate): Promise<User> {
  return toUser(await request<ApiUser>(`/users/${id}`, 'PATCH', patch, true));
}
