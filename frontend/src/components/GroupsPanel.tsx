import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import type { Group, GroupSummary } from '../types';
import { fmt } from './ui';

/**
 * Group pick: friends join with a code, and everyone's "want to try" lists are merged.
 * Places more members want come first.
 */
export default function GroupsPanel({ onOpen }: { onOpen: (restaurantId: number) => void }) {
  const { user, requestLogin } = useAuth();
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [current, setCurrent] = useState<Group | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    if (!user) return;
    api.groups().then(setGroups).catch((e: Error) => setError(e.message));
  }, [user]);

  useEffect(refresh, [refresh]);

  const run = async (fn: () => Promise<Group | void>) => {
    setBusy(true);
    setError(null);
    try {
      const g = await fn();
      if (g) setCurrent(g);
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="empty">
        <p>Pick a place with friends: everyone’s ♥ want-to-try lists are merged into one shortlist.</p>
        <button type="button" className="primary" onClick={requestLogin}>Log in to start</button>
      </div>
    );
  }

  const create = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.createGroup(name)).then(() => setName(''));
  };
  const join = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.joinGroup(code)).then(() => setCode(''));
  };

  return (
    <div className="groups">
      <div className="group-forms">
        <form onSubmit={create}>
          <h3>Start a group</h3>
          <input placeholder="e.g. Friday dinner" value={name} maxLength={50} onChange={(e) => setName(e.target.value)} required />
          <button type="submit" className="primary" disabled={busy}>Create</button>
        </form>
        <form onSubmit={join}>
          <h3>Join with a code</h3>
          <input placeholder="e.g. K7Q2MX" value={code} maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())} required />
          <button type="submit" className="secondary" disabled={busy}>Join</button>
        </form>
      </div>

      {error && <div className="error">{error}</div>}

      {groups.length > 0 && (
        <div className="chips">
          {groups.map((g) => (
            <button
              key={g.code}
              type="button"
              className={`chip ${current?.code === g.code ? 'on' : ''}`}
              onClick={() => run(() => api.group(g.code))}
            >
              {g.name} · {g.memberCount} 👤
            </button>
          ))}
        </div>
      )}

      {current && (
        <section className="group-detail">
          <div className="group-head">
            <div>
              <h2>{current.name}</h2>
              <p className="muted small">
                Share code <b className="code">{current.code}</b> · {current.members.map((m) => m.displayName).join(', ')}
              </p>
            </div>
            <button
              type="button"
              className="link"
              onClick={() =>
                run(async () => {
                  await api.leaveGroup(current.code);
                  setCurrent(null);
                })
              }
            >
              Leave group
            </button>
          </div>

          {current.picks.length === 0 ? (
            <div className="empty small">Nobody has ♥ saved a place yet. Save a few on the Restaurants tab.</div>
          ) : (
            <ol className="group-picks">
              {current.picks.map((p) => {
                const everyone = p.votes === current.members.length;
                return (
                  <li key={p.restaurant.id} className={everyone ? 'everyone' : ''} onClick={() => onOpen(p.restaurant.id)}>
                    <div>
                      <b>
                        {p.restaurant.flag} {p.restaurant.name}
                      </b>
                      <div className="meta">
                        {p.restaurant.cuisineName} · {p.restaurant.suburb || p.restaurant.area} · ★ {fmt(p.restaurant.overallRating)}
                      </div>
                      <div className="muted small">
                        ♥ {p.wantedBy.join(', ')}
                        {p.beenBy.length > 0 && ` · ✓ been: ${p.beenBy.join(', ')}`}
                      </div>
                    </div>
                    <div className="votes">
                      {p.votes}/{current.members.length}
                      {everyone && <span className="small">Everyone!</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
