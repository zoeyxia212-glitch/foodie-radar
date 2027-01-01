import { describe, expect, it } from 'vitest';
import { reviewLinks } from './reviewLinks';

const place = { name: '老成都 & Co', englishName: 'Old Chengdu & Co', suburb: 'Albany', isDemo: false };

describe('reviewLinks', () => {
  it('searches Google Maps by English name and address', () => {
    const url = new URL(reviewLinks(place, '12 Dominion Road, Mount Eden')[0].url);
    expect(url.hostname).toBe('www.google.com');
    expect(url.searchParams.get('query')).toBe('Old Chengdu & Co, 12 Dominion Road, Mount Eden, Auckland');
  });

  it('falls back to the suburb and does not repeat Auckland', () => {
    expect(new URL(reviewLinks(place, '')[0].url).searchParams.get('query')).toBe('Old Chengdu & Co, Albany, Auckland');
    expect(new URL(reviewLinks(place, '1 Queen St, Auckland')[0].url).searchParams.get('query')).toBe(
      'Old Chengdu & Co, 1 Queen St, Auckland',
    );
  });

  it('searches RedNote by the original name', () => {
    expect(new URL(reviewLinks(place)[1].url).searchParams.get('keyword')).toBe('老成都 & Co Auckland');
  });

  it('gives demo restaurants no links', () => {
    expect(reviewLinks({ ...place, isDemo: true })).toEqual([]);
  });
});
