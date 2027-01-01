import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, onServerWaking } from './api';
import type { Filters } from './types';

const filters: Filters = {
  cuisines: ['sichuan', 'japan'],
  tastes: ['Mala'],
  areas: [],
  occasions: ['Date night', 'Groups'],
  diets: ['Halal'],
  minSpice: 3,
  nativeOnly: true,
  hasReviews: false,
  savedOnly: true,
  beenOnly: false,
  q: '  laksa ',
  sort: 'native',
};

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('api.restaurants', () => {
  it('turns filters into the query string the backend expects', async () => {
    const fetchMock = mockFetch(200, { items: [], total: 0, page: 1, pageSize: 24 });

    await api.restaurants(filters, 2, 24, { lat: -36.8485, lon: 174.7622 });

    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toBe('/api/restaurants');
    expect(url.searchParams.getAll('cuisines')).toEqual(['sichuan', 'japan']);
    expect(url.searchParams.get('tastes')).toBe('Mala');
    expect(url.searchParams.get('minSpice')).toBe('3');
    expect(url.searchParams.get('nativeOnly')).toBe('true');
    expect(url.searchParams.has('hasReviews')).toBe(false);
    expect(url.searchParams.getAll('occasions')).toEqual(['Date night', 'Groups']);
    expect(url.searchParams.get('savedOnly')).toBe('true');
    expect(url.searchParams.get('diets')).toBe('Halal');
    expect(url.searchParams.has('beenOnly')).toBe(false);
    expect(url.searchParams.get('q')).toBe('laksa');
    expect(url.searchParams.get('page')).toBe('2');
    expect(url.searchParams.get('lat')).toBe('-36.84850');
  });
});

describe('api.mapPins', () => {
  it('sends the same filters as the list, without paging', async () => {
    const fetchMock = mockFetch(200, []);
    await api.mapPins(filters);

    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toBe('/api/restaurants/map');
    expect(url.searchParams.getAll('cuisines')).toEqual(['sichuan', 'japan']);
    expect(url.searchParams.get('q')).toBe('laksa');
    expect(url.searchParams.has('page')).toBe(false);
  });
});

describe('want-to-try list', () => {
  it('saves with PUT and unsaves with DELETE, handling empty 204 responses', async () => {
    const fn = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fn);

    await expect(api.save(7)).resolves.toBeUndefined();
    await expect(api.unsave(7)).resolves.toBeUndefined();

    expect(fn.mock.calls[0][0]).toBe('/api/me/saved/7?list=want');
    expect(fn.mock.calls[0][1].method).toBe('PUT');
    expect(fn.mock.calls[1][1].method).toBe('DELETE');
  });

  it('can target the been-there list', async () => {
    const fn = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fn);

    await api.save(3, 'been');
    expect(fn.mock.calls[0][0]).toBe('/api/me/saved/3?list=been');
  });
});

describe('dish search and groups', () => {
  it('builds the dish search query', async () => {
    const fetchMock = mockFetch(200, []);
    await api.dishes(' laksa ', { lat: -36.8, lon: 174.7 }, 'distance');

    const url = new URL(fetchMock.mock.calls[0][0] as string, 'http://localhost');
    expect(url.pathname).toBe('/api/dishes');
    expect(url.searchParams.get('q')).toBe('laksa');
    expect(url.searchParams.get('sort')).toBe('distance');
    expect(url.searchParams.get('lat')).toBe('-36.80000');
  });

  it('joins a group by its trimmed code', async () => {
    const fetchMock = mockFetch(200, { code: 'K7Q2MX', name: 'x', isOwner: false, members: [], picks: [] });
    await api.joinGroup(' K7Q2MX ');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/groups/K7Q2MX/join');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });
});

describe('error handling', () => {
  it('surfaces backend validation messages', async () => {
    mockFetch(400, { errors: { rating: ['Rating must be between 1 and 5'] } });

    await expect(api.addReview(1, {
      rating: 9, text: 'x', recommendedDishes: [], avoidDishes: [], tastes: [], spiceRating: null, priceLevel: null, occasions: [],
      diets: [], foodRating: null, serviceRating: null, ambienceRating: null, valueRating: null,
    })).rejects.toThrow('Rating must be between 1 and 5');
  });

  it('gives a friendly message and status for 401', async () => {
    mockFetch(401, {});
    const err = await api.me().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).message).toBe('Please log in first');
  });
});

describe('sleeping server', () => {
  const ok = () => new Response('[]', { status: 200 });

  it('retries reads until the server is up, and reports that it is waking', async () => {
    vi.useFakeTimers();
    const fn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockImplementation(() => Promise.resolve(ok()));
    vi.stubGlobal('fetch', fn);
    const states: boolean[] = [];
    const stop = onServerWaking((w) => states.push(w));

    const result = api.groups();
    await vi.advanceTimersByTimeAsync(10_000);

    await expect(result).resolves.toEqual([]);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(states).toEqual([false, true, false]);
    stop();
  });

  it('gives up after a while', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const result = expect(api.groups()).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(120_000);
    await result;
  });

  it('never repeats writes', async () => {
    const fn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fn);

    await expect(api.createGroup('Friday dinner')).rejects.toThrow('Failed to fetch');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
