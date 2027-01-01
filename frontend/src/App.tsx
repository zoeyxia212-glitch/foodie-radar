import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api, onServerWaking } from './api';
import { useAuth } from './auth';
import AuthModal from './components/AuthModal';
import FilterPanel from './components/FilterPanel';
import RestaurantCard from './components/RestaurantCard';
import RestaurantModal from './components/RestaurantModal';
import DishSearch from './components/DishSearch';
import GroupsPanel from './components/GroupsPanel';
import TasteProfileView from './components/TasteProfileView';
import type { Filters, LatLon, Meta, RestaurantSummary, SavedList, SortKey } from './types';

type Page = 'restaurants' | 'dishes' | 'groups' | 'me';
const PAGES: [Page, string][] = [
  ['restaurants', '🍽 Restaurants'],
  ['dishes', '🥢 Dishes'],
  ['groups', '👯 Group pick'],
  ['me', '👅 My taste'],
];

type Lists = Record<SavedList, Set<number>>;
const NO_LISTS: Lists = { want: new Set(), been: new Set() };

// Leaflet is only downloaded when the map is opened.
const MapView = lazy(() => import('./components/MapView'));

const EMPTY: Filters = {
  cuisines: [],
  tastes: [],
  areas: [],
  occasions: [],
  diets: [],
  minSpice: 0,
  nativeOnly: false,
  hasReviews: false,
  savedOnly: false,
  beenOnly: false,
  q: '',
  sort: 'native',
};

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function App() {
  const { user, checking, signOut, requestLogin, loginOpen } = useAuth();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [list, setList] = useState<RestaurantSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [waking, setWaking] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [here, setHere] = useState<LatLon | null>(null);
  const [locating, setLocating] = useState(false);

  const [lists, setLists] = useState<Lists>(NO_LISTS);
  const [pageTab, setPageTab] = useState<Page>('restaurants');

  const debounced = useDebounced(filters, 250);

  useEffect(() => onServerWaking(setWaking), []);

  const reloadLists = useCallback(() => {
    api
      .savedLists()
      .then((l) => setLists({ want: new Set(l.want), been: new Set(l.been) }))
      .catch(() => setLists(NO_LISTS));
  }, []);

  // Load the lists on login; clear them (and the list-only filters) on logout.
  useEffect(() => {
    if (!user) {
      setLists(NO_LISTS);
      setFilters((f) => (f.savedOnly || f.beenOnly ? { ...f, savedOnly: false, beenOnly: false } : f));
      return;
    }
    reloadLists();
  }, [user, reloadLists]);

  /** Adds/removes a restaurant on "want" or "been". Marking "been" takes it off "want" (the API does too). */
  const toggleList = async (id: number, which: SavedList) => {
    if (!user) {
      requestLogin();
      return;
    }
    const before = lists;
    const on = lists[which].has(id);
    const next: Lists = { want: new Set(lists.want), been: new Set(lists.been) };
    if (on) next[which].delete(id);
    else {
      next[which].add(id);
      if (which === 'been') next.want.delete(id);
    }
    setLists(next); // optimistic
    try {
      await (on ? api.unsave(id, which) : api.save(id, which));
      const filteredOut =
        (filters.savedOnly && !next.want.has(id)) || (filters.beenOnly && !next.been.has(id));
      if (filteredOut) {
        setList((prev) => prev.filter((r) => r.id !== id));
        setTotal((t) => Math.max(0, t - 1));
      }
    } catch (e) {
      setLists(before);
      setError(e instanceof Error ? e.message : 'Could not update your list');
    }
  };

  const changeFilters = (f: Filters) => {
    if ((f.savedOnly || f.beenOnly) && !user) {
      requestLogin();
      return;
    }
    setFilters(f);
  };

  useEffect(() => {
    api.meta().then(setMeta).catch((e: Error) => setError(e.message));
  }, []);

  /** Loads pages 1..upTo so a refresh keeps what the user has already scrolled through. */
  const load = useCallback(
    async (upTo: number) => {
      // Wait for the login check before asking for the (login-only) saved list.
      if ((debounced.savedOnly || debounced.beenOnly) && !user) return;
      setLoading(true);
      try {
        const pages = await Promise.all(
          Array.from({ length: upTo }, (_, i) => api.restaurants(debounced, i + 1, undefined, here)),
        );
        setList(pages.flatMap((p) => p.items));
        setTotal(pages[0]?.total ?? 0);
        setPage(upTo);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        setLoading(false);
      }
    },
    [debounced, here, user],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  const loadMore = async () => {
    setLoading(true);
    try {
      const next = await api.restaurants(debounced, page + 1, undefined, here);
      setList((prev) => [...prev, ...next.items]);
      setTotal(next.total);
      setPage(page + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  const findNearby = () => {
    if (!('geolocation' in navigator)) {
      setError('This browser does not support location');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHere({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setFilters((f) => ({ ...f, sort: 'distance' }));
        setLocating(false);
      },
      () => {
        setError('Could not get your location. Please check the browser location permission.');
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };

  return (
    <>
      <header className="site-header">
        <div className="brand">
          <h1>Foodie <span>Radar</span></h1>
          <p>Reviews from every platform, boiled down to the bits that actually help</p>
        </div>
        <input
          className="search"
          placeholder="Search restaurants, dishes or suburbs, e.g. “laksa”, “Takapuna”"
          value={filters.q}
          onChange={(e) => {
            setFilters({ ...filters, q: e.target.value });
            setPageTab('restaurants');
          }}
        />
        <div className="account">
          {checking ? null : user ? (
            <>
              <span className="muted small">
                {user.displayName} · from {user.origin}
              </span>
              <button type="button" className="link" onClick={signOut}>Log out</button>
            </>
          ) : (
            <button type="button" className="secondary" onClick={requestLogin}>Log in / Sign up</button>
          )}
        </div>
      </header>

      {waking && (
        <div className="notice" role="status">
          ☕ Waking up the server. The first visit can take up to a minute, then it's quick.
        </div>
      )}

      <nav className="page-tabs">
        {PAGES.map(([key, label]) => (
          <button key={key} type="button" className={pageTab === key ? 'on' : ''} onClick={() => setPageTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      {pageTab === 'dishes' && (
        <main className="page">
          <DishSearch here={here} onFindNearby={findNearby} locating={locating} onOpen={setOpenId} />
        </main>
      )}
      {pageTab === 'groups' && (
        <main className="page">
          <GroupsPanel onOpen={setOpenId} />
        </main>
      )}
      {pageTab === 'me' && (
        <main className="page">
          <TasteProfileView />
        </main>
      )}

      <div className="layout" hidden={pageTab !== 'restaurants'}>
        {meta ? (
          <FilterPanel meta={meta} filters={filters} onChange={changeFilters} onReset={() => setFilters(EMPTY)} />
        ) : (
          <aside className="filters muted">Loading filters…</aside>
        )}

        <main>
          <div className="topbar">
            <span className="muted">
              {loading && list.length === 0 ? 'Loading…' : `${total} restaurant${total === 1 ? '' : 's'} found`}
            </span>
            <div className="topbar-actions">
              <button type="button" className="secondary" onClick={findNearby} disabled={locating}>
                {locating ? 'Locating…' : '📍 Near me'}
              </button>
              <div className="segmented">
                <button type="button" className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>List</button>
                <button type="button" className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>Map</button>
              </div>
              <select
                value={filters.sort}
                onChange={(e) => setFilters({ ...filters, sort: e.target.value as SortKey })}
              >
                <option value="native">Sort by authenticity</option>
                <option value="overall">Sort by overall rating</option>
                <option value="reviews">Sort by most reviewed</option>
                <option value="distance" disabled={!here}>Sort by distance{here ? '' : ' (tap “Near me” first)'}</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="error">
              {error}
              <button type="button" className="link" onClick={() => setError(null)}>Dismiss</button>
            </div>
          )}

          {error && list.length === 0 ? null : !loading && list.length === 0 ? (
            <div className="empty">
              {filters.savedOnly
                ? 'Nothing on your want-to-try list yet. Tap ♡ on a restaurant to save it.'
                : 'No restaurants match. Try loosening the filters 🍜'}
            </div>
          ) : view === 'map' ? (
            <Suspense fallback={<div className="empty">Loading map…</div>}>
              <MapView items={list} here={here} onOpen={setOpenId} />
            </Suspense>
          ) : (
            <div className="grid">
              {list.map((r) => (
                <RestaurantCard
                  key={r.id}
                  r={r}
                  onOpen={setOpenId}
                  saved={lists.want.has(r.id)}
                  been={lists.been.has(r.id)}
                  onToggleList={toggleList}
                />
              ))}
            </div>
          )}

          {list.length < total && (
            <div className="more">
              <button type="button" className="secondary" onClick={loadMore} disabled={loading}>
                {loading ? 'Loading…' : `Load more (${total - list.length} left)`}
              </button>
              {view === 'map' && <div className="muted small">The map shows loaded restaurants only</div>}
            </div>
          )}
        </main>
      </div>

      <footer className="site-footer">
        Restaurant data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> (ODbL)
      </footer>

      {openId !== null && meta && (
        <RestaurantModal
          id={openId}
          meta={meta}
          defaultNative={filters.nativeOnly}
          saved={lists.want.has(openId)}
          been={lists.been.has(openId)}
          onToggleList={toggleList}
          onClose={() => setOpenId(null)}
          onChanged={() => load(page)}
        />
      )}

      {loginOpen && meta && <AuthModal origins={meta.origins} />}
    </>
  );
}
