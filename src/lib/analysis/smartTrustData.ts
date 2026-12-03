import type { User } from '../../types';
import type { SmartTrustProperty } from './smartTrust';
import { fetchAllPages } from './pagination';

export type SmartTrustPropertyRow = {
  id: string;
  owner_id?: string | null;
  title?: string | null;
  description?: string | null;
  type?: string | null;
  price?: number | string | null;
  location?: string | null;
  neighborhood?: string | null;
  area?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  amenities?: string[] | null;
  status?: string | null;
  listing_status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  property_images?: { url?: string | null }[] | null;
};

export type SmartTrustReportRow = {
  id: string;
  property_id: string;
  reason: string;
  message: string;
  status: string;
  created_at: string;
};

export type SmartTrustReviewRow = {
  id: string;
  action: string;
  entity: string;
  entity_id: string | null;
  actor_id: string | null;
  actor_name: string | null;
  created_at: string;
};

export type SmartTrustReview = {
  id: string;
  action: string;
  entity: 'property' | 'property_report';
  entityId: string | null;
  actorId: string | null;
  actorName: string | null;
  createdAt: string;
};

export type AgentSmartTrustData = { properties: SmartTrustProperty[] };
export type AdminSmartTrustData = {
  properties: SmartTrustProperty[];
  reports: SmartTrustReportRow[];
  reviews: SmartTrustReview[];
};

export type AgentSmartTrustRepository = {
  listOwnedProperties: (ownerId: string, from: number, to: number) => Promise<SmartTrustPropertyRow[]>;
};

export type AdminSmartTrustRepository = {
  listAdminProperties: (from: number, to: number) => Promise<SmartTrustPropertyRow[]>;
  listAdminReports: (from: number, to: number) => Promise<SmartTrustReportRow[]>;
  listSmartTrustReviews: (from: number, to: number) => Promise<SmartTrustReviewRow[]>;
};

export const canLoadAgentSmartTrust = (user: Pick<User, 'role'> | null | undefined): boolean =>
  user?.role === 'AGENT' || user?.role === 'ADMIN';

export const canLoadAdminSmartTrust = (user: Pick<User, 'role' | 'isAdmin'> | null | undefined): boolean =>
  user?.role === 'ADMIN' || user?.isAdmin === true;

export const mapSmartTrustProperty = (row: SmartTrustPropertyRow): SmartTrustProperty => ({
  id: row.id,
  ownerId: row.owner_id ?? null,
  title: row.title ?? '',
  description: row.description ?? '',
  type: row.type === 'house' || row.type === 'apartment' || row.type === 'land' || row.type === 'shop'
    ? row.type
    : null,
  price: row.price == null || !Number.isFinite(Number(row.price)) ? null : Number(row.price),
  location: row.location ?? '',
  city: row.location ?? '',
  neighborhood: row.neighborhood ?? null,
  area: row.area ?? undefined,
  bedrooms: row.bedrooms ?? undefined,
  bathrooms: row.bathrooms ?? undefined,
  images: (row.property_images ?? []).flatMap(image => image.url ? [image.url] : []),
  amenities: row.amenities ?? [],
  status: row.status === 'available' || row.status === 'occupied' ? row.status : null,
  listingStatus: row.listing_status === 'pending' || row.listing_status === 'approved' || row.listing_status === 'rejected' || row.listing_status === 'archived'
    ? row.listing_status
    : null,
  createdAt: row.created_at ?? '',
  updatedAt: row.updated_at ?? '',
});

export const loadAgentSmartTrustData = async (
  repository: AgentSmartTrustRepository,
  user: Pick<User, 'id' | 'role'>,
  pageSize = 500,
): Promise<AgentSmartTrustData> => {
  if (!canLoadAgentSmartTrust(user)) throw new Error('Agent access is required to load listing trust checks.');
  const rows = await fetchAllPages((from, to) => repository.listOwnedProperties(user.id, from, to), pageSize);
  return { properties: rows.filter(row => row.owner_id === user.id).map(mapSmartTrustProperty) };
};

export const loadAdminSmartTrustData = async (
  repository: AdminSmartTrustRepository,
  user: Pick<User, 'role' | 'isAdmin'>,
  pageSize = 500,
): Promise<AdminSmartTrustData> => {
  if (!canLoadAdminSmartTrust(user)) throw new Error('Administrator access is required to load global trust checks.');
  const [propertyRows, reports, reviewRows] = await Promise.all([
    fetchAllPages(repository.listAdminProperties, pageSize),
    fetchAllPages(repository.listAdminReports, pageSize),
    fetchAllPages(repository.listSmartTrustReviews, pageSize),
  ]);
  const reviews: SmartTrustReview[] = reviewRows.flatMap(row => {
    if (row.entity !== 'property' && row.entity !== 'property_report') return [];
    return [{
        id: row.id,
        action: row.action,
        entity: row.entity as SmartTrustReview['entity'],
        entityId: row.entity_id,
        actorId: row.actor_id,
        actorName: row.actor_name,
        createdAt: row.created_at,
      }];
  });
  return { properties: propertyRows.map(mapSmartTrustProperty), reports, reviews };
};
