import type { ActiveSearchCriteria, PropertyType, SavedSearch, SearchFilters } from '../../types';

const PROPERTY_TYPES = new Set<PropertyType | 'ALL'>(['house', 'apartment', 'land', 'shop', 'ALL']);
const FILTER_KEYS: (keyof SearchFilters)[] = [
  'minPrice', 'maxPrice', 'minBedrooms', 'minBathrooms', 'minArea', 'maxArea',
];

const asNullableNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const normalizeFilters = (value: unknown): SearchFilters => {
  const source = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const filters: SearchFilters = {
    minPrice: null,
    maxPrice: null,
    minBedrooms: null,
    minBathrooms: null,
    minArea: null,
    maxArea: null,
  };
  FILTER_KEYS.forEach(key => { filters[key] = asNullableNumber(source[key]); });
  return filters;
};

const normalizeCriteria = (value: unknown, query: string): ActiveSearchCriteria | undefined => {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Record<string, unknown>;
  const intent = source.transactionIntent === 'rent' || source.transactionIntent === 'sale'
    ? source.transactionIntent
    : null;
  return {
    residualQuery: typeof source.residualQuery === 'string' ? source.residualQuery : query,
    city: typeof source.city === 'string' ? source.city : null,
    neighborhood: typeof source.neighborhood === 'string' ? source.neighborhood : null,
    isInterpreted: source.isInterpreted === true,
    transactionIntent: intent,
  };
};

export const normalizeSavedSearches = (value: unknown): SavedSearch[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const source = item as Record<string, unknown>;
    if (typeof source.id !== 'string' || typeof source.query !== 'string' || typeof source.label !== 'string') return [];
    const type = PROPERTY_TYPES.has(source.type as PropertyType | 'ALL')
      ? source.type as PropertyType | 'ALL'
      : 'ALL';
    const createdAt = typeof source.createdAt === 'string' ? source.createdAt : new Date(0).toISOString();
    const search: SavedSearch = {
      id: source.id,
      ...(typeof source.userId === 'string' ? { userId: source.userId } : {}),
      query: source.query,
      label: source.label,
      type,
      filters: normalizeFilters(source.filters),
      createdAt,
    };
    const criteria = normalizeCriteria(source.criteria, search.query);
    if (criteria) search.criteria = criteria;
    return [search];
  });
};

export const parseSavedSearches = (
  serialized: string | null,
  onError?: (error: unknown) => void
): SavedSearch[] => {
  if (!serialized) return [];
  try {
    return normalizeSavedSearches(JSON.parse(serialized));
  } catch (error) {
    onError?.(error);
    return [];
  }
};

export const serializeSavedSearches = (searches: SavedSearch[]): string => JSON.stringify(searches);
