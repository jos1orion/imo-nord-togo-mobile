import {
  buildSmartAlertEvents,
  createSmartAlertSnapshot,
  summarizeDailySmartAlertEvents,
  type SmartAlertDefinition,
  type SmartAlertEvent,
  type SmartAlertListing,
  type SmartAlertSnapshot,
} from './smartAlerts';

export type SmartAlertsLocalState = {
  version: 1;
  snapshot: Record<string, SmartAlertSnapshot>;
  deliveredIds: string[];
  recentEvents: SmartAlertEvent[];
  dailyQueue: SmartAlertEvent[];
  dailyDigestDate: string | null;
};

export type SmartAlertsLocalStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
};

export const getSmartAlertsStorageKey = (userId: string) => `imo:smart-alerts:v1:${userId}`;

const parseState = (raw: string | null): SmartAlertsLocalState | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SmartAlertsLocalState>;
    if (value.version !== 1 || !value.snapshot || !Array.isArray(value.deliveredIds)) return null;
    return {
      version: 1,
      snapshot: value.snapshot,
      deliveredIds: value.deliveredIds.filter((id): id is string => typeof id === 'string').slice(-5000),
      recentEvents: Array.isArray(value.recentEvents) ? value.recentEvents.slice(0, 50) : [],
      dailyQueue: Array.isArray(value.dailyQueue) ? value.dailyQueue.slice(0, 500) : [],
      dailyDigestDate: typeof value.dailyDigestDate === 'string' ? value.dailyDigestDate : null,
    };
  } catch {
    return null;
  }
};

export const evaluateSmartAlerts = (input: {
  userId: string;
  alerts: SmartAlertDefinition[];
  properties: SmartAlertListing[];
  favoriteIds: string[];
  state: SmartAlertsLocalState | null;
  now?: Date;
}): { state: SmartAlertsLocalState; deliveries: SmartAlertEvent[]; bootstrapped: boolean } => {
  const now = input.now ?? new Date();
  const nextSnapshot = createSmartAlertSnapshot(input.properties);
  if (!input.state) {
    return {
      state: { version: 1, snapshot: nextSnapshot, deliveredIds: [], recentEvents: [], dailyQueue: [], dailyDigestDate: null },
      deliveries: [],
      bootstrapped: true,
    };
  }

  const events = buildSmartAlertEvents({
    userId: input.userId,
    alerts: input.alerts,
    properties: input.properties,
    previous: input.state.snapshot,
    favoriteIds: input.favoriteIds,
    deliveredIds: input.state.deliveredIds,
    createdAt: now.toISOString(),
  });
  const immediate = events.filter(event => event.frequency === 'immediate');
  const pendingDaily = [...input.state.dailyQueue, ...events.filter(event => event.frequency === 'daily')];
  const dayKey = now.toISOString().slice(0, 10);
  const digest = pendingDaily.length && input.state.dailyDigestDate !== dayKey
    ? summarizeDailySmartAlertEvents(pendingDaily.map(event => ({ ...event, createdAt: now.toISOString() })))
    : [];
  const deliveries = [...immediate, ...digest];
  const deliveredIds = [...new Set([
    ...input.state.deliveredIds,
    ...events.map(event => event.id),
    ...digest.map(event => event.id),
  ])].slice(-5000);
  const state: SmartAlertsLocalState = {
    version: 1,
    snapshot: nextSnapshot,
    deliveredIds,
    recentEvents: [...deliveries, ...input.state.recentEvents].slice(0, 50),
    dailyQueue: digest.length ? [] : pendingDaily.slice(-500),
    dailyDigestDate: digest.length ? dayKey : input.state.dailyDigestDate,
  };
  return { state, deliveries, bootstrapped: false };
};

export const processSmartAlertsForAccount = async (input: {
  storage: SmartAlertsLocalStorage;
  userId: string;
  alerts: SmartAlertDefinition[];
  properties: SmartAlertListing[];
  favoriteIds: string[];
  notify: (event: SmartAlertEvent) => Promise<void>;
  now?: Date;
}): Promise<{ deliveries: SmartAlertEvent[]; bootstrapped: boolean }> => {
  const key = getSmartAlertsStorageKey(input.userId);
  const previous = parseState(await input.storage.getItem(key));
  const result = evaluateSmartAlerts({ ...input, state: previous });
  await input.storage.setItem(key, JSON.stringify(result.state));
  for (const event of result.deliveries) await input.notify(event);
  return { deliveries: result.deliveries, bootstrapped: result.bootstrapped };
};

export const loadSmartAlertHistory = async (storage: SmartAlertsLocalStorage, userId: string) =>
  parseState(await storage.getItem(getSmartAlertsStorageKey(userId)))?.recentEvents ?? [];
