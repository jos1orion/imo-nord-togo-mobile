import { describe, expect, it } from '@jest/globals';
import {
  buildSmartAlertEvents,
  matchesSmartAlert,
  summarizeDailySmartAlertEvents,
  type SmartAlertDefinition,
  type SmartAlertListing,
} from '../smartAlerts';

const listing = (overrides: Partial<SmartAlertListing> = {}): SmartAlertListing => ({
  id: 'property-1', ownerId: 'agent-2', title: 'Maison à Kara', type: 'house', price: 50000000,
  status: 'available', listingStatus: 'approved', city: 'Kara', neighborhood: 'Centre', area: 120,
  bedrooms: 3, bathrooms: 2, transactionIntent: 'sale', updatedAt: '2026-11-01T00:00:00Z', ...overrides,
});

const alert = (overrides: Partial<SmartAlertDefinition> = {}): SmartAlertDefinition => ({
  id: 'alert-1', userId: 'user-1', label: 'Maison à Kara', type: 'house', active: true,
  frequency: 'immediate', filters: { city: ['Kara'], minPrice: 10000000, maxPrice: 80000000 }, ...overrides,
});

describe('Smart Alerts', () => {
  it('matches city, type and an in-range budget', () => {
    expect(matchesSmartAlert(alert(), listing())).toBe(true);
    expect(matchesSmartAlert(alert({ filters: { minPrice: 55000000 } }), listing())).toBe(false);
  });

  it('does not infer a sale or rent intent if a listing has no transaction field', () => {
    expect(matchesSmartAlert(alert({ filters: { transactionIntent: 'rent' } }), listing({ transactionIntent: null }))).toBe(false);
  });

  it('creates one notification event for a new matching listing and ignores already delivered events', () => {
    const first = buildSmartAlertEvents({ userId: 'user-1', alerts: [alert()], properties: [listing()], previous: {}, favoriteIds: [] });
    expect(first).toHaveLength(1);
    expect(first[0].kind).toBe('new_listing');
    expect(buildSmartAlertEvents({ userId: 'user-1', alerts: [alert()], properties: [listing()], previous: {}, favoriteIds: [], deliveredIds: [first[0].id] })).toEqual([]);
  });

  it('ignores disabled alerts, foreign users, own properties and out-of-budget listings', () => {
    const events = buildSmartAlertEvents({
      userId: 'user-1', alerts: [alert({ active: false }), alert({ id: 'foreign', userId: 'user-2' }), alert({ id: 'off', frequency: 'off' })],
      properties: [listing(), listing({ id: 'owned', ownerId: 'user-1' }), listing({ id: 'expensive', price: 90000000 })],
      previous: {}, favoriteIds: [],
    });
    expect(events).toEqual([]);
  });

  it('detects price decreases and availability changes for favorites only', () => {
    const previous = { 'property-1': { id: 'property-1', price: 50000000, status: 'available', listingStatus: 'approved', title: 'Maison à Kara', description: null, neighborhood: 'Centre', area: 120, bedrooms: 3, bathrooms: 2, updatedAt: '2026-10-01' } };
    const favoriteAlert = alert({ filters: { watchFavorites: true } });
    const priceEvents = buildSmartAlertEvents({ userId: 'user-1', alerts: [favoriteAlert], properties: [listing({ price: 45000000, updatedAt: '2026-11-02' })], previous, favoriteIds: ['property-1'] });
    expect(priceEvents[0]).toMatchObject({ kind: 'price_drop', previousPrice: 50000000, currentPrice: 45000000 });
    const availability = buildSmartAlertEvents({ userId: 'user-1', alerts: [favoriteAlert], properties: [listing({ status: 'occupied', updatedAt: '2026-11-03' })], previous, favoriteIds: ['property-1'] });
    expect(availability[0].kind).toBe('availability_change');
  });

  it('groups daily events into one summary', () => {
    const events = buildSmartAlertEvents({
      userId: 'user-1', alerts: [alert({ frequency: 'daily' })], properties: [listing(), listing({ id: 'property-2', title: 'Maison à Lomé', city: 'Kara' })], previous: {}, favoriteIds: [], createdAt: '2026-11-24T12:00:00Z',
    });
    expect(summarizeDailySmartAlertEvents(events)).toHaveLength(1);
    expect(summarizeDailySmartAlertEvents(events)[0].propertyTitle).toContain('Maison à Kara');
  });

  it('treats missing values as unknown when a range filter requires them', () => {
    expect(matchesSmartAlert(alert({ filters: { minBedrooms: 1 } }), listing({ bedrooms: null }))).toBe(false);
    expect(matchesSmartAlert(alert({ filters: {} }), listing({ price: null }))).toBe(true);
  });
});
