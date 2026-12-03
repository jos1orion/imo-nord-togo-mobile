import { describe, expect, it } from '@jest/globals';
import {
  calculateAdminStats,
  calculateAgentPerformance,
  calculateAgentPropertyStats,
  calculateMarketInsights,
  getAgentPortfolioTips,
  getPropertyImprovementTips,
  getPropertyInsights,
  isAnalyticsCacheFresh,
  type PropertyMetricInput,
} from '../smartAnalytics';

const makeProperty = (overrides: Partial<PropertyMetricInput> = {}): PropertyMetricInput => ({
  id: 'p1', ownerId: 'agent-1', title: 'Maison Kara', description: 'Maison décrite', type: 'house', price: 100,
  city: 'Kara', status: 'available', listingStatus: 'approved', amenities: ['eau'], features: [], images: ['photo.jpg'],
  createdAt: '2026-10-01T00:00:00.000Z', ...overrides,
});

describe('smartAnalytics', () => {
  it('calculates complete agent metrics and excludes other owners', () => {
    const stats = calculateAgentPropertyStats([
      makeProperty({ views: 20, contacts: 2, likes: 3, shares: 1 }),
      makeProperty({ id: 'p2', views: 5, contacts: 1, likes: 0, shares: 2 }),
      makeProperty({ id: 'foreign', ownerId: 'other', views: 999 }),
    ], 'agent-1');
    expect(stats).toEqual({ totalViews: 25, totalContacts: 3, totalLikes: 3, totalShares: 3, propertiesCount: 2, propertiesWithStats: 2 });
  });

  it('keeps unknown counters distinct from zero for partial and empty data', () => {
    expect(calculateAgentPropertyStats([makeProperty({ contacts: 0 })], 'agent-1')).toMatchObject({
      totalViews: null, totalContacts: 0, totalLikes: null, totalShares: null, propertiesCount: 1,
    });
    expect(calculateAgentPropertyStats([], 'agent-1')).toMatchObject({ propertiesCount: 0, totalViews: null });
    expect(getPropertyInsights(makeProperty())).toMatchObject({ popularityScore: null, engagementRate: null });
  });

  it('ranks only measured performance and never invents a per-listing trend', () => {
    const result = calculateAgentPerformance([
      makeProperty({ contacts: 2 }),
      makeProperty({ id: 'p2' }),
    ], 'agent-1');
    expect(result.bestPerforming?.propertyId).toBe('p1');
    expect(result.bestPerforming?.trend).toBe('unavailable');
    expect(result.worstPerforming).toBeNull();
    expect(result.avgViewsPerProperty).toBeNull();
  });

  it('does not infer market trends from missing or incomplete createdAt values', () => {
    const missing = calculateMarketInsights([makeProperty({ createdAt: null })]);
    expect(missing.publicationTrend).toBe('unavailable');
    expect(missing.trendsAvailable).toBe(false);
    const incomplete = calculateMarketInsights([
      makeProperty({ createdAt: '2026-10-01T00:00:00.000Z' }), makeProperty({ id: 'p2', createdAt: null }),
    ]);
    expect(incomplete.publicationTrend).toBe('unavailable');
  });

  it('counts admin summaries from the supplied authorized rows', () => {
    const stats = calculateAdminStats(
      [makeProperty(), makeProperty({ id: 'p2', city: 'Lomé', type: 'land', listingStatus: 'pending' })],
      [{ role: 'USER' }, { role: 'AGENT' }, { role: 'ADMIN' }],
      [{ status: 'OPEN' }, { status: null }],
    );
    expect(stats).toMatchObject({ totalUsers: 3, totalAgents: 1, totalProperties: 1, reportsCount: 2 });
    expect(stats.propertiesByCity).toEqual([{ city: 'Kara', count: 1 }]);
    expect(stats.reportsByStatus).toEqual(expect.arrayContaining([{ status: 'OPEN', count: 1 }, { status: 'UNKNOWN', count: 1 }]));
  });

  it('builds period trends only from real valid timestamps', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    const stats = calculateAdminStats([
      makeProperty({ createdAt: '2026-11-01T00:00:00Z' }),
      makeProperty({ id: 'p2', createdAt: '2026-10-02T00:00:00Z' }),
    ], [], []);
    expect(stats.publicationsByPeriod).toEqual([
      { period: '2026-11', count: 1 }, { period: '2026-10', count: 1 },
    ]);
    expect(calculateMarketInsights([
      makeProperty({ createdAt: '2026-11-01T00:00:00Z' }),
      makeProperty({ id: 'p2', createdAt: '2026-10-02T00:00:00Z' }),
    ], now).publicationTrend).toBe('stable');
  });

  it('suggests only fixes supported by actual listing fields', () => {
    expect(getPropertyImprovementTips(makeProperty({ title: '', description: '', images: [] })))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ tip: 'Ajoutez un titre descriptif.' }),
        expect.objectContaining({ tip: 'Rédigez une description précise du bien.' }),
        expect.objectContaining({ tip: 'Ajoutez des photos réelles du bien.' }),
      ]));
    expect(getAgentPortfolioTips(
      calculateAgentPropertyStats([makeProperty()], 'agent-1'),
      calculateAgentPerformance([makeProperty()], 'agent-1'),
    ).some(tip => tip.tip.includes('données de vues'))).toBe(true);
  });

  it('keeps analytics cached for at most 24 hours and rejects future timestamps', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    expect(isAnalyticsCacheFresh(now - 24 * 60 * 60 * 1000 + 1, now)).toBe(true);
    expect(isAnalyticsCacheFresh(now - 24 * 60 * 60 * 1000, now)).toBe(false);
    expect(isAnalyticsCacheFresh(now + 1000, now)).toBe(false);
  });
});
