import type { AdminAnalyticsData, AgentAnalyticsData } from '../../context/AppContext.types';
import { fetchAllPages, mapWithConcurrency } from './pagination';

export type AnalyticsPropertyRow = {
  id: string;
  owner_id?: string | null;
  title?: string | null;
  type?: string;
  price?: number | string;
  location?: string | null;
  status?: string;
  listing_status?: string;
  created_at?: string | null;
};

export type AgentAnalyticsRepository = {
  listOwnedProperties: (ownerId: string, from: number, to: number) => Promise<AnalyticsPropertyRow[]>;
  listReceivedMessagePropertyIds: (userId: string, propertyIds: string[], from: number, to: number) => Promise<string[]>;
};

export type AdminAnalyticsRepository = {
  listAdminProperties: (from: number, to: number) => Promise<AnalyticsPropertyRow[]>;
  listAdminProfileRoles: (from: number, to: number) => Promise<{ role: string }[]>;
  listAdminReportSummaries: (from: number, to: number) => Promise<{ status: string | null; created_at: string | null }[]>;
};

export const canLoadAgentAnalytics = (user: { role?: string } | null | undefined): boolean =>
  user?.role === 'AGENT' || user?.role === 'ADMIN';

export const canLoadAdminAnalytics = (user: { role?: string; isAdmin?: boolean } | null | undefined): boolean =>
  user?.isAdmin === true || user?.role === 'ADMIN';

const mapProperty = (row: AnalyticsPropertyRow, withOwner = false) => ({
  id: row.id,
  ...(withOwner ? { ownerId: row.owner_id ?? null } : {}),
  ...(withOwner && row.title ? { title: row.title } : {}),
  ...(row.type ? { type: row.type as 'house' | 'apartment' | 'land' | 'shop' } : {}),
  ...(row.price !== undefined ? { price: Number(row.price) } : {}),
  ...(row.location ? { city: row.location } : {}),
  ...(row.status ? { status: row.status as 'available' | 'occupied' } : {}),
  ...(row.listing_status ? { listingStatus: row.listing_status as 'pending' | 'approved' | 'rejected' | 'archived' } : {}),
  ...(row.created_at !== undefined ? { createdAt: row.created_at } : {}),
});

export const loadAgentAnalyticsData = async (
  repository: AgentAnalyticsRepository,
  userId: string,
  pageSize = 500,
  idBatchSize = 100,
): Promise<AgentAnalyticsData> => {
  const rows = await fetchAllPages((from, to) => repository.listOwnedProperties(userId, from, to), pageSize);
  const properties: AgentAnalyticsData['properties'] = rows.map(row => mapProperty(row, true));
  const contactCounts: Record<string, number> = {};
  const propertyIds = properties.map(property => property.id);
  const propertyIdBatches = Array.from({ length: Math.ceil(propertyIds.length / idBatchSize) }, (_, index) =>
    propertyIds.slice(index * idBatchSize, (index + 1) * idBatchSize)
  );
  const messagePages = await mapWithConcurrency(propertyIdBatches, 3, ids => fetchAllPages(
    (from, to) => repository.listReceivedMessagePropertyIds(userId, ids, from, to), pageSize, 1
  ));
  messagePages.forEach(messagePropertyIds => {
    messagePropertyIds.forEach(propertyId => {
      contactCounts[propertyId] = (contactCounts[propertyId] ?? 0) + 1;
    });
  });
  properties.forEach(property => { property.contacts = contactCounts[property.id] ?? 0; });
  return { properties };
};

export const loadAdminAnalyticsData = async (
  repository: AdminAnalyticsRepository,
  pageSize = 500,
): Promise<AdminAnalyticsData> => {
  const [propertyRows, users, reportRows] = await Promise.all([
    fetchAllPages(repository.listAdminProperties, pageSize),
    fetchAllPages(repository.listAdminProfileRoles, pageSize),
    fetchAllPages(repository.listAdminReportSummaries, pageSize),
  ]);
  return {
    properties: propertyRows.map(row => mapProperty(row)),
    users: users.map(({ role }) => ({ role: role as AdminAnalyticsData['users'][number]['role'] })),
    reports: reportRows.map(({ status, created_at }) => ({ status, createdAt: created_at })),
  };
};
