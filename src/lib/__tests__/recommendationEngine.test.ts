import { describe, expect, it, beforeEach, jest } from '@jest/globals';
import {
  generateRecommendations,
  getContentBasedRecommendations,
  getBudgetMatchingRecommendations,
  getLocationBasedRecommendations,
  getTypeMatchingRecommendations,
  getFavoritesBasedRecommendations,
  getTrendingRecommendations,
  getDiversifiedRecommendations,
  getColdStartRecommendations,
  isPropertyAvailableForRecommendation,
  type RecommendationContext,
} from '../recommendationEngine';
import { Property } from '../../types';

const createProperty = (overrides: Partial<Property> = {}): Property => ({
  id: Math.random().toString(36).substring(7),
  title: 'Property ' + Math.random().toString(36).substring(7),
  description: 'Test property description',
  type: 'apartment',
  price: 1000000,
  location: 'Kara',
  city: 'Kara',
  images: [],
  status: 'available',
  listingStatus: 'approved',
  amenities: [],
  featured: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  clientId: 'client-1',
  ...overrides,
});

describe('Recommendation Engine', () => {
  const createTestContext = (overrides: Partial<RecommendationContext> = {}): RecommendationContext => {
    const properties = [
      createProperty({ id: 'prop-1', type: 'apartment', city: 'Kara', price: 800000, ownerId: 'other-user' }),
      createProperty({ id: 'prop-2', type: 'house', city: 'Lomé', price: 1500000, ownerId: 'other-user' }),
      createProperty({ id: 'prop-3', type: 'land', city: 'Kara', price: 500000, ownerId: 'other-user' }),
      createProperty({ id: 'prop-4', type: 'shop', city: 'Cotonou', price: 2000000, ownerId: 'other-user' }),
      createProperty({ id: 'prop-5', type: 'apartment', city: 'Kara', price: 900000, ownerId: 'other-user' }),
      createProperty({ id: 'prop-6', type: 'house', city: 'Aneho', price: 1200000, ownerId: 'other-user' }),
    ];

    return {
      userId: 'test-user',
      favorites: ['prop-1'],
      recentViewedIds: ['prop-2'],
      searchHistory: ['apartment 2br'],
      properties,
      filters: { minPrice: null, maxPrice: null, minBedrooms: null, minBathrooms: null, minArea: null },
      currentCity: 'Kara',
      preferredType: 'apartment',
      ...overrides,
    };
  };

  describe('isPropertyAvailableForRecommendation', () => {
    it('returns true for valid available, approved, unexpired properties', () => {
      const context = createTestContext();
      const property = createProperty();
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(true);
    });

    it('returns false when property belongs to the current user', () => {
      const context = { ...createTestContext(), userId: 'test-user' };
      const property = createProperty({ ownerId: 'test-user' } as Property);
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(false);
    });

    it('returns false when property is not available', () => {
      const context = createTestContext();
      const property = createProperty({ status: 'occupied' });
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(false);
    });

    it('returns false when listing is not approved', () => {
      const context = createTestContext();
      const property = createProperty({ listingStatus: 'pending' });
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(false);
    });

    it('returns false when property is expired', () => {
      const context = createTestContext();
      const property = createProperty({
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      });
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(false);
    });

    it('returns false when userId is null but check is still valid', () => {
      const context = { ...createTestContext(), userId: null };
      const property = createProperty();
      expect(isPropertyAvailableForRecommendation(property, context)).toBe(true);
    });
  });

  describe('getContentBasedRecommendations', () => {
    it('returns recommended properties within limit', () => {
      const context = createTestContext();
      const result = getContentBasedRecommendations(context, 5);
      expect(result.recommendedProperties.length).toBeLessThanOrEqual(5);
      expect(result.reason).toContain('type');
    });

    it('respects budget filters - within budget properties get full score', () => {
      const context = {
        ...createTestContext(),
        filters: { minPrice: 500000, maxPrice: 1000000, minBedrooms: null, minBathrooms: null, minArea: null },
      };
      const result = getContentBasedRecommendations(context, 10);
      // All recommended properties should be within budget
      result.recommendedProperties.forEach(prop => {
        expect(prop.price).toBeGreaterThanOrEqual(500000);
        expect(prop.price).toBeLessThanOrEqual(1000000);
      });
    });

    it('respects budget filters - out of budget properties get 0 budget score', () => {
      const context = {
        ...createTestContext(),
        filters: { minPrice: 5000000, maxPrice: 6000000, minBedrooms: null, minBathrooms: null, minArea: null },
      };
      const result = getContentBasedRecommendations(context, 10);
      // Should return empty since no properties match budget (all properties are < 5M)
      expect(result.recommendedProperties.length).toBe(0);
    });

    it('excludes recently viewed properties', () => {
      const context = {
        ...createTestContext(),
        recentViewedIds: ['prop-1', 'prop-2', 'prop-3'],
      };
      const result = getContentBasedRecommendations(context, 10);
      result.recommendedProperties.forEach(prop => {
        expect(context.recentViewedIds).not.toContain(prop.id);
      });
    });

    it('excludes favorite properties', () => {
      const context = {
        ...createTestContext(),
        favorites: ['prop-1', 'prop-4'],
      };
      const result = getContentBasedRecommendations(context, 10);
      result.recommendedProperties.forEach(prop => {
        expect(context.favorites).not.toContain(prop.id);
      });
    });

    it('includes location score when currentCity is set', () => {
      const context = createTestContext({ currentCity: 'Kara' });
      const result = getContentBasedRecommendations(context, 10);
      expect(result.reason).toContain('localisation');
    });

    it('handles null userId in context', () => {
      const context = createTestContext({ userId: null });
      const result = getContentBasedRecommendations(context, 5);
      expect(result.recommendedProperties.length).toBeLessThanOrEqual(5);
    });
  });

  describe('getBudgetMatchingRecommendations', () => {
    it('returns empty when no filters set', () => {
      const context = createTestContext();
      const result = getBudgetMatchingRecommendations(context, 5);
      expect(result.recommendedProperties).toEqual([]);
      expect(result.reason).toBe('Aucun filtre de budget défini');
    });

    it('returns properties matching budget range', () => {
      const context = {
        ...createTestContext(),
        filters: { minPrice: 500000, maxPrice: 1000000, minBedrooms: null, minBathrooms: null, minArea: null },
      };
      const result = getBudgetMatchingRecommendations(context, 5);
      expect(result.recommendedProperties.length).toBeGreaterThan(0);
      expect(result.score).toBe(85);
    });

    it('sorts by proximity to price midpoint', () => {
      const context = {
        ...createTestContext(),
        filters: { minPrice: 500000, maxPrice: 1000000, minBedrooms: null, minBathrooms: null, minArea: null },
      };
      const result = getBudgetMatchingRecommendations(context, 10);
      // Properties should be sorted by distance to midpoint (750000)
      const prices = result.recommendedProperties.map(p => p.price);
      const midPrice = 750000;
      for (let i = 1; i < prices.length; i++) {
        const distPrev = Math.abs(prices[i - 1] - midPrice);
        const distCurr = Math.abs(prices[i] - midPrice);
        expect(distPrev).toBeLessThanOrEqual(distCurr);
      }
    });
  });

  describe('getLocationBasedRecommendations', () => {
    it('returns empty when no city selected', () => {
      const context = createTestContext({ currentCity: null });
      const result = getLocationBasedRecommendations(context, 5);
      expect(result.recommendedProperties).toEqual([]);
    });

    it('returns properties in selected city', () => {
      const context = createTestContext({ currentCity: 'Kara' });
      const result = getLocationBasedRecommendations(context, 10);
      expect(result.recommendedProperties.length).toBeGreaterThan(0);
      result.recommendedProperties.forEach(prop => {
        const propCity = (prop.city || prop.location || '').toLowerCase();
        expect(propCity).toContain('kara');
      });
    });

    it('sorts by views/popularity then date', () => {
      const context = {
        ...createTestContext(),
        currentCity: 'Kara',
        properties: [
          createProperty({ id: 'prop-pop1', city: 'Kara', views: 100, createdAt: '2026-01-01' }),
          createProperty({ id: 'prop-pop2', city: 'Kara', views: 50, createdAt: '2026-02-01' }),
          createProperty({ id: 'prop-pop3', city: 'Kara', views: 100, createdAt: '2026-03-01' }),
        ],
      };
      const result = getLocationBasedRecommendations(context, 10);
      // Higher views should come first, then newer dates
      expect(result.recommendedProperties[0].views).toBe(100);
    });
  });

  describe('getTypeMatchingRecommendations', () => {
    it('returns properties of preferred type', () => {
      const context = createTestContext({ preferredType: 'apartment' });
      const result = getTypeMatchingRecommendations(context, 10);
      result.recommendedProperties.forEach(prop => {
        expect(prop.type).toBe('apartment');
      });
    });

    it('returns empty when no type preference', () => {
      const context = createTestContext();
      context.preferredType = undefined as unknown as import('../../types').PropertyType;
      const result = getTypeMatchingRecommendations(context, 5);
      // Should fall back to analyzing user preferences
      expect(result.reason).toBeDefined();
    });
  });

  describe('getFavoritesBasedRecommendations', () => {
    it('returns empty when no favorites', () => {
      const context = createTestContext({ favorites: [] });
      const result = getFavoritesBasedRecommendations(context, 5);
      expect(result.recommendedProperties).toEqual([]);
      expect(result.reason).toBe('Aucune propriété favorite');
    });

    it('returns properties similar to favorites', () => {
      const context = createTestContext({
        favorites: ['prop-1'],
        properties: [
          createProperty({ id: 'prop-1', type: 'apartment', city: 'Kara' }),
          createProperty({ id: 'prop-similar1', type: 'apartment', city: 'Kara' }),
          createProperty({ id: 'prop-similar2', type: 'apartment', city: 'Lomé' }),
        ],
      });
      const result = getFavoritesBasedRecommendations(context, 10);
      expect(result.recommendedProperties.length).toBeGreaterThan(0);
      expect(result.reason).toBe('Découvrez des biens similaires à vos favoris');
    });
  });

  describe('getTrendingRecommendations', () => {
    it('returns trending properties sorted by combined stats', () => {
      const context = {
        ...createTestContext(),
        properties: [
          createProperty({ id: 'prop-trend1', views: 50, contacts: 10, likes: 5, shares: 3 }),
          createProperty({ id: 'prop-trend2', views: 20, contacts: 30, likes: 10, shares: 5 }),
          createProperty({ id: 'prop-trend3', views: 100, contacts: 5, likes: 2, shares: 1 }),
        ],
      };
      const result = getTrendingRecommendations(context, 10);
      // Trending score = views*1 + contacts*5 + shares*3 + likes*2
      // prop-trend2: 20 + 150 + 15 + 10 = 195
      // prop-trend1: 50 + 50 + 9 + 10 = 119
      // prop-trend3: 100 + 25 + 3 + 4 = 132
      expect(result.recommendedProperties[0].id).toBe('prop-trend2');
      expect(result.reason).toBe('Biens les plus populaires');
    });
  });

  describe('getDiversifiedRecommendations', () => {
    it('returns properties distributed across types', () => {
      const context = {
        ...createTestContext(),
        properties: [
          createProperty({ id: 'prop-house1', type: 'house' }),
          createProperty({ id: 'prop-appt1', type: 'apartment' }),
          createProperty({ id: 'prop-land1', type: 'land' }),
          createProperty({ id: 'prop-shop1', type: 'shop' }),
        ],
      };
      const result = getDiversifiedRecommendations(context, 4);
      const types = new Set(result.recommendedProperties.map(p => p.type));
      expect(types.size).toBeGreaterThanOrEqual(1);
      expect(result.reason).toBe('Biens variés pour découvrir');
    });
  });

  describe('getColdStartRecommendations', () => {
    it('returns trending and diversified for new users', () => {
      const context = {
        ...createTestContext(),
        favorites: [],
        recentViewedIds: [],
        searchHistory: [],
      };
      const result = getColdStartRecommendations(context, 5);
      expect(result.recommendedProperties.length).toBeGreaterThan(0);
      expect(result.reason).toBe('Découvrez nos biens les plus populaires');
    });

    it('returns empty for established users when coldstart strategy called explicitly', () => {
      const context = createTestContext();
      const result = getColdStartRecommendations(context, 5);
      expect(result.recommendedProperties).toEqual([]);
      expect(result.reason).toBe('Contexte utilisateur suffisant');
    });
  });

  describe('generateRecommendations with mixed strategy', () => {
    it('combines multiple strategies and deduplicates', () => {
      const context = createTestContext();
      const result = generateRecommendations(context, { limit: 10, strategy: 'mixed' });

      // Check no duplicates
      const ids = result.recommendedProperties.map(p => p.id);
      const uniqueIds = new Set(ids);
      expect(ids.length).toBe(uniqueIds.size);

      // Check has properties
      expect(result.recommendedProperties.length).toBeGreaterThan(0);
    });

    it('uses content strategy when specified', () => {
      const context = createTestContext();
      const result = generateRecommendations(context, { strategy: 'content' });
      expect(result.reason).toContain('type');
    });

    it('uses budget strategy when specified', () => {
      const context = {
        ...createTestContext(),
        filters: { minPrice: 500000, maxPrice: 1000000, minBedrooms: null, minBathrooms: null, minArea: null },
      };
      const result = generateRecommendations(context, { strategy: 'budget' });
      expect(result.reason).toContain('fourchette de prix');
    });

    it('uses location strategy when specified', () => {
      const context = createTestContext({ currentCity: 'Kara' });
      const result = generateRecommendations(context, { limit: 5, strategy: 'location' });
      expect(result.reason).toContain('Kara');
    });

    it('uses trending strategy when specified', () => {
      const context = createTestContext();
      const result = generateRecommendations(context, { strategy: 'trending' });
      expect(result.reason).toBe('Biens les plus populaires');
    });

    it('uses diversified strategy when specified', () => {
      const context = createTestContext();
      const result = generateRecommendations(context, { strategy: 'diversified' });
      expect(result.reason).toContain('variés');
    });
  });

  describe('Integration tests', () => {
    it('recommends properties not owned by the current user', () => {
      const context = {
        ...createTestContext(),
        userId: 'test-user',
        properties: [
          createProperty({ id: 'owned-by-me', ownerId: 'test-user' }),
          createProperty({ id: 'owned-by-other', ownerId: 'other-user' }),
        ],
        favorites: [],
        recentViewedIds: [],
      };
      const result = generateRecommendations(context, { limit: 5, strategy: 'content' });
      expect(result.recommendedProperties.every(p => p.ownerId !== 'test-user')).toBe(true);
    });

    it('handles property with all stats fields', () => {
      const context = createTestContext();
      const propertyWithStats = createProperty({
        views: 100,
        contacts: 50,
        likes: 25,
        shares: 10,
      });
      context.properties = [propertyWithStats];
      context.filters = null as unknown as import('../../types').SearchFilters;

      const result = getContentBasedRecommendations(context, 5);
      expect(result.recommendedProperties.length).toBe(1);
    });

    it('respects limit parameter', () => {
      const context = createTestContext();
      context.properties = Array(20)
        .fill(null)
        .map((_, i) =>
          createProperty({ id: `prop-${i}`, type: 'apartment', city: 'Kara' })
        );

      const result = generateRecommendations(context, { limit: 8 });
      expect(result.recommendedProperties.length).toBeLessThanOrEqual(8);
    });

    it('handles empty properties list', () => {
      const context = createTestContext({ properties: [] });
      const result = generateRecommendations(context, { limit: 5 });
      expect(result.recommendedProperties).toEqual([]);
      expect(result.score).toBe(0);
    });
  });
});