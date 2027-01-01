import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import type { Meta, RestaurantDetail, Review, ReviewSource, SavedList } from '../types';
import { reviewLinks } from '../reviewLinks';
import { ASPECTS, ASPECT_LABEL, SOURCE_LABEL } from '../types';
import ReviewForm from './ReviewForm';
import { AspectBars, BeenButton, Chili, Highlighted, SaveButton, SourceBadge, Stars, fmt, metaLine, price } from './ui';

interface Props {
  id: number;
  meta: Meta;
  defaultNative: boolean;
  saved: boolean;
  been: boolean;
  onToggleList: (id: number, list: SavedList) => void;
  onClose: () => void;
  onChanged: () => void;
}

type Tab = 'all' | 'native' | ReviewSource;
type ReviewSort = 'helpful' | 'newest' | 'high' | 'low';
const SOURCES: ReviewSource[] = ['Google', 'Xiaohongshu', 'Reddit', 'OnSite'];

const SORTERS: Record<ReviewSort, (a: Review, b: Review) => number> = {
  helpful: (a, b) => b.helpfulCount - a.helpfulCount || b.createdAt.localeCompare(a.createdAt),
  newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
  high: (a, b) => b.rating - a.rating,
  low: (a, b) => a.rating - b.rating,
};

const subRatings = (v: Review): [string, number][] =>
  ASPECTS.map((a) => [ASPECT_LABEL[a], v[`${a}Rating` as const]] as [string, number | null]).filter(
    (x): x is [string, number] => x[1] !== null,
  );

function ReviewItem({ v, onHelpful }: { v: Review; onHelpful: (id: number) => void }) {
  const voted = v.votedByMe;
  return (
    <div className="review">
      <div className="review-meta">
        <SourceBadge source={v.source} />
        <b>{v.author}</b>
        {v.isMine && <span className="demo">You</span>}
        <span className={`origin ${v.isNative ? 'native' : ''}`}>from {v.reviewerOrigin}</span>
        {v.tasteMatch !== null && (
          <span className={`match ${v.tasteMatch >= 60 ? 'high' : ''}`} title="How similar this reviewer’s taste is to yours">
            {v.tasteMatch}% taste match
          </span>
        )}
        <Stars n={v.rating} />
        <span className="muted">{new Date(v.createdAt).toLocaleDateString('en-NZ')}</span>
      </div>
      <p>
        <Highlighted text={v.text} phrases={v.highlights} />
      </p>
      {(v.recommendedDishes.length > 0 || v.avoidDishes.length > 0 || v.tastes.length > 0 || v.occasions.length > 0 || v.diets.length > 0 || subRatings(v).length > 0 || v.spiceRating !== null) && (
        <div className="review-tags">
          {v.recommendedDishes.map((d) => (
            <span key={`r-${d}`} className="dish">👍 {d}</span>
          ))}
          {v.avoidDishes.map((d) => (
            <span key={`a-${d}`} className="dish bad">{d}</span>
          ))}
          {v.tastes.map((t) => (
            <span key={`t-${t}`} className="tag">{t}</span>
          ))}
          {v.occasions.map((o) => (
            <span key={`o-${o}`} className="tag occasion">{o}</span>
          ))}
          {v.diets.map((d) => (
            <span key={`d-${d}`} className="tag diet">{d}</span>
          ))}
          {subRatings(v).map(([label, n]) => (
            <span key={`s-${label}`} className="tag">{label} {n}/5</span>
          ))}
          {v.spiceRating !== null && <Chili level={v.spiceRating} />}
        </div>
      )}
      {v.isMine ? (
        v.helpfulCount > 0 && <span className="helpful on">👍 {v.helpfulCount} found this helpful</span>
      ) : (
        <button type="button" className={`helpful ${voted ? 'on' : ''}`} disabled={voted} onClick={() => onHelpful(v.id)}>
          👍 Helpful{v.helpfulCount > 0 && ` · ${v.helpfulCount}`}
        </button>
      )}
    </div>
  );
}

export default function RestaurantModal({ id, meta, defaultNative, saved, been, onToggleList, onClose, onChanged }: Props) {
  const [detail, setDetail] = useState<RestaurantDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(defaultNative ? 'native' : 'all');
  const [sort, setSort] = useState<ReviewSort>('helpful');

  const { user, requestLogin } = useAuth();

  // Reload when the user signs in/out so "voted by me" / "is mine" flags are right.
  const load = useCallback(() => {
    api.restaurant(id).then(setDetail).catch((e: Error) => setError(e.message));
  }, [id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(load, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const markHelpful = async (reviewId: number) => {
    if (!user) {
      requestLogin();
      return;
    }
    try {
      const { helpfulCount } = await api.helpful(reviewId);
      setDetail((d) =>
        d && {
          ...d,
          reviews: d.reviews.map((v) => (v.id === reviewId ? { ...v, helpfulCount, votedByMe: true } : v)),
        },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    }
  };

  const r = detail?.restaurant;
  const reviews = (detail?.reviews ?? [])
    .filter((v) => (tab === 'all' ? true : tab === 'native' ? v.isNative : v.source === tab))
    .sort(SORTERS[sort]);

  const knownDishes = r
    ? [...new Set([...r.mustOrder, ...r.avoid, ...(detail?.reviews ?? []).flatMap((v) => [...v.recommendedDishes, ...v.avoidDishes])])]
    : [];

  return (
    <div className="mask" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        {error && <div className="error">{error}</div>}
        {!r ? (
          !error && <div className="muted">Loading…</div>
        ) : (
          <>
            <div className="modal-head">
              <div>
                <h2>
                  {r.flag} {r.name} {r.isDemo && <span className="demo">Demo</span>}
                </h2>
                <div className="meta">
                  {metaLine(r.englishName !== r.name ? r.englishName : '', r.cuisineName, r.suburb || r.area, price(r.priceLevel))}
                </div>
              </div>
              <div className="card-actions">
                <SaveButton saved={saved} onClick={() => onToggleList(r.id, 'want')} />
                <BeenButton been={been} onClick={() => onToggleList(r.id, 'been')} />
                <button className="close" onClick={onClose} aria-label="Close">×</button>
              </div>
            </div>

            <div className="info">
              {detail?.address && <div>📍 {detail.address}</div>}
              {detail?.openingHours && <div>🕐 {detail.openingHours}</div>}
              {detail?.phone && <div>📞 {detail.phone}</div>}
              <div className="links">
                {detail?.website && /^https?:\/\//i.test(detail.website) && (
                  <a href={detail.website} target="_blank" rel="noreferrer">Website</a>
                )}
                {detail?.osmUrl && <a href={detail.osmUrl} target="_blank" rel="noreferrer">View on OpenStreetMap</a>}
              </div>
              {reviewLinks(r, detail?.address).length > 0 && (
                <div className="links review-links">
                  <span className="muted">Read reviews on:</span>
                  {reviewLinks(r, detail?.address).map((l) => (
                    <a key={l.label} href={l.url} target="_blank" rel="noreferrer">{l.label} ↗</a>
                  ))}
                </div>
              )}
            </div>

            <div className="ai">
              💡 <b>In short: </b>{detail?.aiVerdict || 'Not enough reviews for a verdict yet.'}
              {r.summary && <div className="ai-summary">{r.summary}</div>}
            </div>

            {(r.occasions.length > 0 || r.diets.length > 0) && (
              <div className="tags" style={{ marginTop: 12 }}>
                <span className="muted small">Good for:</span>
                {r.occasions.map((o) => (
                  <span key={o} className="tag occasion">{o}</span>
                ))}
                {r.diets.map((d) => (
                  <span key={d} className="tag diet">{d}</span>
                ))}
              </div>
            )}

            {(r.mustOrder.length > 0 || r.avoid.length > 0) && (
              <div className="dishes" style={{ marginTop: 12 }}>
                {r.mustOrder.map((d) => (
                  <span key={d} className="dish">👍 {d}</span>
                ))}
                {r.avoid.map((d) => (
                  <span key={d} className="dish bad">{d}</span>
                ))}
              </div>
            )}

            {/* Reviews and average rating per source, so a low Google score next to a high RedNote one stands out. */}
            <div className="bars">
              {SOURCES.map((s) => {
                const n = r.sourceCounts[s] ?? 0;
                const avg = r.sourceRatings[s];
                return (
                  <div className="bar-row" key={s}>
                    <span>{SOURCE_LABEL[s]}</span>
                    <div className="bar">
                      <i className={`s-${s}`} style={{ width: `${r.reviewCount ? (n / r.reviewCount) * 100 : 0}%` }} />
                    </div>
                    <span>{n}</span>
                    <span className="bar-avg" title="Average rating from this source">
                      {avg !== undefined ? `★ ${avg.toFixed(1)}` : ''}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="scores">
              <div className="score native">
                <div className="n">{fmt(r.nativeRating)}</div>
                <div className="l">Rating from {r.originLabel} reviewers</div>
              </div>
              <div className="score">
                <div className="n">{fmt(r.overallRating)}</div>
                <div className="l">Rating from all reviewers</div>
              </div>
              {user && (
                <div className="score match" title="Weighted by how similar each reviewer’s taste is to yours">
                  <div className="n">{fmt(detail?.matchRating ?? null)}</div>
                  <div className="l">
                    {detail?.matchReviewCount
                      ? `For you · ${detail.matchReviewCount} reviewer${detail.matchReviewCount === 1 ? '' : 's'} like you`
                      : 'For you · review a few places to unlock'}
                  </div>
                </div>
              )}
            </div>

            {Object.keys(r.aspectRatings).length > 0 && (
              <section className="modal-section">
                <h3>How it scores</h3>
                <AspectBars ratings={r.aspectRatings} />
                <p className="muted small">Uses reviewers’ sub-ratings, or reads them from the review text.</p>
              </section>
            )}

            {(detail?.dishes.length ?? 0) > 0 && (
              <section className="modal-section">
                <h3>Dish ranking</h3>
                <ol className="dish-rank">
                  {detail!.dishes.map((d) => (
                    <li key={d.name} className={d.score > 0 ? 'good' : d.score < 0 ? 'bad' : ''}>
                      <span className="dish-name">{d.name}</span>
                      <span className="muted small">
                        👍 {d.positive} · 👎 {d.negative} · {d.mentions} mention{d.mentions === 1 ? '' : 's'}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <div className="review-toolbar">
              <div className="chips">
                {(['all', 'native', ...SOURCES] as Tab[]).map((t) => (
                  <button key={t} className={`chip ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
                    {t === 'all' ? 'All' : t === 'native' ? `From ${r.originLabel}` : SOURCE_LABEL[t]}
                  </button>
                ))}
              </div>
              <select value={sort} onChange={(e) => setSort(e.target.value as ReviewSort)}>
                <option value="helpful">Most helpful</option>
                <option value="newest">Newest</option>
                <option value="high">Highest rated</option>
                <option value="low">Lowest rated</option>
              </select>
            </div>

            {reviews.length === 0 ? (
              <div className="empty small">No reviews here yet</div>
            ) : (
              reviews.map((v) => <ReviewItem key={v.id} v={v} onHelpful={markHelpful} />)
            )}

            <ReviewForm
              restaurantId={r.id}
              meta={meta}
              knownDishes={knownDishes}
              alreadyReviewed={(detail?.reviews ?? []).some((v) => v.isMine)}
              onCreated={() => {
                load();
                onChanged();
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
