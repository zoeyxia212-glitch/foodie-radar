import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import type { TagCount, TasteProfile } from '../types';
import { Chili, fmt } from './ui';

function TagList({ title, items }: { title: string; items: TagCount[] }) {
  if (items.length === 0) return null;
  const max = Math.max(...items.map((i) => i.count));
  return (
    <section>
      <h3>{title}</h3>
      {items.map((i) => (
        <div className="bar-row" key={i.name}>
          <span>{i.name}</span>
          <div className="bar">
            <i className="aspect-fill good" style={{ width: `${(i.count / max) * 100}%` }} />
          </div>
          <span>{i.count}</span>
        </div>
      ))}
    </section>
  );
}

/** Your taste profile, built from your reviews and lists. Powers the "for you" score. */
export default function TasteProfileView() {
  const { user, requestLogin } = useAuth();
  const [profile, setProfile] = useState<TasteProfile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    api.tasteProfile().then(setProfile).catch((e: Error) => setError(e.message));
  }, [user]);

  if (!user) {
    return (
      <div className="empty">
        <p>Review a few places to build your taste profile and see ratings from reviewers like you.</p>
        <button type="button" className="primary" onClick={requestLogin}>Log in</button>
      </div>
    );
  }
  if (error) return <div className="error">{error}</div>;
  if (!profile) return <div className="empty">Loading…</div>;

  return (
    <div className="taste-profile">
      <div className="scores">
        <div className="score">
          <div className="n">{profile.reviewCount}</div>
          <div className="l">Reviews written</div>
        </div>
        <div className="score">
          <div className="n">{fmt(profile.averageRating)}</div>
          <div className="l">Your average rating</div>
        </div>
        <div className="score">
          <div className="n">{profile.wantCount} ♥ · {profile.beenCount} ✓</div>
          <div className="l">Want to try · been</div>
        </div>
      </div>

      {profile.averageSpice !== null && (
        <p>
          Your spice level: <Chili level={Math.round(profile.averageSpice)} />
        </p>
      )}

      {profile.reviewCount === 0 ? (
        <div className="empty small">No reviews yet. Your profile fills in as you review places.</div>
      ) : (
        <div className="profile-grid">
          <TagList title="👅 Tastes you pick" items={profile.tastes} />
          <TagList title="🌏 Cuisines you rate 4★+" items={profile.cuisines} />
          <TagList title="👍 Dishes you recommend" items={profile.favouriteDishes} />
        </div>
      )}

      <p className="muted small">
        The “for you” score on each restaurant weights reviewers by how closely their ratings and taste tags match
        yours.
      </p>
    </div>
  );
}
