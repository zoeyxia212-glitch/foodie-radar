export type ReviewSource = 'Google' | 'Xiaohongshu' | 'Reddit' | 'OnSite';

export const SOURCE_LABEL: Record<ReviewSource, string> = {
  Google: 'Google',
  Xiaohongshu: 'RedNote',
  Reddit: 'Reddit',
  OnSite: 'Foodie Radar',
};

export interface CuisineInfo {
  key: string;
  name: string;
  flag: string;
  originLabel: string;
  nativeOrigins: string[];
}

export interface Meta {
  cuisines: CuisineInfo[];
  tastes: string[];
  areas: string[];
  origins: string[];
  /** "Good for" tags, e.g. "Date night". */
  occasions: string[];
  /** Dietary options, e.g. "Vegetarian". */
  diets: string[];
}

export type Aspect = 'food' | 'service' | 'ambience' | 'value';
export const ASPECTS: Aspect[] = ['food', 'service', 'ambience', 'value'];
export const ASPECT_LABEL: Record<Aspect, string> = {
  food: 'Food',
  service: 'Service',
  ambience: 'Ambience',
  value: 'Value',
};

export interface AspectScore {
  average: number;
  count: number;
}

export interface DishScore {
  name: string;
  score: number;
  positive: number;
  negative: number;
  mentions: number;
}

export interface DishResult {
  dish: string;
  score: number;
  positive: number;
  negative: number;
  mentions: number;
  restaurantId: number;
  restaurantName: string;
  suburb: string;
  cuisineName: string;
  flag: string;
  distanceKm: number | null;
}

export type SavedList = 'want' | 'been';

export interface SavedLists {
  want: number[];
  been: number[];
}

export interface TagCount {
  name: string;
  count: number;
}

export interface TasteProfile {
  reviewCount: number;
  averageRating: number | null;
  averageSpice: number | null;
  tastes: TagCount[];
  cuisines: TagCount[];
  favouriteDishes: TagCount[];
  wantCount: number;
  beenCount: number;
}

export interface GroupSummary {
  code: string;
  name: string;
  memberCount: number;
  isOwner: boolean;
}

export interface GroupMember {
  id: number;
  displayName: string;
  origin: string;
}

export interface GroupPick {
  restaurant: RestaurantSummary;
  votes: number;
  wantedBy: string[];
  beenBy: string[];
}

export interface Group {
  code: string;
  name: string;
  isOwner: boolean;
  members: GroupMember[];
  picks: GroupPick[];
}

export interface RestaurantSummary {
  id: number;
  name: string;
  englishName: string;
  cuisine: string;
  cuisineName: string;
  flag: string;
  originLabel: string;
  area: string;
  suburb: string;
  priceLevel: number;
  spiceLevel: number;
  tastes: string[];
  mustOrder: string[];
  avoid: string[];
  summary: string;
  overallRating: number | null;
  nativeRating: number | null;
  reviewCount: number;
  nativeReviewCount: number;
  sourceCounts: Partial<Record<ReviewSource, number>>;
  isDemo: boolean;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  occasions: string[];
  /** Average rating per source, e.g. { Google: 3.8, Reddit: 4.5 }. */
  sourceRatings: Partial<Record<ReviewSource, number>>;
  diets: string[];
  /** Food / service / ambience / value; only aspects some review touches. */
  aspectRatings: Partial<Record<Aspect, AspectScore>>;
}

/** One map marker from /api/restaurants/map. */
export type MapPin = Pick<
  RestaurantSummary,
  'id' | 'name' | 'flag' | 'cuisineName' | 'area' | 'suburb' | 'latitude' | 'longitude' | 'distanceKm' | 'nativeRating' | 'overallRating' | 'reviewCount'
>;

export interface Review {
  id: number;
  source: ReviewSource;
  author: string;
  reviewerOrigin: string;
  isNative: boolean;
  rating: number;
  text: string;
  highlights: string[];
  recommendedDishes: string[];
  avoidDishes: string[];
  tastes: string[];
  spiceRating: number | null;
  priceLevel: number | null;
  helpfulCount: number;
  votedByMe: boolean;
  isMine: boolean;
  createdAt: string;
  occasions: string[];
  diets: string[];
  foodRating: number | null;
  serviceRating: number | null;
  ambienceRating: number | null;
  valueRating: number | null;
  /** 0-100 taste similarity to you; null when unknown. */
  tasteMatch: number | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RestaurantDetail {
  restaurant: RestaurantSummary;
  aiVerdict: string;
  address: string;
  website: string | null;
  phone: string | null;
  openingHours: string | null;
  osmUrl: string | null;
  reviews: Review[];
  dishes: DishScore[];
  /** Rating from reviewers whose taste matches yours. */
  matchRating: number | null;
  matchReviewCount: number;
}

export type SortKey = 'native' | 'overall' | 'reviews' | 'distance';

export interface User {
  id: number;
  displayName: string;
  origin: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Filters {
  cuisines: string[];
  tastes: string[];
  areas: string[];
  occasions: string[];
  diets: string[];
  minSpice: number;
  nativeOnly: boolean;
  hasReviews: boolean;
  /** Only the user's "want to try" list. Needs login. */
  savedOnly: boolean;
  /** Only places on your "been there" list. Needs login. */
  beenOnly: boolean;
  q: string;
  sort: SortKey;
}

export interface NewReview {
  rating: number;
  text: string;
  recommendedDishes: string[];
  avoidDishes: string[];
  tastes: string[];
  spiceRating: number | null;
  priceLevel: number | null;
  occasions: string[];
  diets: string[];
  foodRating: number | null;
  serviceRating: number | null;
  ambienceRating: number | null;
  valueRating: number | null;
}
