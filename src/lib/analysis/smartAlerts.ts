import type { PropertyType } from '../../types';

export type SmartAlertFrequency = 'immediate' | 'daily' | 'off';
export type SmartAlertIntent = 'sale' | 'rent';

export type SmartAlertCriteria = {
  city?: string[];
  neighborhood?: string[];
  minPrice?: number | null;
  maxPrice?: number | null;
  minBedrooms?: number | null;
  minBathrooms?: number | null;
  minArea?: number | null;
  maxArea?: number | null;
  transactionIntent?: SmartAlertIntent | null;
  watchFavorites?: boolean;
  query?: string;
};

export type SmartAlertDefinition = {
  id: string;
  userId: string;
  label: string;
  type: PropertyType | 'ALL';
  active: boolean;
  frequency?: SmartAlertFrequency;
  filters: SmartAlertCriteria;
};

export type SmartAlertListing = {
  id: string;
  ownerId?: string | null;
  title: string;
  description?: string | null;
  type: PropertyType;
  price: number | null;
  status?: string | null;
  listingStatus?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  area?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  transactionIntent?: SmartAlertIntent | null;
  updatedAt?: string | null;
};

export type SmartAlertSnapshot = Pick<SmartAlertListing,
  'id' | 'price' | 'status' | 'listingStatus' | 'title' | 'description' | 'neighborhood' | 'area' | 'bedrooms' | 'bathrooms' | 'updatedAt'
>;

export type SmartAlertEventKind = 'new_listing' | 'price_drop' | 'availability_change' | 'important_change';

export type SmartAlertEvent = {
  id: string;
  alertId: string;
  userId: string;
  propertyId: string;
  propertyTitle: string;
  kind: SmartAlertEventKind;
  frequency: Exclude<SmartAlertFrequency, 'off'>;
  previousPrice?: number;
  currentPrice?: number;
  createdAt: string;
};

const normalizeLocation = (value: string | null | undefined) =>
  value?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase() ?? '';

const within = (value: number | null | undefined, min: number | null | undefined, max: number | null | undefined) => {
  if (min != null && (!Number.isFinite(value) || (value as number) < min)) return false;
  if (max != null && (!Number.isFinite(value) || (value as number) > max)) return false;
  return true;
};

export const matchesSmartAlert = (alert: SmartAlertDefinition, property: SmartAlertListing): boolean => {
  const criteria = alert.filters;
  if (alert.type !== 'ALL' && alert.type !== property.type) return false;
  if (criteria.city?.length && !criteria.city.some(city => normalizeLocation(city) === normalizeLocation(property.city))) return false;
  if (criteria.neighborhood?.length && !criteria.neighborhood.some(item => normalizeLocation(item) === normalizeLocation(property.neighborhood))) return false;
  if (criteria.query?.trim()) {
    const words = normalizeLocation(criteria.query).split(/\s+/).filter(word => word.length > 2);
    const searchable = normalizeLocation([property.title, property.description, property.city, property.neighborhood].filter(Boolean).join(' '));
    if (words.some(word => !searchable.includes(word))) return false;
  }
  if (!within(property.price, criteria.minPrice, criteria.maxPrice)) return false;
  if (!within(property.bedrooms, criteria.minBedrooms, null)) return false;
  if (!within(property.bathrooms, criteria.minBathrooms, null)) return false;
  if (!within(property.area, criteria.minArea, criteria.maxArea)) return false;
  if (criteria.transactionIntent && property.transactionIntent !== criteria.transactionIntent) return false;
  return true;
};

const snapshotOf = (property: SmartAlertListing): SmartAlertSnapshot => ({
  id: property.id,
  price: property.price,
  status: property.status ?? null,
  listingStatus: property.listingStatus ?? null,
  title: property.title,
  description: property.description ?? null,
  neighborhood: property.neighborhood ?? null,
  area: property.area ?? null,
  bedrooms: property.bedrooms ?? null,
  bathrooms: property.bathrooms ?? null,
  updatedAt: property.updatedAt ?? null,
});

const isPubliclyAvailable = (property: SmartAlertListing) =>
  property.status === 'available' && property.listingStatus === 'approved';

export const createSmartAlertSnapshot = (properties: SmartAlertListing[]): Record<string, SmartAlertSnapshot> =>
  Object.fromEntries(properties.map(property => [property.id, snapshotOf(property)]));

export const buildSmartAlertEvents = (input: {
  userId: string;
  alerts: SmartAlertDefinition[];
  properties: SmartAlertListing[];
  previous: Record<string, SmartAlertSnapshot>;
  favoriteIds: string[];
  deliveredIds?: string[];
  createdAt?: string;
}): SmartAlertEvent[] => {
  const { userId, alerts, properties, previous, favoriteIds, createdAt = new Date().toISOString() } = input;
  const favoriteSet = new Set(favoriteIds);
  const deliveredSet = new Set(input.deliveredIds ?? []);
  const eligibleAlerts = alerts.filter(alert =>
    alert.userId === userId && alert.active && (alert.frequency ?? 'immediate') !== 'off'
  ).sort((left, right) => Number((left.frequency ?? 'immediate') !== 'immediate') - Number((right.frequency ?? 'immediate') !== 'immediate'));
  const events: SmartAlertEvent[] = [];

  const pushEvent = (alert: SmartAlertDefinition, property: SmartAlertListing, kind: SmartAlertEventKind, old?: SmartAlertSnapshot) => {
    const frequency = alert.frequency ?? 'immediate';
    if (frequency === 'off') return;
    const eventId = `${userId}:${property.id}:${kind}:${property.updatedAt ?? property.price ?? 'unknown'}`;
    if (deliveredSet.has(eventId)) return;
    deliveredSet.add(eventId);
    events.push({
      id: eventId,
      alertId: alert.id,
      userId,
      propertyId: property.id,
      propertyTitle: property.title,
      kind,
      frequency,
      ...(kind === 'price_drop' ? { previousPrice: old?.price ?? undefined, currentPrice: property.price ?? undefined } : {}),
      createdAt,
    });
  };

  properties.forEach(property => {
    if (property.ownerId === userId) return;
    const old = previous[property.id];
    if (!old) {
      if (!isPubliclyAvailable(property)) return;
      eligibleAlerts.forEach(alert => {
        if (matchesSmartAlert(alert, property)) pushEvent(alert, property, 'new_listing');
      });
      return;
    }

    if (favoriteSet.has(property.id)) {
      const favoriteAlerts = eligibleAlerts.filter(alert => alert.filters.watchFavorites);
      if (!favoriteAlerts.length) return;
      const wasAvailable = old.status === 'available' && old.listingStatus === 'approved';
      const isAvailable = isPubliclyAvailable(property);
      if (wasAvailable && !isAvailable) {
        favoriteAlerts.forEach(alert => pushEvent(alert, property, 'availability_change', old));
      } else if (typeof old.price === 'number' && typeof property.price === 'number' && property.price < old.price) {
        favoriteAlerts.forEach(alert => pushEvent(alert, property, 'price_drop', old));
      } else {
        const changed = old.title !== property.title || old.description !== (property.description ?? null)
          || old.neighborhood !== (property.neighborhood ?? null) || old.area !== (property.area ?? null)
          || old.bedrooms !== (property.bedrooms ?? null) || old.bathrooms !== (property.bathrooms ?? null);
        if (changed) favoriteAlerts.forEach(alert => pushEvent(alert, property, 'important_change', old));
      }
    }
  });

  return events;
};

export const summarizeDailySmartAlertEvents = (events: SmartAlertEvent[]): SmartAlertEvent[] => {
  const daily = events.filter(event => event.frequency === 'daily');
  if (!daily.length) return [];
  const uniqueProperties = new Map<string, SmartAlertEvent>();
  daily.forEach(event => uniqueProperties.set(event.propertyId, event));
  const first = daily[0];
  const titles = [...uniqueProperties.values()].slice(0, 3).map(event => event.propertyTitle);
  const count = uniqueProperties.size;
  const summary: SmartAlertEvent = {
    ...first,
    id: `${first.userId}:daily:${first.createdAt.slice(0, 10)}`,
    propertyId: '',
    propertyTitle: titles.join(', '),
    kind: 'new_listing',
  };
  summary.propertyTitle = count > 3 ? `${titles.join(', ')} (+${count - 3})` : titles.join(', ');
  return [summary];
};
