import { describe, expect, it } from '@jest/globals';
import type { Property } from '../../../types';
import {
  getContextualSuggestions,
  filterPropertiesBySearch,
  parseMultilingualQuery,
} from '../smartSearchAssistant';

const property = (overrides: Partial<Property> = {}): Property => ({
  id: 'listing-1',
  title: 'Villa familiale',
  description: 'Maison lumineuse proche des commerces',
  type: 'house',
  price: 4_500_000,
  location: 'Kara',
  neighborhood: 'Kpoda',
  city: 'Kara',
  area: 500,
  images: [],
  status: 'available',
  listingStatus: 'approved',
  amenities: [],
  bedrooms: 3,
  bathrooms: 2,
  featured: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  clientId: 'client-1',
  ...overrides,
});

describe('parseMultilingualQuery', () => {
  it('extracts French property type, bedroom count, and city', () => {
    const intent = parseMultilingualQuery('Maison de 3 chambres à Kara.');
    expect(intent).toMatchObject({
      type: 'house', location: 'Kara', locationKind: 'city', hasStructuredCriteria: true,
      filters: { minBedrooms: 3 }, residualQuery: '', requiresConfirmation: false,
    });
  });

  it('extracts a rental apartment search and budget while marking the unsupported transaction filter', () => {
    const intent = parseMultilingualQuery('Appartement à louer à Lomé avec un budget de 100 000 FCFA.');
    expect(intent).toMatchObject({
      type: 'apartment', location: 'Lomé', transactionIntent: 'rent',
      filters: { maxPrice: 100_000 }, residualQuery: '', hasStructuredCriteria: true,
    });
  });

  it('extracts land area and a maximum price', () => {
    const intent = parseMultilingualQuery('Terrain de 500 m² à moins de 5 millions FCFA.');
    expect(intent).toMatchObject({
      type: 'land', filters: { minArea: 500, maxPrice: 5_000_000 }, residualQuery: '',
    });
  });

  it('extracts bedrooms and bathrooms together', () => {
    const intent = parseMultilingualQuery('Maison avec 4 chambres et 2 salles de bain à Kara.');
    expect(intent).toMatchObject({
      type: 'house', location: 'Kara', filters: { minBedrooms: 4, minBathrooms: 2 },
    });
  });

  it('extracts French lower and upper price bounds from a range', () => {
    const intent = parseMultilingualQuery('Appartement entre 80 000 et 150 000 FCFA.');
    expect(intent.filters).toMatchObject({ minPrice: 80_000, maxPrice: 150_000 });
  });

  it('extracts English ranges and minimum prices', () => {
    const range = parseMultilingualQuery('Apartment between 80k and 150k in Lome');
    const minimum = parseMultilingualQuery('Land for over 10 million FCFA');
    expect(range).toMatchObject({ type: 'apartment', location: 'Lomé' });
    expect(range.filters).toMatchObject({ minPrice: 80_000, maxPrice: 150_000 });
    expect(minimum).toMatchObject({ type: 'land', transactionIntent: null });
    expect(minimum.filters.minPrice).toBe(10_000_000);
  });

  it('recognizes maximum surface constraints', () => {
    expect(parseMultilingualQuery('house under 250 m2').filters.maxArea).toBe(250);
  });

  it('extracts minimum and maximum surfaces from a range', () => {
    expect(parseMultilingualQuery('land between 500 and 700 m²').filters).toMatchObject({
      minArea: 500,
      maxArea: 700,
    });
  });

  it('asks for confirmation for an unknown location and an unclassified number', () => {
    const intent = parseMultilingualQuery('house in Tokoin for 500');
    expect(intent.hasStructuredCriteria).toBe(true);
    expect(intent.requiresConfirmation).toBe(true);
  });

  it('leaves unrecognized phrases to the classic search', () => {
    const intent = parseMultilingualQuery('something comfortable near the market');
    expect(intent.hasStructuredCriteria).toBe(false);
    expect(intent.residualQuery).toBe('something comfortable near the market');
  });
});

describe('search criteria application and suggestions', () => {
  it('filters actual listings using type, price, rooms, area, and location together', () => {
    const intent = parseMultilingualQuery('house with 3 bedrooms in Kara under 5 million FCFA');
    const active = {
      residualQuery: intent.residualQuery,
      city: intent.location,
      neighborhood: null,
      isInterpreted: true,
      transactionIntent: null,
    } as const;
    const listings = [
      property(),
      property({ id: 'too-expensive', price: 6_000_000 }),
      property({ id: 'wrong-city', city: 'Lomé' }),
      property({ id: 'wrong-type', type: 'apartment' }),
      property({ id: 'too-small', bedrooms: 2 }),
    ];

    expect(filterPropertiesBySearch(listings, {
      type: intent.type,
      filters: intent.filters,
      active,
      query: intent.rawQuery,
    }).map(listing => listing.id)).toEqual(['listing-1']);
  });

  it('offers suggestions from real property facets when the user has no history', () => {
    const suggestions = getContextualSuggestions('house in Kara', {
      recentViews: [], favorites: [], searchHistory: [],
    }, [property(), property({ id: 'apartment-1', type: 'apartment', city: 'Lomé' })], {
      type: 'house', city: 'Kara',
    });
    expect(suggestions.some(item => item.kind === 'type' && item.type === 'apartment')).toBe(true);
    expect(suggestions.some(item => item.kind === 'history')).toBe(false);
  });

  it('suggests a wider budget using an actionable price filter', () => {
    expect(getContextualSuggestions('apartment under 100000 FCFA', {
      recentViews: [], favorites: [], searchHistory: [],
    }, [property()], { type: 'apartment', maxPrice: 100_000 })).toContainEqual({
      id: 'budget', kind: 'budget', maxPrice: 120_000,
    });
  });
});
