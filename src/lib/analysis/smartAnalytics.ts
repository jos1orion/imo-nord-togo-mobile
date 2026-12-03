import type { Property, User } from '../../types';

export type AnalyticsValue = number | null;
export type AnalyticsTrend = 'rising' | 'declining' | 'stable' | 'unavailable';

export type AgentPropertyStats = {
  totalViews: AnalyticsValue;
  totalContacts: AnalyticsValue;
  totalLikes: AnalyticsValue;
  totalShares: AnalyticsValue;
  propertiesCount: number;
  propertiesWithStats: number;
};

export type AgentPropertyPerformance = {
  propertyId: string;
  views: AnalyticsValue;
  contacts: AnalyticsValue;
  likes: AnalyticsValue;
  shares: AnalyticsValue;
  score: AnalyticsValue;
  trend: AnalyticsTrend;
};

export type AgentPerformanceSummary = {
  bestPerforming: AgentPropertyPerformance | null;
  worstPerforming: AgentPropertyPerformance | null;
  avgViewsPerProperty: AnalyticsValue;
  avgContactsPerProperty: AnalyticsValue;
  topTrending: AgentPropertyPerformance[];
  needsAttention: AgentPropertyPerformance[];
};

export type AdminStats = {
  totalUsers: number;
  totalAgents: number;
  totalProperties: number;
  totalClients: number;
  propertiesByStatus: { status: string; count: number }[];
  propertiesByCity: { city: string; count: number }[];
  propertiesByType: { type: string; count: number }[];
  reportsCount: number;
  reportsByStatus: { status: string; count: number }[];
  publicationsByPeriod: { period: string; count: number }[];
  trendsAvailable: boolean;
};

export type MarketInsights = {
  medianPriceByCity: { city: string; median: number; count: number }[];
  medianPriceByType: { type: string; median: number; count: number }[];
  publicationTrend: AnalyticsTrend;
  trendsAvailable: boolean;
};

export type AnalyticsTip = {
  tip: string;
  priority: 'high' | 'medium' | 'low';
  applicable: boolean;
};

export const isAnalyticsCacheFresh = (updatedAt: number, now = Date.now()): boolean =>
  Number.isFinite(updatedAt) && updatedAt <= now && now - updatedAt < 24 * 60 * 60 * 1000;

export type PropertyMetricInput = {
  id: string;
  ownerId?: string | null;
  title?: string;
  description?: string;
  type?: Property['type'];
  price?: number;
  city?: string;
  status?: Property['status'];
  listingStatus?: Property['listingStatus'];
  amenities?: string[];
  features?: string[];
  images?: string[];
  createdAt?: string | null;
  views?: number | null;
  contacts?: number | null;
  likes?: number | null;
  shares?: number | null;
};

const countKnown = (items: PropertyMetricInput[], key: 'views' | 'contacts' | 'likes' | 'shares'): number | null => {
  const known = items.filter(item => Number.isFinite(item[key]));
  return known.length ? known.reduce((sum, item) => sum + (item[key] as number), 0) : null;
};

const validDate = (value?: string | null): number | null => {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
};

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const center = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[center] : (sorted[center - 1] + sorted[center]) / 2;
};

const groupCounts = (values: string[]): { key: string; count: number }[] => {
  const counts = new Map<string, number>();
  values.forEach(value => counts.set(value, (counts.get(value) ?? 0) + 1));
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
};

export const calculateAgentPropertyStats = (properties: PropertyMetricInput[], agentId: string): AgentPropertyStats => {
  const owned = properties.filter(property => property.ownerId === agentId);
  return {
    totalViews: countKnown(owned, 'views'),
    totalContacts: countKnown(owned, 'contacts'),
    totalLikes: countKnown(owned, 'likes'),
    totalShares: countKnown(owned, 'shares'),
    propertiesCount: owned.length,
    propertiesWithStats: owned.filter(property =>
      [property.views, property.contacts, property.likes, property.shares].some(value => Number.isFinite(value))
    ).length,
  };
};

export const calculateAgentPerformance = (
  properties: PropertyMetricInput[],
  agentId: string,
  _timeWindowDays = 30,
): AgentPerformanceSummary => {
  const owned = properties.filter(property => property.ownerId === agentId);
  const performance = owned.map(property => {
    const knownMetrics = [property.views, property.contacts, property.likes, property.shares]
      .filter((value): value is number => Number.isFinite(value));
    const score = knownMetrics.length
      ? (property.views ?? 0) + (property.contacts ?? 0) * 5 + (property.likes ?? 0) * 2 + (property.shares ?? 0) * 3
      : null;
    return {
      propertyId: property.id,
      views: property.views ?? null,
      contacts: property.contacts ?? null,
      likes: property.likes ?? null,
      shares: property.shares ?? null,
      score,
      trend: 'unavailable' as const,
    };
  });
  const scored = performance.filter(item => item.score !== null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const knownViews = performance.filter(item => item.views !== null);
  const knownContacts = performance.filter(item => item.contacts !== null);
  const average = (items: AgentPropertyPerformance[], key: 'views' | 'contacts') =>
    items.length ? items.reduce((sum, item) => sum + (item[key] ?? 0), 0) / items.length : null;
  const averageScore = scored.length ? scored.reduce((sum, item) => sum + (item.score ?? 0), 0) / scored.length : null;
  return {
    bestPerforming: scored.length && (scored[0].score ?? 0) > 0 ? scored[0] : null,
    worstPerforming: scored.length > 1 && (scored.at(-1)?.score ?? 0) < (scored[0].score ?? 0) ? scored.at(-1) ?? null : null,
    avgViewsPerProperty: average(knownViews, 'views'),
    avgContactsPerProperty: average(knownContacts, 'contacts'),
    topTrending: [],
    needsAttention: averageScore === null ? [] : scored.filter(item => (item.score ?? 0) < averageScore).slice(0, 5),
  };
};

export const getPropertyInsights = (property: PropertyMetricInput) => {
  const views = property.views;
  const contacts = property.contacts;
  const likes = property.likes;
  const shares = property.shares;
  const values = [views, contacts, likes, shares].filter((value): value is number => Number.isFinite(value));
  return {
    popularityScore: values.length ? (views ?? 0) + (contacts ?? 0) * 5 + (likes ?? 0) * 2 + (shares ?? 0) * 3 : null,
    engagementRate: Number.isFinite(views) && (views as number) > 0 && Number.isFinite(contacts)
      ? (contacts as number) / (views as number)
      : null,
    recommendationStrength: property.status === 'available' && property.listingStatus === 'approved' ? 1 : 0,
  };
};

export const calculateAdminStats = (
  properties: PropertyMetricInput[],
  users: Pick<User, 'role'>[],
  reports: { status?: string | null }[],
): AdminStats => {
  const published = properties.filter(property => property.status === 'available' && property.listingStatus === 'approved');
  const propertyStatuses = groupCounts(properties.map(property => property.listingStatus ?? property.status ?? 'unknown'));
  const reportStatuses = groupCounts(reports.map(report => report.status ?? 'UNKNOWN'));
  return {
    totalUsers: users.length,
    totalAgents: users.filter(user => user.role === 'AGENT').length,
    totalProperties: published.length,
    totalClients: users.filter(user => user.role === 'USER').length,
    propertiesByStatus: propertyStatuses.map(({ key, count }) => ({ status: key, count })),
    propertiesByCity: groupCounts(published.map(property => property.city?.trim() || 'Unknown')).map(({ key, count }) => ({ city: key, count })),
    propertiesByType: groupCounts(published.map(property => property.type ?? 'Unknown')).map(({ key, count }) => ({ type: key, count })),
    reportsCount: reports.length,
    reportsByStatus: reportStatuses.map(({ key, count }) => ({ status: key, count })),
    publicationsByPeriod: groupCounts(properties.map(property => {
      const time = validDate(property.createdAt);
      return time === null ? 'unknown' : new Date(time).toISOString().slice(0, 7);
    })).map(({ key, count }) => ({ period: key, count })).sort((left, right) => right.period.localeCompare(left.period)),
    trendsAvailable: properties.length > 0 && properties.every(property => validDate(property.createdAt) !== null),
  };
};

export const calculateMarketInsights = (properties: PropertyMetricInput[], now = Date.now()): MarketInsights => {
  const published = properties.filter(property => property.status === 'available' && property.listingStatus === 'approved');
  const byKey = (keyOf: (property: PropertyMetricInput) => string) => {
    const groups = new Map<string, number[]>();
    published.forEach(property => {
      if (typeof property.price !== 'number' || !Number.isFinite(property.price)) return;
      const key = keyOf(property);
      groups.set(key, [...(groups.get(key) ?? []), property.price]);
    });
    return [...groups].map(([key, prices]) => ({ key, median: median(prices), count: prices.length }))
      .sort((a, b) => b.count - a.count);
  };
  const dated = published.map(property => ({ property, time: validDate(property.createdAt) }))
    .filter((item): item is { property: PropertyMetricInput; time: number } => item.time !== null);
  const allHaveDates = published.length > 0 && dated.length === published.length;
  const recent = dated.filter(item => item.time >= now - 30 * 86400000);
  const previous = dated.filter(item => item.time < now - 30 * 86400000 && item.time >= now - 60 * 86400000);
  const publicationTrend: AnalyticsTrend = !allHaveDates || recent.length === 0 || previous.length === 0
    ? 'unavailable'
    : recent.length > previous.length ? 'rising'
      : recent.length < previous.length ? 'declining' : 'stable';
  return {
    medianPriceByCity: byKey(property => property.city?.trim() || 'Unknown').map(({ key, median: value, count }) => ({ city: key, median: value, count })),
    medianPriceByType: byKey(property => property.type ?? 'Unknown').map(({ key, median: value, count }) => ({ type: key, median: value, count })),
    publicationTrend,
    trendsAvailable: allHaveDates && recent.length > 0 && previous.length > 0,
  };
};

export const getPropertyImprovementTips = (property: PropertyMetricInput): AnalyticsTip[] => {
  const tips: AnalyticsTip[] = [];
  if (!property.title?.trim()) tips.push({ tip: 'Ajoutez un titre descriptif.', priority: 'high', applicable: true });
  if (!property.description?.trim()) tips.push({ tip: 'Rédigez une description précise du bien.', priority: 'high', applicable: true });
  if (!property.images?.length) tips.push({ tip: 'Ajoutez des photos réelles du bien.', priority: 'medium', applicable: true });
  if (!property.features?.length && !property.amenities?.length) tips.push({ tip: 'Décrivez les équipements réellement présents.', priority: 'low', applicable: true });
  return tips;
};

export const getAgentPortfolioTips = (stats: AgentPropertyStats, performance: AgentPerformanceSummary): AnalyticsTip[] => {
  const tips: AnalyticsTip[] = [];
  if (stats.propertiesCount === 0) return [{ tip: 'Ajoutez votre première annonce pour obtenir des conseils.', priority: 'low', applicable: true }];
  if (performance.avgViewsPerProperty === null) {
    tips.push({ tip: 'Les données de vues ne sont pas disponibles pour mesurer les performances.', priority: 'low', applicable: false });
  }
  return tips;
};
