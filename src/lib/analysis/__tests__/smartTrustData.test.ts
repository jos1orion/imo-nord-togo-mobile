import { describe, expect, it, jest } from '@jest/globals';
import {
  canLoadAdminSmartTrust,
  canLoadAgentSmartTrust,
  loadAdminSmartTrustData,
  loadAgentSmartTrustData,
  mapSmartTrustProperty,
  type AdminSmartTrustRepository,
  type AgentSmartTrustRepository,
  type SmartTrustPropertyRow,
} from '../smartTrustData';

const row = (id: string, owner_id: string | null = 'agent-1'): SmartTrustPropertyRow => ({
  id, owner_id, title: 'Maison', description: 'Description', type: 'house', price: 1,
  location: 'Kara', status: 'available', listing_status: 'approved', created_at: null,
});

describe('Smart Trust data access', () => {
  it('allows only agent or administrator data access and administrator-only global access', () => {
    expect(canLoadAgentSmartTrust({ role: 'USER' })).toBe(false);
    expect(canLoadAgentSmartTrust({ role: 'AGENT' })).toBe(true);
    expect(canLoadAdminSmartTrust({ role: 'AGENT' })).toBe(false);
    expect(canLoadAdminSmartTrust({ role: 'ADMIN' })).toBe(true);
  });

  it('filters any foreign rows returned by an agent repository', async () => {
    const repository: AgentSmartTrustRepository = { listOwnedProperties: async () => [row('mine'), row('foreign', 'agent-2')] };
    await expect(loadAgentSmartTrustData(repository, { id: 'agent-1', role: 'AGENT' })).resolves.toMatchObject({ properties: [{ id: 'mine' }] });
  });

  it('does not call admin repositories for a non-administrator', async () => {
    const fail = jest.fn(async () => []);
    const repository: AdminSmartTrustRepository = { listAdminProperties: fail, listAdminReports: fail, listSmartTrustReviews: fail };
    await expect(loadAdminSmartTrustData(repository, { role: 'USER' })).rejects.toThrow('Administrator access');
    expect(fail).not.toHaveBeenCalled();
  });

  it('paginates admin data and maps null prices and missing relation data as unknown', async () => {
    const propertyPages: string[][] = [];
    const repository: AdminSmartTrustRepository = {
      listAdminProperties: async (from, to) => {
        propertyPages.push([String(from), String(to)]);
        return from === 0 ? [row('p1'), { ...row('p2'), price: null }] : [];
      },
      listAdminReports: async () => [],
      listSmartTrustReviews: async () => [],
    };
    const result = await loadAdminSmartTrustData(repository, { role: 'ADMIN' }, 2);
    expect(propertyPages).toEqual([['0', '1'], ['2', '3'], ['4', '5'], ['6', '7']]);
    expect(result.properties[1].price).toBeNull();
    expect(mapSmartTrustProperty({ ...row('missing'), type: null, price: null }).type).toBeNull();
  });
});
