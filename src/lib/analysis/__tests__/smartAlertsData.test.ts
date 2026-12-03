import { describe, expect, it } from '@jest/globals';
import { evaluateSmartAlerts, getSmartAlertsStorageKey, processSmartAlertsForAccount, type SmartAlertsLocalStorage } from '../smartAlertsData';
import type { SmartAlertDefinition, SmartAlertListing } from '../smartAlerts';

const listing = (overrides: Partial<SmartAlertListing> = {}): SmartAlertListing => ({
  id: 'p1', ownerId: 'other-agent', title: 'Maison à Kara', type: 'house', price: 50000000,
  status: 'available', listingStatus: 'approved', city: 'Kara', updatedAt: '2026-11-01', ...overrides,
});
const alert: SmartAlertDefinition = { id: 'a1', userId: 'u1', label: 'Kara', type: 'ALL', active: true, frequency: 'immediate', filters: {} };

describe('Smart Alerts local state', () => {
  it('namespaces local cache by account and bootstraps without notifying old listings', () => {
    expect(getSmartAlertsStorageKey('u1')).not.toBe(getSmartAlertsStorageKey('u2'));
    const first = evaluateSmartAlerts({ userId: 'u1', alerts: [alert], properties: [listing()], favoriteIds: [], state: null });
    expect(first.bootstrapped).toBe(true);
    expect(first.deliveries).toEqual([]);
  });

  it('deduplicates persisted event ids and queues a single daily summary', () => {
    const bootstrap = evaluateSmartAlerts({ userId: 'u1', alerts: [alert], properties: [listing()], favoriteIds: [], state: null });
    const daily = { ...alert, frequency: 'daily' as const };
    const first = evaluateSmartAlerts({ userId: 'u1', alerts: [daily], properties: [listing({ id: 'p2' })], favoriteIds: [], state: bootstrap.state, now: new Date('2026-11-24T12:00:00Z') });
    expect(first.deliveries).toHaveLength(1);
    expect(first.deliveries[0].id).toContain(':daily:2026-11-24');
    const again = evaluateSmartAlerts({ userId: 'u1', alerts: [daily], properties: [listing({ id: 'p2' })], favoriteIds: [], state: first.state, now: new Date('2026-11-24T15:00:00Z') });
    expect(again.deliveries).toEqual([]);
  });

  it('persists before notification dispatch and stores history under the signed-in user key', async () => {
    const values = new Map<string, string>();
    const storage: SmartAlertsLocalStorage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { values.set(key, value); } };
    await processSmartAlertsForAccount({ storage, userId: 'u1', alerts: [alert], properties: [listing()], favoriteIds: [], notify: async () => undefined });
    const notifications: string[] = [];
    const result = await processSmartAlertsForAccount({ storage, userId: 'u1', alerts: [alert], properties: [listing({ id: 'p2' })], favoriteIds: [], notify: async event => { notifications.push(event.id); } });
    expect(result.deliveries).toHaveLength(1);
    expect(notifications).toHaveLength(1);
    expect(values.has(getSmartAlertsStorageKey('u1'))).toBe(true);
  });
});
