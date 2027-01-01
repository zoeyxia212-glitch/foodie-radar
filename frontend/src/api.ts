import type {
  AuthResponse,
  DishResult,
  Group,
  GroupSummary,
  SavedList,
  SavedLists,
  TasteProfile,
  Filters,
  LatLon,
  MapPin,
  Meta,
  NewReview,
  Paged,
  RestaurantDetail,
  RestaurantSummary,
  Review,
  User,
} from './types';

const BASE = import.meta.env.VITE_API_BASE ?? '';
export const PAGE_SIZE = 24;

// ---------- token storage ----------
// localStorage keeps the user signed in across tabs. For a public launch, consider an
// httpOnly cookie instead so injected scripts can't read the token.
const TOKEN_KEY = 'foodie-radar-token';
export const tokenStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable */
    }
  },
};

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

// ---------- waking up the free server ----------
// The API host sleeps when idle and takes about a minute to start. Until then requests fail:
// either 502/503/504, or a network error because the host's own error page has no CORS headers.
const RETRY_EVERY_MS = 4000;
const GIVE_UP_AFTER_MS = 90_000;
const SLOW_AFTER_MS = 3000;

let slowRequests = 0;
const wakingListeners = new Set<(waking: boolean) => void>();

/** Calls back with true while any read is waiting on a sleeping server. Returns an unsubscribe function. */
export function onServerWaking(listener: (waking: boolean) => void): () => void {
  wakingListeners.add(listener);
  listener(slowRequests > 0);
  return () => {
    wakingListeners.delete(listener);
  };
}

function changeSlowRequests(by: number) {
  slowRequests += by;
  wakingListeners.forEach((l) => l(slowRequests > 0));
}

/** fetch that keeps retrying reads while the server starts. Writes are never repeated. */
async function fetchWhenAwake(url: string, init: RequestInit): Promise<Response> {
  if (init.method && init.method !== 'GET') return fetch(url, init);

  const startedAt = Date.now();
  let markedSlow = false;
  const slowTimer = setTimeout(() => {
    markedSlow = true;
    changeSlowRequests(1);
  }, SLOW_AFTER_MS);

  try {
    for (;;) {
      const outOfTime = Date.now() - startedAt >= GIVE_UP_AFTER_MS;
      try {
        const res = await fetch(url, init);
        if (outOfTime || ![502, 503, 504].includes(res.status)) return res;
      } catch (e) {
        if (outOfTime) throw e;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_EVERY_MS));
    }
  } finally {
    clearTimeout(slowTimer);
    if (markedSlow) changeSlowRequests(-1);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = tokenStore.get();
  const res = await fetchWhenAwake(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    let message =
      res.status === 401 ? 'Please log in first' : res.status === 429 ? 'Too many requests, please try again shortly' : `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.errors) message = Object.values(body.errors as Record<string, string[]>).flat().join('；');
      else if (body?.message) message = body.message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

function filterParams(f: Filters, here?: LatLon | null): URLSearchParams {
  const p = new URLSearchParams();
  f.cuisines.forEach((c) => p.append('cuisines', c));
  f.tastes.forEach((t) => p.append('tastes', t));
  f.areas.forEach((a) => p.append('areas', a));
  f.occasions.forEach((o) => p.append('occasions', o));
  f.diets.forEach((d) => p.append('diets', d));
  if (f.minSpice > 0) p.set('minSpice', String(f.minSpice));
  if (f.nativeOnly) p.set('nativeOnly', 'true');
  if (f.hasReviews) p.set('hasReviews', 'true');
  if (f.savedOnly) p.set('savedOnly', 'true');
  if (f.beenOnly) p.set('beenOnly', 'true');
  if (f.q.trim()) p.set('q', f.q.trim());
  if (here) {
    p.set('lat', here.lat.toFixed(5));
    p.set('lon', here.lon.toFixed(5));
  }
  p.set('sort', f.sort);
  return p;
}

export const api = {
  meta: () => request<Meta>('/api/meta'),

  restaurants: (f: Filters, page: number, pageSize = PAGE_SIZE, here?: LatLon | null) => {
    const p = filterParams(f, here);
    p.set('page', String(page));
    p.set('pageSize', String(pageSize));
    return request<Paged<RestaurantSummary>>(`/api/restaurants?${p}`);
  },

  /** Every match at once, for the map. */
  mapPins: (f: Filters, here?: LatLon | null) => request<MapPin[]>(`/api/restaurants/map?${filterParams(f, here)}`),

  restaurant: (id: number) => request<RestaurantDetail>(`/api/restaurants/${id}`),

  addReview: (id: number, body: NewReview) => post<Review>(`/api/restaurants/${id}/reviews`, body),

  helpful: (reviewId: number) => post<{ helpfulCount: number }>(`/api/reviews/${reviewId}/helpful`),

  register: (body: { email: string; password: string; displayName: string; origin: string }) =>
    post<AuthResponse>('/api/auth/register', body),

  login: (body: { email: string; password: string }) => post<AuthResponse>('/api/auth/login', body),

  me: () => request<User>('/api/auth/me'),

  // "Want to try" / "been there" lists
  savedLists: () => request<SavedLists>('/api/me/saved'),
  save: (restaurantId: number, list: SavedList = 'want') =>
    request<void>(`/api/me/saved/${restaurantId}?list=${list}`, { method: 'PUT' }),
  unsave: (restaurantId: number, list: SavedList = 'want') =>
    request<void>(`/api/me/saved/${restaurantId}?list=${list}`, { method: 'DELETE' }),

  tasteProfile: () => request<TasteProfile>('/api/me/taste-profile'),

  dishes: (q: string, here?: LatLon | null, sort: 'score' | 'distance' = 'score') => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    if (here) {
      p.set('lat', here.lat.toFixed(5));
      p.set('lon', here.lon.toFixed(5));
    }
    p.set('sort', sort);
    return request<DishResult[]>(`/api/dishes?${p}`);
  },

  // Group picks
  groups: () => request<GroupSummary[]>('/api/groups'),
  group: (code: string) => request<Group>(`/api/groups/${encodeURIComponent(code)}`),
  createGroup: (name: string) => post<Group>('/api/groups', { name }),
  joinGroup: (code: string) => post<Group>(`/api/groups/${encodeURIComponent(code.trim())}/join`),
  leaveGroup: (code: string) =>
    request<void>(`/api/groups/${encodeURIComponent(code)}/members/me`, { method: 'DELETE' }),
};
