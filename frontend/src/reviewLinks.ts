import type { RestaurantSummary } from './types';

type Place = Pick<RestaurantSummary, 'name' | 'englishName' | 'suburb' | 'isDemo'>;

export interface ReviewLink {
  label: string;
  url: string;
}

/**
 * Search links to review sites. We link out instead of copying reviews, because those sites
 * don't allow their content to be stored here. Demo restaurants are fictional, so they get none.
 */
export function reviewLinks(place: Place, address?: string | null): ReviewLink[] {
  if (place.isDemo) return [];

  const where = address || place.suburb;
  const mapsQuery = [place.englishName || place.name, where, /auckland/i.test(where) ? '' : 'Auckland']
    .filter(Boolean)
    .join(', ');

  return [
    {
      label: 'Google reviews',
      url: `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: mapsQuery })}`,
    },
    {
      label: 'RedNote posts',
      url: `https://www.xiaohongshu.com/search_result?${new URLSearchParams({ keyword: `${place.name} Auckland` })}`,
    },
  ];
}
