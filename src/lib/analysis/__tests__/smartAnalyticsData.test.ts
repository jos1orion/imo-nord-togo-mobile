import { describe, expect, it, jest } from '@jest/globals';
import { canLoadAdminAnalytics, canLoadAgentAnalytics, loadAdminAnalyticsData, loadAgentAnalyticsData, type AnalyticsPropertyRow } from '../smartAnalyticsData';

const row = (id: string, owner_id = 'agent-1'): AnalyticsPropertyRow => ({
  id, owner_id, title: `Annonce ${id}`, type: 'house', price: '100', location: 'Kara',
  status: 'available', listing_status: 'approved', created_at: '2026-11-01T00:00:00Z',
});

describe('smartAnalyticsData Supabase response handling', () => {
  it('enforces separate agent and administrator access rules', () => {
    expect(canLoadAgentAnalytics({ role: 'AGENT' })).toBe(true);
    expect(canLoadAgentAnalytics({ role: 'USER' })).toBe(false);
    expect(canLoadAgentAnalytics(null)).toBe(false);
    expect(canLoadAdminAnalytics({ role: 'ADMIN' })).toBe(true);
    expect(canLoadAdminAnalytics({ role: 'AGENT' })).toBe(false);
    expect(canLoadAdminAnalytics({ role: 'USER', isAdmin: true })).toBe(true);
    expect(canLoadAdminAnalytics(undefined)).toBe(false);
  });

  it('loads only the requested agent listings, paginates, and derives contacts from message rows', async () => {
    const listOwnedProperties = jest.fn(async (_ownerId: string, from: number) =>
      from === 0 ? [row('a'), row('b')] : from === 2 ? [row('c')] : []
    );
    const listReceivedMessagePropertyIds = jest.fn(async (_userId: string, ids: string[], from: number) =>
      from > 0 ? [] : ids.includes('a') ? ['a', 'a'] : ids.includes('b') ? [] : ['c']
    );
    const result = await loadAgentAnalyticsData({ listOwnedProperties, listReceivedMessagePropertyIds }, 'agent-1', 2, 2);
    expect(listOwnedProperties.mock.calls.map(([owner]) => owner)).toEqual(['agent-1', 'agent-1', 'agent-1', 'agent-1']);
    expect(result.properties.map(property => [property.id, property.ownerId, property.contacts])).toEqual([
      ['a', 'agent-1', 2], ['b', 'agent-1', 0], ['c', 'agent-1', 1],
    ]);
    expect(result.properties[0].views).toBeUndefined();
  });

  it('maps only aggregate fields from paginated admin query responses', async () => {
    const listAdminProperties = jest.fn(async (from: number) => from === 0 ? [row('p1')] : []);
    const listAdminProfileRoles = jest.fn(async (from: number) => from === 0 ? [{ role: 'USER' }] : from === 1 ? [{ role: 'AGENT' }] : []);
    const listAdminReportSummaries = jest.fn(async (from: number) => from === 0 ? [{ status: 'OPEN', created_at: '2026-11-01' }] : []);
    const result = await loadAdminAnalyticsData({ listAdminProperties, listAdminProfileRoles, listAdminReportSummaries }, 1);
    expect(result.properties).toEqual([expect.objectContaining({ id: 'p1', city: 'Kara', price: 100 })]);
    expect(result.users).toEqual([{ role: 'USER' }, { role: 'AGENT' }]);
    expect(result.reports).toEqual([{ status: 'OPEN', createdAt: '2026-11-01' }]);
    expect(result.properties[0]).not.toHaveProperty('title');
    expect(listAdminProperties).toHaveBeenCalledTimes(4);
  });

  it('propagates Supabase repository failures instead of showing partial statistics', async () => {
    await expect(loadAgentAnalyticsData({
      listOwnedProperties: async () => { throw new Error('Supabase unavailable'); },
      listReceivedMessagePropertyIds: async () => [],
    }, 'agent-1')).rejects.toThrow('Supabase unavailable');
  });
});
