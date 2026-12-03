import type { ActiveSearchCriteria, Property, PropertyType, SearchFilters } from '../../types';

export type SearchTransactionIntent = 'rent' | 'sale';
export type SearchLocationKind = 'city' | 'neighborhood' | 'unknown' | null;

export type QueryIntent = {
  rawQuery: string;
  residualQuery: string;
  type: PropertyType | 'ALL';
  location: string | null;
  locationKind: SearchLocationKind;
  transactionIntent: SearchTransactionIntent | null;
  filters: SearchFilters;
  confidence: number;
  hasStructuredCriteria: boolean;
  requiresConfirmation: boolean;
};

export type SearchSuggestion =
  | { id: string; kind: 'type'; type: PropertyType }
  | { id: string; kind: 'city'; city: string }
  | { id: string; kind: 'budget'; maxPrice: number }
  | { id: string; kind: 'history'; query: string };

type SearchPlaces = {
  cities?: string[];
  neighborhoods?: string[];
};

type Word = { value: string; start: number; end: number };
type ParsedNumber = {
  start: number;
  end: number;
  value: number;
  kind: 'price' | 'area' | 'bedrooms' | 'bathrooms' | null;
  direction: 'min' | 'max' | null;
};

const TYPE_KEYWORDS: Record<string, PropertyType> = {
  maison: 'house', maisons: 'house', house: 'house', houses: 'house', villa: 'house', villas: 'house',
  appartement: 'apartment', appartements: 'apartment', apartment: 'apartment', apartments: 'apartment',
  appart: 'apartment', flat: 'apartment', flats: 'apartment', condo: 'apartment', condos: 'apartment',
  terrain: 'land', terrains: 'land', land: 'land', plot: 'land', plots: 'land', lot: 'land', lots: 'land',
  boutique: 'shop', boutiques: 'shop', commerce: 'shop', commerces: 'shop', magasin: 'shop', magasins: 'shop',
  shop: 'shop', shops: 'shop', store: 'shop', stores: 'shop', commercial: 'shop', retail: 'shop',
};

const DEFAULT_CITIES = [
  'Kara', 'Sokodé', 'Sotouboua', 'Blitta', 'Kanté', 'Mango', 'Dapaong', 'Lomé',
  'Kpalimé', 'Aného', 'Tsévié', 'Cotonou',
];

const FILLER_WORDS = new Set([
  'a', 'au', 'aux', 'avec', 'chez', 'de', 'des', 'du', 'en', 'et', 'for', 'from', 'in', 'la', 'le',
  'les', 'of', 'or', 'pour', 'the', 'to', 'un', 'une', 'with', 'dans', 'sur', 'and', 'd', 'l',
  'property', 'bien', 'immobilier', 'immobiliere', 'immobilier', 'budget', 'prix', 'price', 'cost',
  'moins', 'more', 'less', 'under', 'over', 'above', 'below', 'between', 'entre', 'maximum', 'minimum',
  'max', 'min', 'superieur', 'inferieur', 'plus', 'at', 'least', 'up', 'to', 'euro', 'euros', 'eur',
  'dollar', 'dollars', 'usd', 'fcfa', 'xof', 'million', 'millions', 'thousand', 'thousands', 'k', 'm',
  'chambre', 'chambres', 'bedroom', 'bedrooms', 'bed', 'beds', 'room', 'rooms', 'salle', 'de', 'bain',
  'bains', 'eau', 'bathroom', 'bathrooms', 'bath', 'baths', 'surface', 'area', 'square', 'meter', 'meters',
  'metre', 'metres', 'carre', 'carres', 'sqm', 'm2', 'sale', 'sell', 'selling', 'rent', 'rental', 'rented',
  'louer', 'loue', 'location', 'vente', 'vendre', 'a', 'une', 'un', 'the', 'looking', 'find', 'cherche',
  'recherche', 'want', 'need',
]);

const normalizeText = (value: string): string => value
  .toLocaleLowerCase()
  .replace(/²/g, '2')
  .normalize('NFD')
  .replace(/\p{M}/gu, '');

const tokenize = (value: string): Word[] => [...value.matchAll(/[\p{L}\p{N}]+/gu)].map(match => ({
  value: match[0],
  start: match.index ?? 0,
  end: (match.index ?? 0) + match[0].length,
}));

const markRange = (words: Word[], marked: Set<number>, start: number, end: number) => {
  words.forEach((word, index) => {
    if (word.end > start && word.start < end) marked.add(index);
  });
};

const matchesPhrase = (words: Word[], phrase: string[], start: number) =>
  phrase.every((part, offset) => words[start + offset]?.value === part);

const findPlace = (words: Word[], candidates: string[], kind: 'city' | 'neighborhood') => {
  const normalizedCandidates = candidates
    .map(name => ({ name: name.trim(), words: tokenize(normalizeText(name)) }))
    .filter(item => item.name && item.words.length)
    .sort((a, b) => b.words.length - a.words.length || b.name.length - a.name.length);

  for (let index = 0; index < words.length; index += 1) {
    for (const candidate of normalizedCandidates) {
      if (matchesPhrase(words, candidate.words.map(word => word.value), index)) {
        return { name: candidate.name, kind, start: words[index].start, end: words[index + candidate.words.length - 1].end };
      }
    }
  }
  return null;
};

const findPropertyType = (words: Word[]) => {
  for (let index = 0; index < words.length; index += 1) {
    const type = TYPE_KEYWORDS[words[index].value];
    if (type) return { type, start: words[index].start, end: words[index].end };
  }
  return null;
};

const amountValue = (raw: string, multiplier: number) => {
  const compact = raw.replace(/\s/g, '');
  let numeric: number;
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(compact)) {
    numeric = Number(compact.replace(/[.,]/g, ''));
  } else {
    numeric = Number(compact.replace(',', '.'));
  }
  return Number.isFinite(numeric) ? Math.round(numeric * multiplier) : null;
};

const parseNumbers = (query: string, words: Word[], marked: Set<number>): ParsedNumber[] => {
  const parsed: ParsedNumber[] = [];
  const matches = [...query.matchAll(/\d+(?:[.,]\d+)?(?:\s+\d{3})*/g)];

  for (const match of matches) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const next = query.slice(end, end + 45);
    const previous = query.slice(Math.max(0, start - 55), start);
    const nextWords = tokenize(next).map(word => word.value);
    const previousWords = tokenize(previous).map(word => word.value);
    const trailing = nextWords.slice(0, 5).join(' ');
    const leading = previousWords.slice(-6).join(' ');
    const unit = /^\s*(?:millions?|m(?![a-z0-9])|k(?![a-z])|thousands?|fcfa|xof|eur|euros?|usd|dollars?|€|\$)(?=\s|$)/i.exec(next);
    const multiplier = /\b(?:million|millions|m)\b/.test(trailing)
      ? 1_000_000
      : /\b(?:thousand|thousands|k)\b/.test(trailing) ? 1_000 : 1;
    const value = amountValue(match[0], multiplier);
    if (value === null) continue;

    const bathroom = /^(?:salles?\s+(?:de\s+bain|d\s+eau)|bathrooms?|baths?)\b/.test(trailing);
    const bedrooms = /^(?:chambres?|bedrooms?|beds?|rooms?)\b/.test(trailing);
    const areaRangeAhead = /^\s*(?:(?:and|et|to|a)\s+|[-–—]\s*)\d+(?:[.,]\d+)?(?:\s+\d{3})*\s*(?:m\s*2|sqm|sq\s*m|square\s+meters?|square\s+metres?|metres?\s+carres?)/.test(next);
    const area = /^(?:m\s*2|sqm|sq\s*m|square\s+meters?|square\s+metres?|metres?\s+carres?)\b/.test(trailing)
      || areaRangeAhead
      || /\b(?:surface|area)\b/.test(leading);
    const foreignCurrency = /\b(?:eur|euros?|usd|dollars?)\b|[€$]/i.test(`${previous} ${next}`);
    const hasPriceContext = !foreignCurrency && (Boolean(unit)
      || /\b(?:budget|prix|price|cost|between|entre|under|below|less|moins|over|above|more|plus|minimum|maximum|min|max|from|at\s+least|au\s+moins|au\s+maximum|superieur|inferieur)\b/.test(leading));
    let kind: ParsedNumber['kind'] = null;
    if (bathroom) kind = 'bathrooms';
    else if (bedrooms) kind = 'bedrooms';
    else if (area) kind = 'area';
    else if (hasPriceContext) kind = 'price';

    const direction = /\b(?:moins|under|below|less|maximum|max|inferieur|au\s+maximum)\b/.test(leading)
      ? 'max'
      : /\b(?:plus|over|above|more|minimum|min|superieur|at\s+least|au\s+moins)\b/.test(leading)
        ? 'min'
        : null;

    if (kind) {
      markRange(words, marked, start, end + (unit ? unit.index! + unit[0].length : 0));
      const precedingCriteria = /\b(?:budget|prix|price|cost|moins|under|below|less|over|above|more|plus|minimum|maximum|min|max|between|entre|from|at|least|au|superieur|inferieur)\b/g;
      for (const modifier of previous.matchAll(precedingCriteria)) {
        const modifierStart = Math.max(0, start - 55) + (modifier.index ?? 0);
        if (start - modifierStart < 30) markRange(words, marked, modifierStart, start);
      }
    } else {
      markRange(words, marked, start, end);
    }

    parsed.push({ start, end, value, kind, direction });
  }

  return parsed;
};

const findUnknownLocation = (words: Word[], knownPlaces: Set<string>) => {
  for (let index = 0; index < words.length - 1; index += 1) {
    if (!['a', 'dans', 'in', 'at'].includes(words[index].value)) continue;
    const next = words[index + 1]?.value;
    if (!next || knownPlaces.has(next) || FILLER_WORDS.has(next)) continue;
    return true;
  }
  return false;
};

export const parseMultilingualQuery = (rawQuery: string, places: SearchPlaces = {}): QueryIntent => {
  const normalized = normalizeText(rawQuery.trim());
  const words = tokenize(normalized);
  const marked = new Set<number>();
  const filters: SearchFilters = {
    minPrice: null,
    maxPrice: null,
    minBedrooms: null,
    minBathrooms: null,
    minArea: null,
    maxArea: null,
  };

  const typeMatch = findPropertyType(words);
  if (typeMatch) markRange(words, marked, typeMatch.start, typeMatch.end);

  const cityCandidates = [...new Set([...(places.cities ?? []), ...DEFAULT_CITIES])];
  const cityMatch = findPlace(words, cityCandidates, 'city');
  const neighborhoodMatch = findPlace(words, places.neighborhoods ?? [], 'neighborhood');
  const locationMatch = [cityMatch, neighborhoodMatch]
    .filter((match): match is NonNullable<typeof cityMatch> => Boolean(match))
    .sort((a, b) => b.end - b.start - (a.end - a.start))[0] ?? null;
  if (locationMatch) markRange(words, marked, locationMatch.start, locationMatch.end);

  const transactions = new Set(words.map(word => word.value));
  const transactionIntent: SearchTransactionIntent | null =
    ['louer', 'loue', 'location', 'rent', 'rental', 'rented'].some(word => transactions.has(word))
      ? 'rent'
      : ['vendre', 'vente', 'sale', 'sell', 'selling'].some(word => transactions.has(word))
        ? 'sale'
        : null;
  if (transactionIntent) {
    words.forEach((word, index) => {
      if (['louer', 'loue', 'location', 'rent', 'rental', 'rented', 'vendre', 'vente', 'sale', 'sell', 'selling', 'for', 'a'].includes(word.value)) {
        marked.add(index);
      }
    });
  }

  const parsedNumbers = parseNumbers(normalized, words, marked);
  const priceNumbers = parsedNumbers.filter(item => item.kind === 'price');
  const areaNumbers = parsedNumbers.filter(item => item.kind === 'area');
  const hasRangePrefix = priceNumbers.length >= 2 && priceNumbers[0].start < priceNumbers[1].start
    && /\b(?:entre|between|from)\b/.test(normalized.slice(Math.max(0, priceNumbers[0].start - 45), priceNumbers[0].start));
  const hasRangeConnector = priceNumbers.length >= 2
    && /\b(?:and|et|to|a)\b|[-–—]/.test(normalized.slice(priceNumbers[0].end, priceNumbers[1].start));
  const hasAreaRangePrefix = areaNumbers.length >= 2
    && /\b(?:entre|between|from)\b/.test(normalized.slice(Math.max(0, areaNumbers[0].start - 45), areaNumbers[0].start));
  const hasAreaRangeConnector = areaNumbers.length >= 2
    && /\b(?:and|et|to|a)\b|[-–—]/.test(normalized.slice(areaNumbers[0].end, areaNumbers[1].start));

  for (const item of parsedNumbers) {
    if (item.kind === 'price') {
      if (hasRangePrefix && hasRangeConnector && priceNumbers.includes(item)) {
        filters.minPrice = Math.min(priceNumbers[0].value, priceNumbers[1].value);
        filters.maxPrice = Math.max(priceNumbers[0].value, priceNumbers[1].value);
      } else if (item.direction === 'min') {
        filters.minPrice = Math.max(filters.minPrice ?? 0, item.value);
      } else {
        filters.maxPrice = Math.min(filters.maxPrice ?? Number.POSITIVE_INFINITY, item.value);
      }
    } else if (item.kind === 'area') {
      if (hasAreaRangePrefix && hasAreaRangeConnector && areaNumbers.includes(item)) {
        filters.minArea = Math.min(areaNumbers[0].value, areaNumbers[1].value);
        filters.maxArea = Math.max(areaNumbers[0].value, areaNumbers[1].value);
      } else if (item.direction === 'max') filters.maxArea = Math.min(filters.maxArea ?? Number.POSITIVE_INFINITY, item.value);
      else filters.minArea = Math.max(filters.minArea ?? 0, item.value);
    } else if (item.kind === 'bedrooms') {
      filters.minBedrooms = Math.max(filters.minBedrooms ?? 0, item.value);
    } else if (item.kind === 'bathrooms') {
      filters.minBathrooms = Math.max(filters.minBathrooms ?? 0, item.value);
    }
  }

  if (!Number.isFinite(filters.maxPrice)) filters.maxPrice = null;
  if (!Number.isFinite(filters.maxArea)) filters.maxArea = null;

  words.forEach((word, index) => {
    if (FILLER_WORDS.has(word.value)) marked.add(index);
  });
  const residualQuery = words
    .filter((word, index) => !marked.has(index))
    .map(word => word.value)
    .join(' ');

  const location = locationMatch?.name ?? null;
  const locationKind = locationMatch?.kind ?? null;
  const hasPrice = filters.minPrice !== null || filters.maxPrice !== null;
  const hasNumbers = filters.minBedrooms !== null || filters.minBathrooms !== null
    || filters.minArea !== null || filters.maxArea !== null;
  const hasStructuredCriteria = Boolean(typeMatch || location || hasPrice || hasNumbers);
  const knownPlaces = new Set([...cityCandidates, ...(places.neighborhoods ?? [])].map(name => normalizeText(name)));
  const unknownLocation = findUnknownLocation(words, knownPlaces);
  const unparsedNumber = parsedNumbers.some(item => item.kind === null);
  const confidence = Math.min(
    (typeMatch ? 0.25 : 0)
      + (location ? 0.25 : 0)
      + (hasPrice ? 0.25 : 0)
      + (hasNumbers ? 0.25 : 0),
    1
  );

  return {
    rawQuery: rawQuery.trim(),
    residualQuery: hasStructuredCriteria ? residualQuery : rawQuery.trim(),
    type: typeMatch?.type ?? 'ALL',
    location,
    locationKind,
    transactionIntent,
    filters,
    confidence,
    hasStructuredCriteria,
    requiresConfirmation: hasStructuredCriteria && (unknownLocation || unparsedNumber),
  };
};

export const analyzeSearchQuery = (query: string): QueryIntent => parseMultilingualQuery(query);

export const applyIntentToFilters = (intent: QueryIntent): SearchFilters => ({ ...intent.filters });

export type SearchMatchCriteria = {
  type: PropertyType | 'ALL';
  filters: SearchFilters;
  active: ActiveSearchCriteria | null;
  query: string;
};

const createMatcher = (criteria: SearchMatchCriteria) => {
  const { type, filters, active } = criteria;
  const city = active?.city ? normalizeText(active.city) : null;
  const neighborhood = active?.neighborhood ? normalizeText(active.neighborhood) : null;
  const query = normalizeText(active?.residualQuery ?? criteria.query);

  return (property: Property) => {
    if (type !== 'ALL' && property.type !== type) return false;
    if (typeof filters.minPrice === 'number' && property.price < filters.minPrice) return false;
    if (typeof filters.maxPrice === 'number' && property.price > filters.maxPrice) return false;
    if (typeof filters.minBedrooms === 'number' && (property.bedrooms ?? 0) < filters.minBedrooms) return false;
    if (typeof filters.minBathrooms === 'number' && (property.bathrooms ?? 0) < filters.minBathrooms) return false;
    if (typeof filters.minArea === 'number' && (property.area ?? 0) < filters.minArea) return false;
    if (typeof filters.maxArea === 'number' && (property.area ?? 0) > filters.maxArea) return false;
    if (city && normalizeText(property.city || property.location) !== city) return false;
    if (neighborhood && normalizeText(property.neighborhood ?? '') !== neighborhood) return false;

    if (!query) return true;
    return [property.title, property.location, property.neighborhood ?? '', property.city, property.description]
      .some(value => normalizeText(value).includes(query));
  };
};

export const matchesSearchCriteria = (property: Property, criteria: SearchMatchCriteria): boolean =>
  createMatcher(criteria)(property);

export const filterPropertiesBySearch = (properties: Property[], criteria: SearchMatchCriteria): Property[] => {
  const matches = createMatcher(criteria);
  return properties.filter(matches);
};

export const getVoiceSearchHelpText = (language: 'fr' | 'en'): string => language === 'fr'
  ? 'Dites : « maison de 3 chambres à Kara »'
  : 'Say: “3-bedroom house in Kara”';

export const getContextualSuggestions = (
  query: string,
  userPreferences: { recentViews: string[]; favorites: string[]; searchHistory: string[] },
  properties: Property[],
  current: { type?: PropertyType | 'ALL'; city?: string | null; maxPrice?: number | null } = {}
): SearchSuggestion[] => {
  const suggestions: SearchSuggestion[] = [];
  const normalizedQuery = normalizeText(query.trim());
  const lastSearch = userPreferences.searchHistory.find(item => normalizeText(item) !== normalizedQuery);
  if (lastSearch) suggestions.push({ id: 'history', kind: 'history', query: lastSearch });

  if (current.maxPrice && current.maxPrice > 0) {
    suggestions.push({
      id: 'budget',
      kind: 'budget',
      maxPrice: Math.ceil((current.maxPrice * 1.2) / 10_000) * 10_000,
    });
  }

  const typeCounts = properties.reduce<Partial<Record<PropertyType, number>>>((counts, property) => {
    const weight = userPreferences.favorites.includes(property.id)
      ? 3
      : userPreferences.recentViews.includes(property.id) ? 2 : 1;
    counts[property.type] = (counts[property.type] ?? 0) + weight;
    return counts;
  }, {});
  const popularType = Object.entries(typeCounts)
    .filter(([type]) => type !== current.type)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as PropertyType | undefined;
  if (popularType) suggestions.push({ id: 'type', kind: 'type', type: popularType });

  if (!current.city) {
    const cityCounts = new Map<string, number>();
    properties.forEach(property => {
      const city = property.city?.trim();
      if (city) cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
    });
    const popularCity = [...cityCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (popularCity) suggestions.push({ id: 'city', kind: 'city', city: popularCity });
  }

  return suggestions.slice(0, 3);
};
