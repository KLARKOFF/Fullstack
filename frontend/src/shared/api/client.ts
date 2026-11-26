import { ApiError } from './errors';

const KEY = 'laundry_refresh_v1';
const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
export type Tokens = { access_token: string; refresh_token: string };

let access: string | null = null;
let refreshing: Promise<void> | null = null;
let generation = 0;
let closing = false;

const messages: Record<number, string> = {
  400: 'Некорректный запрос',
  401: 'Войдите в аккаунт',
  403: 'Недостаточно прав',
  404: 'Объект не найден',
  409: 'Конфликт данных',
  422: 'Проверьте введённые данные',
  500: 'Внутренняя ошибка сервера',
  503: 'Сервис временно недоступен',
};

function saveTokens(tokens: Tokens) {
  access = tokens.access_token;
  sessionStorage.setItem(KEY, tokens.refresh_token);
}

/** Новая сессия: ответы от предыдущей больше не должны менять её состояние. */
export function store(tokens: Tokens) {
  generation++;
  saveTokens(tokens);
}

function clear() {
  generation++;
  access = null;
  sessionStorage.removeItem(KEY);
}

function expire() {
  clear();
  window.dispatchEvent(new Event('laundry-session-expired'));
}

export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  protectedRoute = false,
  retry = true,
): Promise<T> {
  if (protectedRoute && closing) throw new ApiError('Сессия завершается', 401);
  const sentAccess = access;
  const sentGeneration = generation;
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(protectedRoute && sentAccess ? { Authorization: `Bearer ${sentAccess}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Сервер недоступен. Проверьте подключение.', 0);
  }

  if (protectedRoute && (sentGeneration !== generation || closing)) {
    throw new ApiError('Сессия изменилась', 401);
  }
  if (response.status === 401 && protectedRoute && retry) {
    // Если другой запрос уже обновил access, повторно refresh не вызываем.
    if (!access || access === sentAccess) await refreshAccess();
    if (sentGeneration !== generation || closing) throw new ApiError('Сессия изменилась', 401);
    return request<T>(path, method, body, true, false);
  }
  if (response.status === 401 && protectedRoute) expire();

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    const detail = error.detail;
    const validation = Array.isArray(detail)
      ? detail.map((item: { loc?: string[]; msg?: string }) =>
          `${item.loc?.slice(1).join('.') || 'Поле'}: ${item.msg || 'Некорректное значение'}`,
        ).join('; ')
      : undefined;
    throw new ApiError(
      typeof detail === 'string' ? detail : validation || messages[response.status] || `Ошибка HTTP ${response.status}`,
      response.status,
    );
  }
  return response.status === 204 ? undefined as T : response.json();
}

/** Все параллельные запросы используют одну операцию ротации refresh token. */
export async function refreshAccess() {
  if (closing) throw new ApiError('Сессия завершается', 401);
  if (!refreshing) {
    const startedGeneration = generation;
    refreshing = (async () => {
      const token = sessionStorage.getItem(KEY);
      if (!token) throw new ApiError('Войдите в аккаунт', 401);
      try {
        const tokens = await request<Tokens>('/auth/refresh', 'POST', { refresh_token: token });
        if (generation !== startedGeneration) throw new ApiError('Сессия изменилась', 401);
        saveTokens(tokens);
      } catch (error) {
        if (generation === startedGeneration && error instanceof ApiError && error.status === 401) expire();
        throw error;
      }
    })().finally(() => { refreshing = null; });
  }
  return refreshing;
}

export const hasSession = () => !!sessionStorage.getItem(KEY);

export async function endSession() {
  if (closing) return;
  closing = true;
  try {
    if (refreshing) await refreshing.catch(() => {});
    const token = sessionStorage.getItem(KEY);
    // Выход подтверждается только после отзыва сессии на сервере.
    if (token) await request<void>('/auth/logout', 'POST', { refresh_token: token });
    clear();
  } finally {
    closing = false;
  }
}
