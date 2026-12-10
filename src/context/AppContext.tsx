import React, { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import type { User as SupabaseAuthUser } from '@supabase/supabase-js';
import { Image, Platform } from 'react-native';
import { AppAlert as Alert } from '../components/ui/appAlertService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  getAuthCallbackUrl,
  isSupabaseConfigured,
  supabase,
  supabaseUrl,
} from '../lib/supabase';
import { runInitialHomeDataTasks } from './initialHomeData';
import {
  PROPERTY_IMAGE_MAX_BYTES,
  PROPERTY_IMAGE_MAX_COUNT,
  PROPERTY_IMAGE_MAX_TOTAL_BYTES,
} from '../utils/imageUploadValidation';
import { safeRegisterExpoPushToken, safeScheduleLocalNotification } from '../lib/expoNotificationsSafe';
import { chunkStoragePaths, getPropertyImageStoragePaths } from '../utils/propertyStorage';
import {
  Property,
  PropertyCompletionType,
  Client,
  PropertyType,
  PropertyStatus,
  ListingStatus,
  SearchFilters,
  ActiveSearchCriteria,
  SavedSearch,
  Report,
  PropertyStats,
  ReportReason,
  User,
  Message,
  Chat,
  Review,
  AgentProfile,
  SearchAlert,
  PremiumListing,
  CommissionRule,
  Transaction,
  Document,
  Contract,
  Payment,
  TenantDocument,
  AppNotification,
} from '../types';
import { Language, TranslationKey, setCurrentLanguage, translate, translateStatus, translateType } from '../i18n';
import type { ThemeMode } from '../theme/colors';
import { isPublicProperty } from '../utils/propertyVisibility';
import { getInitialListingStatus, isDirectPublishingEnabled } from '../lib/publishing';
import { getAgentReviewUpdates } from '../lib/agentReview';
import { canLoadAdminAnalytics, canLoadAgentAnalytics, loadAdminAnalyticsData as loadAdminAnalyticsRows, loadAgentAnalyticsData as loadAgentAnalyticsRows, type AdminAnalyticsRepository, type AgentAnalyticsRepository } from '../lib/analysis/smartAnalyticsData';
import { buildChatsFromMessages, getChatKey } from '../lib/chatRouting';
import {
  dedupeProperties,
  extractMissingPropertiesColumn,
  mapAgentProfileRow,
  mapCommissionRuleRow,
  mapMessageRow,
  mapPremiumListingRow,
  mapPropertyDocumentRow,
  mapPropertyRow,
  mapReportRow,
  mapReviewRow,
  mapSearchAlertRow,
  mapTransactionRow,
  normalizeNeighborhoods,
} from './appDataMappers';
import {
  AgentProfileRow,
  CommissionRuleRow,
  PremiumListingRow,
  PropertyDocumentRow,
  PropertyRow,
  SearchAlertRow,
  TransactionRow,
} from '../types/db';
import { logger } from '../lib/logger';
import type { AdminAnalyticsData, AgentAnalyticsData, AppContextType, SmartGuideMode, SyncError } from './AppContext.types';
import { validateMessageContent } from '../lib/validation';
import { filterPropertiesBySearch } from '../lib/analysis/smartSearchAssistant';
import { parseSavedSearches, serializeSavedSearches } from '../lib/search/savedSearchStorage';
import { canLoadAdminSmartTrust, canLoadAgentSmartTrust, loadAdminSmartTrustData as loadAdminSmartTrustRows, loadAgentSmartTrustData as loadAgentSmartTrustRows, type AdminSmartTrustRepository, type AgentSmartTrustRepository, type SmartTrustPropertyRow } from '../lib/analysis/smartTrustData';
import { processSmartAlertsForAccount } from '../lib/analysis/smartAlertsData';
import type { SmartAlertEvent, SmartAlertListing } from '../lib/analysis/smartAlerts';

const AppContext = createContext<AppContextType | undefined>(undefined);

const STORAGE_KEYS = {
  properties: 'imo:properties',
  favorites: 'imo:favorites',
  savedSearches: 'imo:savedSearches',
  reports: 'imo:reports',
  propertyStats: 'imo:propertyStats',
  myPropertyIds: 'imo:myPropertyIds',
  language: 'imo:language',
  theme: 'imo:theme',
  visits: 'imo:visits',
  searchHistory: 'imo:searchHistory',
  recentViewed: 'imo:recentViewed',
  neighborhoodAlerts: 'imo:neighborhoodAlerts',
  neighborhoods: 'imo:neighborhoods',
  privacySettings: 'imo:privacySettings',
  users: 'imo:users',
  // New storage keys for enhanced features
  messages: 'imo:messages',
  chats: 'imo:chats',
  reviews: 'imo:reviews',
  contracts: 'imo:contracts',
  payments: 'imo:payments',
  tenantDocuments: 'imo:tenantDocuments',
  notifications: 'imo:notifications',
  // SmartGuide state
  onboardingProgress: 'imo:onboardingProgress',
  smartGuideMode: 'imo:smartGuideMode',
  smartGuideEnabled: 'imo:smartGuideEnabled',
  legacyGuideDisabled: 'imo:firstVisitGuideDisabled',
};

const DEFAULT_FILTERS: SearchFilters = {
  minPrice: null,
  maxPrice: null,
  minBedrooms: null,
  minBathrooms: null,
  minArea: null,
  maxArea: null,
};

const storage = {
  async getItem(key: string) {
    try {
      return await AsyncStorage.getItem(key);
    } catch (error) {
      logger.warn(`Unable to read persisted app data for "${key}".`, error);
      throw error;
    }
  },
  async setItem(key: string, value: string) {
    try {
      await AsyncStorage.setItem(key, value);
    } catch (error) {
      logger.error(`Unable to persist app data for "${key}".`, error);
    }
  },
  async multiGet(keys: string[]) {
    return Promise.all(keys.map(async key => [key, await storage.getItem(key)] as const));
  },
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [properties, setProperties] = useState<Property[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [neighborhoods, setNeighborhoods] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [recentViewedIds, setRecentViewedIds] = useState<string[]>([]);
  const [neighborhoodAlerts, setNeighborhoodAlerts] = useState<string[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [propertyStats, setPropertyStats] = useState<Record<string, PropertyStats>>({});
  const [myPropertyIds, setMyPropertyIds] = useState<string[]>([]);
  const [visitorCount, setVisitorCount] = useState(0);
  const [privacySettings, setPrivacySettings] = useState<{ hideContact: boolean; hideListings: boolean }>({
    hideContact: false,
    hideListings: false,
  });
  const [language, setLanguage] = useState<Language>('fr');
  useEffect(() => {
    setCurrentLanguage(language);
  }, [language]);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const unsupportedPropertyColumnsRef = useRef<Set<string>>(new Set());
  // New state variables for enhanced features
  const [messages, setMessages] = useState<Message[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const businessDataRequestRef = useRef(0);
  const adminOperationalDataUserRef = useRef<string | null>(null);
  const adminOperationalDataAccountRef = useRef<string | null>(null);
  const adminOperationalDataRequestIdRef = useRef(0);
  const adminOperationalDataRequestRef = useRef<Promise<void> | null>(null);
  const [agentProfiles, setAgentProfiles] = useState<AgentProfile[]>([]);
  const [searchAlerts, setSearchAlerts] = useState<SearchAlert[]>([]);
  const [premiumListings, setPremiumListings] = useState<PremiumListing[]>([]);
  const [commissionRules, setCommissionRules] = useState<CommissionRule[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [tenantDocuments, setTenantDocuments] = useState<TenantDocument[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [onboardingProgress, setOnboardingProgress] = useState<Record<string, boolean>>({});
  const [smartGuideMode, setSmartGuideMode] = useState<SmartGuideMode>('normal');
  const [smartGuideEnabled, setSmartGuideEnabled] = useState(true);

  const updateOnboardingProgress = (key: string, value: boolean) => {
    setOnboardingProgress(prev => ({ ...prev, [key]: value }));
  };

  const getOnboardingProgress = () => {
    return onboardingProgress;
  };

  const [filters, setFiltersState] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [filterType, setFilterType] = useState<PropertyType | 'ALL'>('ALL');
  const [activeSearchCriteria, setActiveSearchCriteria] = useState<ActiveSearchCriteria | null>(null);
  const [searchQuery, setSearchQueryState] = useState('');
  const setSearchQuery = (query: string) => {
    setSearchQueryState(query);
    setActiveSearchCriteria(previous => previous ? {
      ...previous,
      residualQuery: query,
      isInterpreted: false,
      transactionIntent: null,
    } : null);
  };
  const [hydrated, setHydrated] = useState(false);
  const [syncLoading, setSyncLoading] = useState(true);
  const [syncError, setSyncError] = useState<SyncError | null>(null);
  const visitRecorded = useRef(false);
  const listingStatusRef = useRef<Record<string, ListingStatus | undefined>>({});
  const remoteNotificationIdsRef = useRef<Set<string>>(new Set());
  const smartAlertNotificationIdsRef = useRef<Set<string>>(new Set());
  const suspendedAccountNotice = useRef<string | null>(null);

  useEffect(() => {
    const loadPersisted = async () => {
      try {
        const entries = await storage.multiGet(Object.values(STORAGE_KEYS));
        const map = new Map(entries);
        const parse = <T,>(key: string, fallback: T): T => {
          const raw = map.get(key);
          if (!raw) return fallback;
          try {
            return JSON.parse(raw) as T;
          } catch (error) {
            logger.warn(`Unable to parse persisted app data for "${key}".`, error);
            return fallback;
          }
        };

        setFavorites(parse<string[]>(STORAGE_KEYS.favorites, []));
        setSavedSearches(parseSavedSearches(map.get(STORAGE_KEYS.savedSearches) ?? null, error => {
          logger.warn('Unable to parse persisted saved searches.', error);
        }));
        setSearchHistory(parse<string[]>(STORAGE_KEYS.searchHistory, []));
        setRecentViewedIds(parse<string[]>(STORAGE_KEYS.recentViewed, []));
        setNeighborhoodAlerts(parse<string[]>(STORAGE_KEYS.neighborhoodAlerts, []));
        setNeighborhoods(parse<string[]>(STORAGE_KEYS.neighborhoods, []));
        setUsers(parse<User[]>(STORAGE_KEYS.users, []));
        setNotifications(parse<AppNotification[]>(STORAGE_KEYS.notifications, []));
        setReports(parse<Report[]>(STORAGE_KEYS.reports, []));
        const rawStats = parse<Record<string, PropertyStats>>(STORAGE_KEYS.propertyStats, {});
        const normalizedStats: Record<string, PropertyStats> = Object.fromEntries(
          Object.entries(rawStats).map(([id, stats]) => [
            id,
            {
              views: stats.views ?? 0,
              contacts: stats.contacts ?? 0,
              shares: stats.shares ?? 0,
              likes: stats.likes ?? 0,
            },
          ])
        );
        setPropertyStats(normalizedStats);
        const cachedProperties = parse<Property[]>(STORAGE_KEYS.properties, []);
        if (cachedProperties.length > 0) {
          setProperties(cachedProperties);
          const cachedNeighborhoods = normalizeNeighborhoods(
            cachedProperties.map(property => property.neighborhood ?? property.location)
          );
          setNeighborhoods(previous =>
            previous.length > 0 ? previous : cachedNeighborhoods
          );
        }
        setMyPropertyIds(parse<string[]>(STORAGE_KEYS.myPropertyIds, []));
        setVisitorCount(parse<number>(STORAGE_KEYS.visits, 0));
        setPrivacySettings(parse<{ hideContact: boolean; hideListings: boolean }>(
          STORAGE_KEYS.privacySettings,
          { hideContact: false, hideListings: false }
        ));
        setLanguage(parse<Language>(STORAGE_KEYS.language, 'fr'));
        const savedTheme = parse<string>(STORAGE_KEYS.theme, 'light');
        setTheme(
          savedTheme === 'dark' || savedTheme === 'nature' || savedTheme === 'rose'
            ? savedTheme
            : 'light'
        );
        // Load new enhanced features data
        setMessages(parse<Message[]>(STORAGE_KEYS.messages, []));
        setChats(parse<Chat[]>(STORAGE_KEYS.chats, []));
        setReviews(parse<Review[]>(STORAGE_KEYS.reviews, []));
        setContracts(parse<Contract[]>(STORAGE_KEYS.contracts, []));
        setPayments(parse<Payment[]>(STORAGE_KEYS.payments, []));
        setTenantDocuments(parse<TenantDocument[]>(STORAGE_KEYS.tenantDocuments, []));
        setOnboardingProgress(parse<Record<string, boolean>>(STORAGE_KEYS.onboardingProgress, {}));
        const savedSmartGuideMode = parse<string>(STORAGE_KEYS.smartGuideMode, 'normal');
        setSmartGuideMode(
          savedSmartGuideMode === 'discovery' || savedSmartGuideMode === 'expert'
            ? savedSmartGuideMode
            : 'normal'
        );
        const savedSmartGuideEnabled = parse<boolean | null>(STORAGE_KEYS.smartGuideEnabled, null);
        setSmartGuideEnabled(
          savedSmartGuideEnabled ?? !parse<boolean>(STORAGE_KEYS.legacyGuideDisabled, false)
        );
        void AsyncStorage.multiRemove([
          'imo:agentProfiles',
          'imo:searchAlerts',
          'imo:premiumListings',
          'imo:commissionRules',
          'imo:transactions',
          'imo:documents',
        ]).catch(error => logger.warn('Unable to remove obsolete local business data.', error));
      } catch (error) {
        logger.error('Unable to load persisted app data.', error);
      } finally {
        setHydrated(true);
      }
    };

    loadPersisted();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.favorites, JSON.stringify(favorites));
  }, [favorites, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.onboardingProgress, JSON.stringify(onboardingProgress));
  }, [onboardingProgress, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.smartGuideMode, smartGuideMode);
  }, [smartGuideMode, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.smartGuideEnabled, JSON.stringify(smartGuideEnabled));
  }, [smartGuideEnabled, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.savedSearches, serializeSavedSearches(savedSearches));
  }, [savedSearches, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.reports, JSON.stringify(reports));
  }, [reports, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.searchHistory, JSON.stringify(searchHistory));
  }, [searchHistory, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.recentViewed, JSON.stringify(recentViewedIds));
  }, [recentViewedIds, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.neighborhoodAlerts, JSON.stringify(neighborhoodAlerts));
  }, [neighborhoodAlerts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.neighborhoods, JSON.stringify(neighborhoods));
  }, [neighborhoods, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.users, JSON.stringify(users));
  }, [users, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.propertyStats, JSON.stringify(propertyStats));
  }, [propertyStats, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.properties, JSON.stringify(properties));
  }, [properties, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.myPropertyIds, JSON.stringify(myPropertyIds));
  }, [myPropertyIds, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.visits, JSON.stringify(visitorCount));
  }, [visitorCount, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.privacySettings, JSON.stringify(privacySettings));
  }, [privacySettings, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.language, JSON.stringify(language));
  }, [language, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.theme, JSON.stringify(theme));
  }, [theme, hydrated]);

  // Persistence for new enhanced features
  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.messages, JSON.stringify(messages));
  }, [messages, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.chats, JSON.stringify(chats));
  }, [chats, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.reviews, JSON.stringify(reviews));
  }, [reviews, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.contracts, JSON.stringify(contracts));
  }, [contracts, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.payments, JSON.stringify(payments));
  }, [payments, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    storage.setItem(STORAGE_KEYS.tenantDocuments, JSON.stringify(tenantDocuments));
  }, [tenantDocuments, hydrated]);

  useEffect(() => {
    if (!hydrated || visitRecorded.current) return;
    visitRecorded.current = true;
    setVisitorCount(prev => prev + 1);
  }, [hydrated]);

  // The database role is the source of truth. Never grant admin access from an email hard-coded in the APK.
  const mapAuthUser = useCallback((
    user: SupabaseAuthUser,
    role: User['role'] = 'USER',
    agentStatus: User['agentStatus'] = 'none',
    agentRejectionReason?: string | null,
    profile?: {
      full_name?: string | null;
      phone?: string | null;
      account_status?: 'active' | 'suspended' | 'pending' | null;
    }
  ): User => {
    const email = String(user.email || '').trim();
    const metadata = user.user_metadata ?? {};
    const name = [
      metadata.name,
      metadata.full_name,
      metadata.display_name,
      metadata.username,
      metadata.user_name,
    ].find(value => typeof value === 'string' && value.trim())?.trim()
      ?? profile?.full_name?.trim()
      ?? '';
    return ({
      id: user.id,
      name,
      email,
      phone: String(metadata.phone || profile?.phone || '').trim(),
      avatarUrl: [metadata.avatar_url, metadata.picture, metadata.photo_url]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0),
      verified: user.email_confirmed_at ? true : false,
      isAdmin: role === 'ADMIN',
      role,
      accountStatus:
        profile?.account_status === 'suspended' || profile?.account_status === 'pending'
          ? profile.account_status
          : 'active',
      agentStatus,
      agentRejectionReason: agentRejectionReason ?? null,
    });
  }, []);

  const hydrateAuthenticatedUser = useCallback(async (authUser: SupabaseAuthUser | null) => {
    if (!authUser) {
      setCurrentUser(null);
      return;
    }
    const { data, error } = await supabase
      .from('profiles')
      .select('full_name, phone, role, account_status, agent_status, agent_rejection_reason')
      .eq('id', authUser.id)
      .maybeSingle();
    if (!error && data?.account_status === 'suspended') {
      setCurrentUser(null);
      if (suspendedAccountNotice.current !== authUser.id) {
        suspendedAccountNotice.current = authUser.id;
        Alert.alert(
          language === 'en' ? 'Account suspended' : 'Compte suspendu',
          language === 'en'
            ? 'An administrator has suspended this account. Contact support for assistance.'
            : 'Un administrateur a suspendu ce compte. Contactez le support pour obtenir de l’aide.'
        );
      }
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) logger.error('Unable to sign out suspended account.', signOutError.message);
      return;
    }
    suspendedAccountNotice.current = null;
    // Failing closed prevents a temporary profile/RLS error from granting admin access.
    setCurrentUser(mapAuthUser(
      authUser,
      error ? 'USER' : data?.role ?? 'USER',
      error ? 'none' : data?.agent_status ?? 'none',
      error ? null : data?.agent_rejection_reason,
      error || !data ? undefined : data
    ));
  }, [language, mapAuthUser]);

  const notifyLocal = useCallback(async (title: string, body: string) => {
    const notification: AppNotification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      userId: currentUser?.id,
      title,
      body,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setNotifications(prev => [notification, ...prev].slice(0, 50));
    await safeScheduleLocalNotification(title, body);
  }, [currentUser?.id]);

  const notifySmartAlert = useCallback(async (event: SmartAlertEvent) => {
    if (!currentUser || currentUser.id !== event.userId) return;
    if (smartAlertNotificationIdsRef.current.has(event.id)) return;
    smartAlertNotificationIdsRef.current.add(event.id);
    const kindLabels = {
      new_listing: 'Nouveau bien correspondant',
      price_drop: 'Baisse de prix',
      availability_change: 'Disponibilité modifiée',
      important_change: 'Annonce suivie modifiée',
    } as const;
    const priceNote = event.kind === 'price_drop' && event.previousPrice != null && event.currentPrice != null
      ? ` (${event.previousPrice.toLocaleString('fr-FR')} → ${event.currentPrice.toLocaleString('fr-FR')} FCFA)`
      : '';
    const notification: AppNotification = {
      id: event.id,
      userId: currentUser.id,
      title: kindLabels[event.kind],
      body: `${event.propertyTitle}${priceNote}`,
      createdAt: event.createdAt,
      read: false,
    };
    setNotifications(previous => [notification, ...previous.filter(item => item.id !== event.id)].slice(0, 50));
    await safeScheduleLocalNotification(notification.title, notification.body);
  }, [currentUser]);

  const loadNotificationsFromSupabase = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id,title,body,read,created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    // Notifications are optional for older installations. Keep the local
    // inbox intact when the table or its user-scoped policies are unavailable.
    if (error || !data) {
      if (error) logger.warn('Notifications fetch error:', error.message);
      return;
    }

    const remoteNotifications: AppNotification[] = data.map(row => ({
      id: row.id,
      userId,
      title: row.title,
      body: row.body,
      createdAt: row.created_at ?? new Date().toISOString(),
      read: Boolean(row.read),
    }));
    remoteNotificationIdsRef.current = new Set(remoteNotifications.map(item => item.id));
    setNotifications(previous => [
      ...remoteNotifications,
      ...previous.filter(item => item.userId === userId && !remoteNotificationIdsRef.current.has(item.id)),
    ].slice(0, 50));
  }, []);

  useEffect(() => {
    if (hydrated) void storage.setItem(STORAGE_KEYS.notifications, JSON.stringify(notifications));
  }, [notifications, hydrated]);

  const markNotificationRead = useCallback(async (id: string) => {
    if (remoteNotificationIdsRef.current.has(id)) {
      const { error } = await supabase.from('notifications').update({ read: true }).eq('id', id);
      if (error) throw error;
    }
    setNotifications(prev => prev.map(item => item.id === id ? { ...item, read: true } : item));
  }, []);

  const clearNotifications = useCallback(async () => {
    if (currentUser?.id) {
      const { error } = await supabase.from('notifications').delete().eq('user_id', currentUser.id);
      if (error) throw error;
    }
    setNotifications([]);
  }, [currentUser]);

  const registerPushToken = useCallback(async () => {
    if (!currentUser) return;
    await safeRegisterExpoPushToken(async token => {
      const { error } = await supabase.from('user_push_tokens').upsert({
        user_id: currentUser.id,
        token,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    });
  }, [currentUser]);

  useEffect(() => {
    const userId = currentUser?.id;
    if (!hydrated || syncLoading || !userId) return;
    const monitoredProperties: SmartAlertListing[] = properties
      .filter(property => isPublicProperty(property) || favorites.includes(property.id))
      .map(property => ({
        id: property.id,
        ownerId: property.ownerId,
        title: property.title,
        description: property.description,
        type: property.type,
        price: Number.isFinite(property.price) ? property.price : null,
        status: property.status,
        listingStatus: property.listingStatus,
        city: property.city || property.location,
        neighborhood: property.neighborhood,
        area: property.area,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        updatedAt: property.updatedAt,
      }));
    const alerts = searchAlerts
      .filter(alert => alert.userId === userId)
      .map(alert => ({
        id: alert.id,
        userId: alert.userId,
        label: alert.label,
        type: alert.type,
        active: alert.active,
        frequency: alert.filters.frequency ?? 'immediate' as const,
        filters: alert.filters,
      }));
    void processSmartAlertsForAccount({
      storage: AsyncStorage,
      userId,
      alerts,
      properties: monitoredProperties,
      favoriteIds: favorites,
      notify: notifySmartAlert,
    }).catch(error => logger.warn('Unable to evaluate Smart Alerts.', error));
  }, [hydrated, syncLoading, currentUser?.id, properties, favorites, searchAlerts, notifySmartAlert]);

    useEffect(() => {
      let mounted = true;
      supabase.auth.getSession().then(({ data }) => {
        if (!mounted) return;
        const sessionUser = data.session?.user ?? null;
        void hydrateAuthenticatedUser(sessionUser);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user ?? null;
      void hydrateAuthenticatedUser(sessionUser);
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateAuthenticatedUser]);

  useEffect(() => {
    if (!currentUser) return;
    void registerPushToken().catch(error => {
      logger.warn('Push token registration failed:', error);
    });
  }, [currentUser, registerPushToken]);

    const resolveAuthUserId = useCallback(async () => {
      if (currentUser?.id) return currentUser.id;
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) {
        throw new Error('User not logged in');
      }
      void hydrateAuthenticatedUser(data.user);
      return data.user.id;
    }, [currentUser, hydrateAuthenticatedUser]);

  const reloadProperties = useCallback(async () => {
    const pageSize = 100;
    let rows: PropertyRow[] = [];
    let cursor: { createdAt: string; id: string } | null = null;
    while (true) {
      let query = supabase
        .from('properties')
        .select('*, property_images(url)')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      if (cursor) {
        query = query.or(
          `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`
        );
      }
      const { data, error } = await query.limit(pageSize);
      if (error) throw error;
      const page: PropertyRow[] = data ?? [];
      rows = rows.concat(page);
      if (page.length < pageSize) break;
      const lastRow = page[page.length - 1];
      if (!lastRow.created_at) {
        throw new Error(`Property ${lastRow.id} is missing its created_at pagination cursor.`);
      }
      cursor = { createdAt: lastRow.created_at, id: lastRow.id };
    }

    const mapped = dedupeProperties(rows.map(mapPropertyRow));
    const previous = listingStatusRef.current || {};
    if (currentUser?.id) {
      mapped.forEach(item => {
        const prevStatus = previous[item.id];
        if (prevStatus && prevStatus !== item.listingStatus && item.ownerId === currentUser.id) {
          const statusLabel =
            item.listingStatus === 'approved'
              ? 'approuvée'
              : item.listingStatus === 'rejected'
              ? 'refusée'
              : item.listingStatus === 'archived'
              ? 'archivée'
              : 'en attente';
          notifyLocal('Annonce mise à jour', `Votre annonce "${item.title}" est ${statusLabel}.`);
        }
      });
    }
    setProperties(mapped);
    listingStatusRef.current = mapped.reduce<Record<string, ListingStatus | undefined>>(
      (acc, item) => {
        acc[item.id] = item.listingStatus;
        return acc;
      },
      listingStatusRef.current ?? {}
    );
    setNeighborhoods(prev => {
      const next = normalizeNeighborhoods(mapped.map(property => property.neighborhood ?? property.location));
      const merged = new Map<string, string>();
      [...prev, ...next].forEach(name => {
        const key = name.toLowerCase();
        if (!merged.has(key)) merged.set(key, name);
      });
      return Array.from(merged.values());
    });
  }, [currentUser, notifyLocal]);

  const loadFavoritesFromSupabase = useCallback(async () => {
    if (!currentUser) return;
    const { data, error } = await supabase
      .from('favorites')
      .select('property_id')
      .eq('user_id', currentUser.id);
    if (error) throw error;
    if (data) {
      setFavorites(data.map(row => row.property_id));
    }
  }, [currentUser]);

  const loadMessagesFromSupabase = useCallback(async () => {
    if (!currentUser) return;
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
      .order('created_at', { ascending: true });
    if (error) throw error;
    if (data) {
      const mapped = data.map(mapMessageRow);
      setMessages(mapped);
      setChats(buildChatsFromMessages(mapped));
    }
  }, [currentUser]);

  const loadReviewsFromSupabase = useCallback(async () => {
    const { data, error } = await supabase
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    setReviews((data ?? []).map(mapReviewRow));
  }, []);

  const loadReportsFromSupabase = useCallback(async () => {
    if (!currentUser) {
      setReports([]);
      return;
    }
    const { data, error } = await supabase
      .from('property_reports')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    setReports((data ?? []).map(mapReportRow));
  }, [currentUser]);

  const loadBusinessFeaturesFromSupabase = useCallback(async () => {
    const requestId = ++businessDataRequestRef.current;
    if (!currentUser) {
      setAgentProfiles([]);
      setSearchAlerts([]);
      setPremiumListings([]);
      setCommissionRules([]);
      setTransactions([]);
      setDocuments([]);
      return;
    }
    setAgentProfiles([]);
    setSearchAlerts([]);
    setPremiumListings([]);
    setCommissionRules([]);
    setTransactions([]);
    setDocuments([]);

    const [
      agentProfilesResult,
      searchAlertsResult,
      premiumListingsResult,
      commissionRulesResult,
      transactionsResult,
      documentsResult,
    ] = await Promise.all([
      supabase.from('agent_profiles').select('*'),
      supabase.from('search_alerts').select('*').order('created_at', { ascending: false }),
      supabase.from('premium_listings').select('*'),
      supabase.from('commission_rules').select('*').order('created_at', { ascending: false }),
      supabase.from('property_transactions').select('*').order('created_at', { ascending: false }),
      supabase.from('property_documents').select('*').order('uploaded_at', { ascending: false }),
    ]);
    if (requestId !== businessDataRequestRef.current) return;

    const queryError = [
      agentProfilesResult.error,
      searchAlertsResult.error,
      premiumListingsResult.error,
      commissionRulesResult.error,
      transactionsResult.error,
      documentsResult.error,
    ].find(Boolean);
    if (queryError) throw queryError;

    setAgentProfiles((agentProfilesResult.data ?? []).map((row: AgentProfileRow) => mapAgentProfileRow(row)));
    setSearchAlerts((searchAlertsResult.data ?? []).map((row: SearchAlertRow) => mapSearchAlertRow(row)));
    setPremiumListings((premiumListingsResult.data ?? []).map((row: PremiumListingRow) => mapPremiumListingRow(row)));
    setCommissionRules((commissionRulesResult.data ?? []).map((row: CommissionRuleRow) => mapCommissionRuleRow(row)));
    setTransactions((transactionsResult.data ?? []).map((row: TransactionRow) => mapTransactionRow(row)));
    setDocuments((documentsResult.data ?? []).map((row: PropertyDocumentRow) => mapPropertyDocumentRow(row)));
  }, [currentUser]);

  const loadAdminOperationalData = useCallback(async () => {
    if (!currentUser || (currentUser.isAdmin !== true && currentUser.role !== 'ADMIN')) {
      throw new Error('Administrator access is required to load admin data.');
    }
    if (adminOperationalDataUserRef.current === currentUser.id) return;
    if (adminOperationalDataRequestRef.current) {
      return adminOperationalDataRequestRef.current;
    }
    if (adminOperationalDataUserRef.current) {
      setClients([]);
      setContracts([]);
      setPayments([]);
      setTenantDocuments([]);
      adminOperationalDataUserRef.current = null;
    }

    const requestId = ++adminOperationalDataRequestIdRef.current;
    const tasks: Promise<void>[] = [
      (async () => {
        const { data, error } = await supabase.from('tenants').select('*');
        if (error) throw error;
        if (requestId !== adminOperationalDataRequestIdRef.current) return;
        setClients((data ?? []).map(tenant => ({
          id: tenant.id,
          name: tenant.full_name ?? '',
          email: tenant.email ?? '',
          phone: tenant.phone ?? '',
          createdAt: tenant.created_at ?? new Date().toISOString(),
        })));
      })(),
      (async () => {
        const { data, error } = await supabase
          .from('contracts')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw error;
        if (requestId !== adminOperationalDataRequestIdRef.current) return;
        setContracts((data ?? []).map(contract => ({
          id: contract.id,
          propertyId: contract.property_id,
          tenantId: contract.tenant_id,
          startDate: contract.start_date,
          endDate: contract.end_date,
          rentAmount: Number(contract.rent_amount ?? 0),
          status: contract.status,
          createdAt: contract.created_at ?? new Date().toISOString(),
        })));
      })(),
      (async () => {
        const { data, error } = await supabase
          .from('payments')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw error;
        if (requestId !== adminOperationalDataRequestIdRef.current) return;
        setPayments((data ?? []).map(payment => ({
          id: payment.id,
          contractId: payment.contract_id,
          amount: Number(payment.amount ?? 0),
          paidAt: payment.paid_at,
          method: payment.method,
          status: payment.status,
          createdAt: payment.created_at ?? new Date().toISOString(),
        })));
      })(),
      (async () => {
        const { data, error } = await supabase
          .from('tenant_documents')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) throw error;
        if (requestId !== adminOperationalDataRequestIdRef.current) return;
        setTenantDocuments((data ?? []).map(document => ({
          id: document.id,
          tenantId: document.tenant_id,
          type: document.type,
          url: document.url,
          createdAt: document.created_at ?? new Date().toISOString(),
        })));
      })(),
    ];

    const request = (async () => {
      const results = await Promise.allSettled(tasks);
      if (requestId !== adminOperationalDataRequestIdRef.current) return;
      const firstFailure = results.find(
        (result): result is PromiseRejectedResult => result.status === 'rejected'
      );
      if (firstFailure) {
        results.forEach(result => {
          if (result.status === 'rejected') {
            logger.warn('Admin operational data could not be loaded.', result.reason);
          }
        });
        throw firstFailure.reason;
      }
      adminOperationalDataUserRef.current = currentUser.id;
    })();
    adminOperationalDataRequestRef.current = request;
    try {
      await request;
    } finally {
      if (adminOperationalDataRequestRef.current === request) {
        adminOperationalDataRequestRef.current = null;
      }
    }
  }, [currentUser]);

  const loadAgentAnalyticsData = useCallback(async (): Promise<AgentAnalyticsData> => {
    if (!currentUser || !canLoadAgentAnalytics(currentUser)) {
      throw new Error('Agent access is required to load listing analytics.');
    }
    const repository: AgentAnalyticsRepository = {
      listOwnedProperties: async (ownerId, from, to) => {
        const { data, error } = await supabase.from('properties')
          .select('id,owner_id,title,type,status,listing_status,created_at')
          .eq('owner_id', ownerId).order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
      listReceivedMessagePropertyIds: async (userId, propertyIds, from, to) => {
        const { data, error } = await supabase.from('messages').select('property_id')
          .eq('receiver_id', userId).in('property_id', propertyIds).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return (data ?? []).flatMap(row => row.property_id ? [row.property_id] : []);
      },
    };
    return loadAgentAnalyticsRows(repository, currentUser.id);
  }, [currentUser]);

  const loadAdminAnalyticsData = useCallback(async (): Promise<AdminAnalyticsData> => {
    if (!currentUser || !canLoadAdminAnalytics(currentUser)) {
      throw new Error('Administrator access is required to load global analytics.');
    }
    const repository: AdminAnalyticsRepository = {
      listAdminProperties: async (from, to) => {
        const { data, error } = await supabase.from('properties').select('id,type,price,location,status,listing_status,created_at')
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
      listAdminProfileRoles: async (from, to) => {
        const { data, error } = await supabase.from('profiles').select('role').order('role').order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
      listAdminReportSummaries: async (from, to) => {
        const { data, error } = await supabase.from('property_reports').select('status,created_at')
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
    };
    return loadAdminAnalyticsRows(repository);
  }, [currentUser]);

  const loadAgentSmartTrustData = useCallback(async () => {
    if (!currentUser || !canLoadAgentSmartTrust(currentUser)) {
      throw new Error('Agent access is required to load listing trust checks.');
    }
    const repository: AgentSmartTrustRepository = {
      listOwnedProperties: async (ownerId, from, to) => {
        const { data, error } = await supabase.from('properties')
          .select('id,owner_id,title,description,type,price,location,neighborhood,area,bedrooms,bathrooms,amenities,status,listing_status,created_at,updated_at,property_images(url)')
          .eq('owner_id', ownerId).order('updated_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return (data ?? []) as SmartTrustPropertyRow[];
      },
    };
    return loadAgentSmartTrustRows(repository, currentUser);
  }, [currentUser]);

  const loadAdminSmartTrustData = useCallback(async () => {
    if (!currentUser || !canLoadAdminSmartTrust(currentUser)) {
      throw new Error('Administrator access is required to load global trust checks.');
    }
    const repository: AdminSmartTrustRepository = {
      listAdminProperties: async (from, to) => {
        const { data, error } = await supabase.from('properties')
          .select('id,title,description,type,price,location,neighborhood,area,bedrooms,bathrooms,amenities,status,listing_status,created_at,updated_at,property_images(url)')
          .order('updated_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return (data ?? []) as SmartTrustPropertyRow[];
      },
      listAdminReports: async (from, to) => {
        const { data, error } = await supabase.from('property_reports')
          .select('id,property_id,reason,message,status,created_at')
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
      listSmartTrustReviews: async (from, to) => {
        const { data, error } = await supabase.from('activity_logs')
          .select('id,action,entity,entity_id,actor_id,actor_name,created_at')
          .like('action', 'smart_trust_%').in('entity', ['property', 'property_report'])
          .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, to);
        if (error) throw error;
        return data ?? [];
      },
    };
    return loadAdminSmartTrustRows(repository, currentUser);
  }, [currentUser]);

  const reviewSmartTrustProperty = useCallback(async (
    propertyId: string,
    decision: 'verified' | 'rejected' | 'review',
  ) => {
    if (!currentUser || !canLoadAdminSmartTrust(currentUser)) throw new Error('Administrator access is required.');
    const { error } = await supabase.from('activity_logs').insert({
      action: `smart_trust_${decision}`,
      entity: 'property',
      entity_id: propertyId,
      actor_id: currentUser.id,
      actor_name: [currentUser.name, currentUser.email].filter(Boolean).join(' — ') || null,
    });
    if (error) throw error;
  }, [currentUser]);

  const reviewSmartTrustReport = useCallback(async (
    reportId: string,
    decision: 'confirmed' | 'rejected',
  ) => {
    if (!currentUser || !canLoadAdminSmartTrust(currentUser)) throw new Error('Administrator access is required.');
    const { error: reportError } = await supabase.from('property_reports')
      .update({ status: 'RESOLVED' }).eq('id', reportId);
    if (reportError) throw reportError;
    setReports(previous => previous.map(report => report.id === reportId ? { ...report, status: 'RESOLVED' } : report));
    const { error: logError } = await supabase.from('activity_logs').insert({
      action: `smart_trust_report_${decision}`,
      entity: 'property_report',
      entity_id: reportId,
      actor_id: currentUser.id,
      actor_name: [currentUser.name, currentUser.email].filter(Boolean).join(' — ') || null,
    });
    if (logError) throw logError;
  }, [currentUser]);

    const fetchData = useCallback(async () => {
      if (!hydrated) return;
      setSyncLoading(true);
      const adminAccountId = currentUser && (
        currentUser.isAdmin === true || currentUser.role === 'ADMIN'
      )
        ? currentUser.id
        : null;
      if (adminOperationalDataAccountRef.current !== adminAccountId) {
        adminOperationalDataAccountRef.current = adminAccountId;
        adminOperationalDataRequestIdRef.current += 1;
        adminOperationalDataRequestRef.current = null;
        adminOperationalDataUserRef.current = null;
        setClients([]);
        setContracts([]);
        setPayments([]);
        setTenantDocuments([]);
      }
      setSyncError(null);
      try {
        if (!isSupabaseConfigured) {
          throw new Error(
            'Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.'
          );
        }
        // Listings are the only required shared data. Neighbourhoods can be
        // inferred from listings if that optional table is unavailable.
        const coreTasks: Promise<void>[] = [reloadProperties()];
        const optionalTasks: Promise<void>[] = [
          (async () => {
            const { data, error } = await supabase
              .from('neighborhoods')
              .select('name')
              .order('name', { ascending: true });
            if (error) throw error;
            const names = normalizeNeighborhoods((data ?? []).map(row => row.name));
            if (names.length > 0) {
              setNeighborhoods(previous => {
                const merged = new Map(previous.map(name => [name.toLowerCase(), name]));
                names.forEach(name => merged.set(name.toLowerCase(), name));
                return Array.from(merged.values());
              });
            }
          })(),
          loadReviewsFromSupabase(),
          loadReportsFromSupabase(),
          loadBusinessFeaturesFromSupabase(),
        ];

        if (currentUser) {
          optionalTasks.push(
            loadFavoritesFromSupabase(),
            loadMessagesFromSupabase(),
            loadNotificationsFromSupabase(currentUser.id)
          );
        }

        if (currentUser?.isAdmin !== true && currentUser?.role !== 'ADMIN') {
          adminOperationalDataUserRef.current = null;
          setClients([]);
          setContracts([]);
          setPayments([]);
          setTenantDocuments([]);
        }

        await runInitialHomeDataTasks(
          coreTasks,
          optionalTasks,
          error => logger.warn('Optional Supabase module could not be loaded.', error)
        );
      } catch (error) {
        logger.error('Failed to fetch from Supabase', error);
        setSyncError(isSupabaseConfigured ? 'request' : 'configuration');
      } finally {
        setSyncLoading(false);
      }
    }, [
      hydrated,
      reloadProperties,
      loadReviewsFromSupabase,
      loadReportsFromSupabase,
      loadBusinessFeaturesFromSupabase,
      currentUser,
      loadFavoritesFromSupabase,
      loadMessagesFromSupabase,
      loadNotificationsFromSupabase,
    ]);

    const retrySync = useCallback(() => {
      fetchData();
    }, [fetchData]);

    // Fetch data from Supabase
    useEffect(() => {
      if (!hydrated) return;
      let active = true;
      queueMicrotask(() => {
        if (active) void fetchData();
      });
      return () => {
        active = false;
      };
    }, [fetchData, hydrated]);

    // Realtime sync for properties + images
    useEffect(() => {
      if (!hydrated) return;
      const debounceRef = { current: null as ReturnType<typeof setTimeout> | null };
      const scheduleReload = () => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        debounceRef.current = setTimeout(() => {
          reloadProperties();
        }, 400);
      };
      const channel = supabase
        .channel('properties-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'properties' }, scheduleReload)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'property_images' }, scheduleReload)
        .subscribe();
      return () => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        supabase.removeChannel(channel);
      };
    }, [hydrated, reloadProperties]);

    // Realtime sync for messages
    useEffect(() => {
      if (!hydrated || !currentUser) return;
      const channel = supabase
        .channel('messages-realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, payload => {
          const next = payload.new as { sender_id?: string; receiver_id?: string; content?: string } | null;
          if (!next) return;
          if (next.sender_id === currentUser.id || next.receiver_id === currentUser.id) {
            loadMessagesFromSupabase();
            if (next.receiver_id === currentUser.id && next.content) {
              notifyLocal('Nouveau message', next.content);
            }
          }
        })
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    }, [hydrated, currentUser, loadMessagesFromSupabase, notifyLocal]);

    // Keep the signed-in user's server notifications current without
    // exposing notifications addressed to another account.
    useEffect(() => {
      if (!hydrated || !currentUser) return;
      const channel = supabase
        .channel(`notifications-realtime-${currentUser.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${currentUser.id}` },
          payload => {
            if (payload.eventType === 'DELETE') {
              const deletedId = (payload.old as { id?: string } | null)?.id;
              if (deletedId) {
                remoteNotificationIdsRef.current.delete(deletedId);
                setNotifications(previous => previous.filter(item => item.id !== deletedId));
              }
              return;
            }

            const row = payload.new as {
              id?: string;
              title?: string;
              body?: string;
              read?: boolean;
              created_at?: string;
              user_id?: string;
            } | null;
            if (!row?.id || row.user_id !== currentUser.id || !row.title || !row.body) return;
            const notification: AppNotification = {
              id: row.id,
              userId: currentUser.id,
              title: row.title,
              body: row.body,
              createdAt: row.created_at ?? new Date().toISOString(),
              read: Boolean(row.read),
            };
            remoteNotificationIdsRef.current.add(notification.id);
            setNotifications(previous => [
              notification,
              ...previous.filter(item => item.id !== notification.id),
            ].slice(0, 50));
          }
        )
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    }, [hydrated, currentUser]);

    // Notify the current account when an administrator changes its role or
    // agent approval status.
    useEffect(() => {
      if (!hydrated || !currentUser) return;
      const channel = supabase
        .channel(`profile-status-${currentUser.id}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${currentUser.id}` },
          payload => {
            const next = payload.new as {
              role?: User['role'];
              account_status?: User['accountStatus'];
              agent_status?: User['agentStatus'];
              agent_rejection_reason?: string | null;
            } | null;
            const previous = payload.old as { role?: User['role']; agent_status?: User['agentStatus'] } | null;
            if (!next) return;

            if (next.account_status === 'suspended') {
              setCurrentUser(null);
              if (suspendedAccountNotice.current !== currentUser.id) {
                suspendedAccountNotice.current = currentUser.id;
                Alert.alert(
                  language === 'en' ? 'Account suspended' : 'Compte suspendu',
                  language === 'en'
                    ? 'An administrator has suspended this account. Contact support for assistance.'
                    : 'Un administrateur a suspendu ce compte. Contactez le support pour obtenir de l’aide.'
                );
              }
              void supabase.auth.signOut().then(({ error }) => {
                if (error) logger.error('Unable to sign out suspended account.', error.message);
              });
              return;
            }

            setCurrentUser(prev => prev ? {
              ...prev,
              role: next.role ?? prev.role,
              isAdmin: (next.role ?? prev.role) === 'ADMIN',
              accountStatus: next.account_status ?? prev.accountStatus,
              agentStatus: next.agent_status ?? prev.agentStatus,
              agentRejectionReason: next.agent_rejection_reason ?? prev.agentRejectionReason,
            } : prev);

            if (next.agent_status === 'approved' && previous?.agent_status !== 'approved') {
              void notifyLocal('Demande agent approuvée', 'Votre compte agent est maintenant actif.');
            } else if (next.agent_status === 'rejected' && previous?.agent_status !== 'rejected') {
              void notifyLocal('Demande agent refusée', 'Votre demande agent a été refusée.');
            }
          }
        )
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    }, [hydrated, currentUser, language, notifyLocal]);

  const setFilters = (updates: Partial<SearchFilters>) => {
    setFiltersState(prev => ({ ...prev, ...updates }));
  };

  const resetFilters = () => {
    setFiltersState(DEFAULT_FILTERS);
  };

  const omitUnsupportedPropertyColumns = useCallback((payload: Record<string, any>) => {
    const next = { ...payload };
    unsupportedPropertyColumnsRef.current.forEach(column => {
      delete next[column];
    });
    return next;
  }, []);

  const toDbPropertyPayload = useCallback((
    propertyData: Omit<Property, 'id' | 'createdAt' | 'updatedAt'>,
    ownerId?: string
  ) => {
    const submittedAt = new Date().toISOString();
    const listingStatus = getInitialListingStatus(
      propertyData.listingStatus,
      isDirectPublishingEnabled(currentUser)
    );
    const contactName = propertyData.client?.name?.trim() || currentUser?.name?.trim() || null;
    const contactPhone = propertyData.client?.phone?.trim() || currentUser?.phone?.trim() || null;
    const contactEmail = propertyData.client?.email?.trim() || currentUser?.email?.trim() || null;

    return omitUnsupportedPropertyColumns({
      title: propertyData.title,
      type: propertyData.type,
      price: propertyData.price,
      location: propertyData.location,
      neighborhood: propertyData.neighborhood ?? null,
      description: propertyData.description ?? null,
      status: propertyData.status,
      listing_status: listingStatus,
      submitted_at: submittedAt,
      approved_at: listingStatus === 'approved' ? submittedAt : null,
      published_at: listingStatus === 'approved' ? submittedAt : null,
      owner_id: ownerId ?? currentUser?.id ?? null,
      featured: propertyData.featured ?? false,
      area: propertyData.area ?? null,
      bedrooms: propertyData.bedrooms ?? null,
      bathrooms: propertyData.bathrooms ?? null,
      amenities: propertyData.amenities ?? [],
      client_id: propertyData.clientId || ownerId || currentUser?.id || null,
      contact_name: contactName,
      contact_phone: contactPhone,
      contact_email: contactEmail,
    });
  }, [currentUser, omitUnsupportedPropertyColumns]);

  const toDbPropertyUpdates = useCallback((updates: Partial<Omit<Property, 'id' | 'createdAt'>>) => {
    const payload: Record<string, any> = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.type !== undefined) payload.type = updates.type;
    if (updates.price !== undefined) payload.price = updates.price;
    if (updates.location !== undefined) payload.location = updates.location;
    if (updates.neighborhood !== undefined) payload.neighborhood = updates.neighborhood ?? null;
    if (updates.description !== undefined) payload.description = updates.description ?? null;
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.listingStatus !== undefined) payload.listing_status = updates.listingStatus ?? null;
    if (updates.listingStatus !== undefined) {
      const isApproved = updates.listingStatus === 'approved';
      const now = isApproved ? new Date().toISOString() : null;
      payload.approved_at = now;
      payload.published_at = now;
    }
    if (updates.rejectionReason !== undefined) payload.rejection_reason = updates.rejectionReason ?? null;
    if (updates.area !== undefined) payload.area = updates.area ?? null;
    if (updates.bedrooms !== undefined) payload.bedrooms = updates.bedrooms ?? null;
    if (updates.bathrooms !== undefined) payload.bathrooms = updates.bathrooms ?? null;
    if (updates.amenities !== undefined) payload.amenities = updates.amenities ?? [];
    if (updates.featured !== undefined) payload.featured = updates.featured;
    if (updates.expiresAt !== undefined) payload.expires_at = updates.expiresAt ?? null;
    if (updates.clientId !== undefined) payload.client_id = updates.clientId || null;
    if (updates.contactName !== undefined) payload.contact_name = updates.contactName ?? null;
    if (updates.contactPhone !== undefined) payload.contact_phone = updates.contactPhone ?? null;
    if (updates.contactEmail !== undefined) payload.contact_email = updates.contactEmail ?? null;
    return omitUnsupportedPropertyColumns(payload);
  }, [omitUnsupportedPropertyColumns]);

  const uploadPropertyImages = useCallback(
    async (propertyId: string, uris: string[], ownerId?: string): Promise<string[]> => {
      if (uris.length > PROPERTY_IMAGE_MAX_COUNT) {
        throw new Error(`Maximum ${PROPERTY_IMAGE_MAX_COUNT} photos par bien.`);
      }
      const localImageCount = uris.filter(uri => !uri.startsWith('http')).length;
      const maxImageBytes = Math.min(
        PROPERTY_IMAGE_MAX_BYTES,
        Math.floor(PROPERTY_IMAGE_MAX_TOTAL_BYTES / Math.max(localImageCount, 1))
      );
      const resolvedOwnerId = ownerId ?? (await resolveAuthUserId());
      if (!resolvedOwnerId) {
        throw new Error('User not logged in');
      }

      const ensureFileUri = async (rawUri: string) => {
        if (rawUri.startsWith('file://')) return rawUri;
        if (rawUri.startsWith('content://')) {
          const extMatch = rawUri.split('.').pop();
          const ext = extMatch && extMatch.length <= 5 ? extMatch.toLowerCase() : 'jpg';
          const target = `${FileSystem.cacheDirectory}upload-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2)}.${ext}`;
          await FileSystem.copyAsync({ from: rawUri, to: target });
          return target;
        }
        return rawUri;
      };
      const getWebImageBlob = async (uri: string) => {
        const response = await fetch(uri);
        if (!response.ok) {
          throw new Error('Une photo sélectionnée est introuvable.');
        }
        return response.blob();
      };
      const cleanupOptimizedImage = async (uri: string) => {
        if (Platform.OS === 'web') {
          if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
          return;
        }
        await FileSystem.deleteAsync(uri, { idempotent: true });
      };

      const uploaded: string[] = [];
      const uploadedStoragePaths: string[] = [];
      const insertedImageUrls: string[] = [];
      const failures: string[] = [];
      for (const rawUri of uris) {
        if (!rawUri) continue;
        if (rawUri.startsWith('http')) {
          const { error: insertError } = await supabase
            .from('property_images')
            .insert({ property_id: propertyId, url: rawUri });
          if (insertError) {
            logger.warn('Insert existing property image failed', {
              error: insertError.message,
              propertyId,
              url: rawUri,
            });
            failures.push(insertError.message);
          } else {
            uploaded.push(rawUri);
            insertedImageUrls.push(rawUri);
          }
          continue;
        }
        let sourceUriToDelete: string | null = null;
        try {
          const uri = await ensureFileUri(rawUri);
          if (rawUri.startsWith('content://')) sourceUriToDelete = uri;
          if (Platform.OS === 'web') {
            const sourceBlob = await getWebImageBlob(uri);
            if (!sourceBlob.size) {
              failures.push('Une photo sélectionnée est introuvable.');
              continue;
            }
          } else {
            const info = await FileSystem.getInfoAsync(uri);
            if (!info.exists) {
              failures.push('Une photo sélectionnée est introuvable sur le téléphone.');
              continue;
            }
          }
          const dimensions = await new Promise<{ width: number; height: number } | null>(resolve => {
            Image.getSize(uri, (width, height) => resolve({ width, height }), () => resolve(null));
          });
          const compressionAttempts = [
            { maxDimension: 1600, compress: 0.72 },
            { maxDimension: 1400, compress: 0.64 },
            { maxDimension: 1200, compress: 0.56 },
            { maxDimension: 1100, compress: 0.5 },
            { maxDimension: 1000, compress: 0.44 },
            { maxDimension: 900, compress: 0.38 },
            { maxDimension: 800, compress: 0.33 },
            { maxDimension: 720, compress: 0.29 },
          ];
          let uploadUri: string | null = null;
          let uploadBlob: Blob | null = null;
          for (const attempt of compressionAttempts) {
            const resizeAction = dimensions && Math.max(dimensions.width, dimensions.height) > attempt.maxDimension
              ? [{
                  resize: dimensions.width >= dimensions.height
                    ? { width: attempt.maxDimension }
                    : { height: attempt.maxDimension },
                }]
              : [];
            const optimized = await ImageManipulator.manipulateAsync(uri, resizeAction, {
              compress: attempt.compress,
              format: ImageManipulator.SaveFormat.JPEG,
            });
            let optimizedSize: number;
            if (Platform.OS === 'web') {
              const optimizedBlob = await getWebImageBlob(optimized.uri);
              optimizedSize = optimizedBlob.size;
              if (optimizedSize <= maxImageBytes) {
                uploadUri = optimized.uri;
                uploadBlob = optimizedBlob;
                break;
              }
            } else {
              const optimizedInfo = await FileSystem.getInfoAsync(optimized.uri);
              optimizedSize = 'size' in optimizedInfo && typeof optimizedInfo.size === 'number'
                ? optimizedInfo.size
                : Number.POSITIVE_INFINITY;
              if (optimizedSize <= maxImageBytes) {
                uploadUri = optimized.uri;
                break;
              }
            }
            await cleanupOptimizedImage(optimized.uri);
          }
          if (!uploadUri) {
            throw new Error(
              'Impossible de réduire cette photo sous 200 Ko. Choisissez une autre photo.'
            );
          }

          const contentType = 'image/jpeg';
          let uploadOk = false;
          let lastUploadFailure = '';
          let successfulPath = '';
          const attemptedPaths: string[] = [];
          for (let attempt = 1; attempt <= 2; attempt += 1) {
            const path = `${resolvedOwnerId}/${propertyId}/${Date.now()}-${Math.random()
              .toString(36)
              .slice(2)}.jpg`;
            let signed: { signedUrl: string; token: string; path: string } | null = null;
            let signedError: { message: string } | null = null;
            try {
              const result = await supabase
                .storage
                .from('property-images')
                .createSignedUploadUrl(path);
              signed = result.data;
              signedError = result.error;
            } catch (error) {
              lastUploadFailure = error instanceof Error
                ? error.message
                : 'Impossible de préparer l’envoi d’une photo.';
              logger.warn('Signed upload URL exception', { error, path, propertyId });
              break;
            }
            if (signedError || !signed?.signedUrl) {
              lastUploadFailure = signedError?.message ?? 'Impossible de préparer l’envoi d’une photo.';
              logger.warn('Signed upload URL error', {
                error: signedError?.message ?? signedError,
                path,
                propertyId,
              });
              break;
            }
            attemptedPaths.push(path);
            try {
              let uploadStatus = 200;
              let uploadBody = '';
              if (Platform.OS === 'web') {
                if (!uploadBlob) {
                  throw new Error('La photo préparée pour le site web est introuvable.');
                }
                const { error } = await supabase.storage
                  .from('property-images')
                  .uploadToSignedUrl(path, signed.token, uploadBlob, {
                    contentType,
                    cacheControl: '3600',
                  });
                if (error) {
                  if (typeof error.status !== 'number') throw error;
                  uploadStatus = error.status;
                  uploadBody = error.message;
                }
              } else {
                const uploadResult = await FileSystem.uploadAsync(signed.signedUrl, uploadUri, {
                  httpMethod: 'PUT',
                  uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
                  headers: {
                    'Content-Type': contentType,
                    'Cache-Control': '3600',
                  },
                });
                uploadStatus = uploadResult.status;
                uploadBody = uploadResult.body ?? '';
              }
              uploadOk = uploadStatus >= 200 && uploadStatus < 300;
              if (uploadOk) {
                successfulPath = path;
                break;
              }
              if (!uploadOk) {
                const responseBody = uploadBody.trim();
                lastUploadFailure = [
                  `Échec de l’envoi de la photo (HTTP ${uploadStatus}).`,
                  responseBody ? responseBody.slice(0, 300) : '',
                ].filter(Boolean).join(' ');
                logger.warn('Signed upload failed', {
                  attempt,
                  status: uploadStatus,
                  body: uploadBody,
                  path,
                  propertyId,
                });
                const retryableStatus =
                  uploadStatus === 408 ||
                  uploadStatus === 429 ||
                  uploadStatus >= 500;
                if (!retryableStatus) break;
              }
            } catch (uploadError) {
              lastUploadFailure = uploadError instanceof Error
                ? uploadError.message
                : 'La connexion a interrompu l’envoi de la photo.';
              logger.warn('Signed upload exception', {
                attempt,
                error: uploadError,
                path,
                propertyId,
              });
            }
            if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 800 * attempt));
          }

          uploadedStoragePaths.push(...(uploadOk ? [successfulPath] : attemptedPaths));
          try {
            await cleanupOptimizedImage(uploadUri);
          } catch (cleanupError) {
            logger.warn('Unable to remove the optimized temporary image.', cleanupError);
          }
          if (!uploadOk) {
            failures.push(lastUploadFailure || 'L’envoi d’une photo a échoué. Vérifiez votre connexion et réessayez.');
            continue;
          }

          const failedAttemptPaths = attemptedPaths.filter(path => path !== successfulPath);
          if (failedAttemptPaths.length) {
            const { error: cleanupError } = await supabase.storage
              .from('property-images')
              .remove(failedAttemptPaths);
            if (cleanupError) {
              logger.warn('Unable to clean up retried property image uploads.', cleanupError);
            }
          }
          const { data } = supabase.storage.from('property-images').getPublicUrl(successfulPath);
          if (data?.publicUrl) {
            const { error: insertError } = await supabase
              .from('property_images')
              .insert({ property_id: propertyId, url: data.publicUrl });
            if (insertError) {
              logger.warn('Insert property_image failed', {
                error: insertError.message ?? insertError,
                propertyId,
                url: data.publicUrl,
              });
              failures.push(insertError.message);
              continue;
            }
            uploaded.push(data.publicUrl);
            insertedImageUrls.push(data.publicUrl);
          } else {
            failures.push('Impossible de récupérer l’adresse d’une photo envoyée.');
          }
        } catch (err) {
          logger.warn('Upload image exception', {
            error: err,
            propertyId,
          });
          failures.push(err instanceof Error ? err.message : 'Une photo n’a pas pu être envoyée.');
        } finally {
          if (sourceUriToDelete) {
            try {
              await FileSystem.deleteAsync(sourceUriToDelete, { idempotent: true });
            } catch (cleanupError) {
              logger.warn('Unable to remove the temporary source image.', cleanupError);
            }
          }
        }
      }
      if (failures.length) {
        if (insertedImageUrls.length) {
          const { error: cleanupError } = await supabase
            .from('property_images')
            .delete()
            .eq('property_id', propertyId)
            .in('url', insertedImageUrls);
          if (cleanupError) {
            logger.warn('Unable to clean up partially saved property images.', cleanupError);
          }
        }
        if (uploadedStoragePaths.length) {
          const { error: cleanupError } = await supabase
            .storage
            .from('property-images')
            .remove(uploadedStoragePaths);
          if (cleanupError) {
            logger.warn('Unable to clean up partially uploaded property images.', cleanupError);
          }
        }
        throw new Error([...new Set(failures)].join('\n'));
      }
      return uploaded;
    },
    [resolveAuthUserId]
  );

  const addNeighborhood = useCallback(async (name: string) => {
    const cleaned = name.trim();
    if (!cleaned) return;
    const { error } = await supabase
      .from('neighborhoods')
      .upsert({ name: cleaned }, { onConflict: 'name' });
    if (error) throw error;
    setNeighborhoods(previous => {
      const exists = previous.some(item => item.toLowerCase() === cleaned.toLowerCase());
      return exists ? previous : [...previous, cleaned];
    });
  }, []);

      const addProperty = useCallback(async (propertyData: Omit<Property, 'id' | 'createdAt' | 'updatedAt'>): Promise<Property> => {
        const ownerId = await resolveAuthUserId();
        let payload = toDbPropertyPayload(propertyData, ownerId);
        let data: any = null;
        let error: any = null;

        while (true) {
          const result = await supabase
            .from('properties')
            .insert(payload)
            .select('*, property_images(url)')
            .single();
          data = result.data;
          error = result.error;
          if (!error) break;

          const missingColumn = extractMissingPropertiesColumn(error.message);
          if (!missingColumn || !(missingColumn in payload)) {
            throw error;
          }

          unsupportedPropertyColumnsRef.current.add(missingColumn);
          payload = omitUnsupportedPropertyColumns(payload);
        }

    const base = mapPropertyRow(data);
      let uploadedImages: string[] = [];
      try {
        uploadedImages = propertyData.images?.length
          ? await uploadPropertyImages(base.id, propertyData.images, ownerId)
          : [];
      } catch (uploadError) {
        const { error: cleanupError } = await supabase.from('properties').delete().eq('id', base.id);
        if (cleanupError) {
          logger.warn('Unable to remove property after image upload failed.', cleanupError);
        }
        throw uploadError;
      }
      if (propertyData.images?.length && uploadedImages.length === 0) {
        const { error: cleanupError } = await supabase.from('properties').delete().eq('id', base.id);
        if (cleanupError) {
          logger.warn('Unable to remove property without uploaded images.', cleanupError);
        }
        throw new Error("Aucune image n'a pu être envoyée. Réessayez.");
      }
    const next: Property = {
      ...base,
      images: uploadedImages.length ? uploadedImages : base.images,
      area: propertyData.area ?? base.area,
      bedrooms: propertyData.bedrooms ?? base.bedrooms,
      bathrooms: propertyData.bathrooms ?? base.bathrooms,
      amenities: propertyData.amenities ?? [],
      featured: propertyData.featured ?? false,
      clientId: propertyData.clientId ?? '',
      client: propertyData.client,
      contactName: propertyData.client?.name ?? base.contactName ?? null,
      contactPhone: propertyData.client?.phone ?? base.contactPhone ?? null,
      contactEmail: propertyData.client?.email ?? base.contactEmail ?? null,
    };

      setProperties(prev => dedupeProperties([next, ...prev]));
    void addNeighborhood(next.neighborhood ?? next.location).catch(error => {
      logger.warn('Unable to save the property neighborhood:', error);
    });
    return next;
    }, [
      addNeighborhood,
      resolveAuthUserId,
      toDbPropertyPayload,
      uploadPropertyImages,
      omitUnsupportedPropertyColumns,
    ]);

    const updateProperty = useCallback(async (id: string, updates: Partial<Omit<Property, 'id' | 'createdAt'>>) => {
    let payload = toDbPropertyUpdates(updates);
      let updatedProperty: { id: string } | null = null;
      while (true) {
        const result = await supabase
          .from('properties')
          .update(payload)
          .eq('id', id)
          .select('id')
          .maybeSingle();
        updatedProperty = result.data;
        if (!result.error) break;

        const missingColumn = extractMissingPropertiesColumn(result.error.message);
        if (!missingColumn || !(missingColumn in payload)) {
          throw result.error;
        }

      unsupportedPropertyColumnsRef.current.add(missingColumn);
      payload = omitUnsupportedPropertyColumns(payload);
    }
    if (!updatedProperty) {
      throw new Error('L’annonce n’a pas été modifiée. Vérifiez vos droits ou réessayez.');
    }
    setProperties(prev =>
      prev.map(p =>
        p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
      )
    );
    if (updates.neighborhood || updates.location) {
      void addNeighborhood((updates.neighborhood ?? updates.location) as string).catch(error => {
        logger.warn('Unable to save the property neighborhood:', error);
      });
    }
  }, [addNeighborhood, omitUnsupportedPropertyColumns, toDbPropertyUpdates]);

  const completeProperty = useCallback(async (id: string, completionType: PropertyCompletionType) => {
    const { data, error } = await supabase.rpc('complete_property_transaction', {
      p_property_id: id,
      p_outcome: completionType,
    });
    if (error) throw error;
    const lifecycle = Array.isArray(data) ? data[0] : data;
    const completedAt = lifecycle?.updated_at ?? new Date().toISOString();
    setProperties(prev =>
      prev.map(property =>
        property.id === id
          ? {
              ...property,
              status: 'occupied',
              soldAt: lifecycle?.sold_at ?? (completionType === 'sold' ? completedAt : null),
              rentedAt: lifecycle?.rented_at ?? (completionType === 'rented' ? completedAt : null),
              completionType,
              updatedAt: completedAt,
            }
          : property
      )
    );
  }, []);

  const updatePropertyStatus = useCallback(async (id: string, status: PropertyStatus) => {
    const { data, error } = await supabase.rpc('set_property_occupancy', {
      p_property_id: id,
      p_status: status,
    });
    if (error) throw error;
    const lifecycle = Array.isArray(data) ? data[0] : data;
    setProperties(prev =>
      prev.map(p =>
        p.id === id
          ? {
              ...p,
              status,
              soldAt: lifecycle?.sold_at ?? (status === 'occupied' ? p.soldAt : null),
              rentedAt: lifecycle?.rented_at ?? (status === 'occupied' ? p.rentedAt : null),
              completionType: status === 'available' ? null : p.completionType,
              updatedAt: new Date().toISOString(),
            }
          : p
      )
    );
  }, []);

  const markPropertySold = useCallback(async (id: string) => {
    await completeProperty(id, 'sold');
  }, [completeProperty]);

  const clearSoldStatus = useCallback(async (id: string) => {
    await updatePropertyStatus(id, 'available');
  }, [updatePropertyStatus]);

  const deleteProperty = useCallback(async (id: string) => {
    const { data: imageRows, error: imageQueryError } = await supabase
      .from('property_images')
      .select('url')
      .eq('property_id', id);
    if (imageQueryError) throw imageQueryError;

    const { error } = await supabase.from('properties').delete().eq('id', id);
    if (error) throw error;

    setProperties(prev => {
      const next = prev.filter(p => p.id !== id);
      setNeighborhoods(current => {
        const remaining = new Set(
          normalizeNeighborhoods(next.map(p => p.neighborhood ?? p.location)).map(name => name.toLowerCase())
        );
        return current.filter(n => remaining.has(n.toLowerCase()));
      });
      return next;
    });

    const imagePaths = getPropertyImageStoragePaths(
      (imageRows ?? []).map(image => image.url),
      supabaseUrl
    );
    for (const batch of chunkStoragePaths(imagePaths)) {
      const { error: storageError } = await supabase.storage.from('property-images').remove(batch);
      if (storageError) {
        throw new Error(`Bien supprimé, mais le nettoyage de ses images a échoué : ${storageError.message}`);
      }
    }
  }, []);

  const addClient = useCallback(async (clientData: Omit<Client, 'id' | 'createdAt'>): Promise<Client> => {
    const { data, error } = await supabase
      .from('tenants')
      .insert({
        full_name: clientData.name,
        phone: clientData.phone,
        email: clientData.email || null,
      })
      .select()
      .single();
    if (error) throw error;
    const client: Client = {
      id: data.id,
      name: data.full_name ?? clientData.name,
      email: data.email ?? clientData.email ?? '',
      phone: data.phone ?? clientData.phone ?? '',
      createdAt: data.created_at ?? new Date().toISOString(),
    };
    setClients(prev => [client, ...prev]);
    return client;
  }, []);

  const updateClient = useCallback(async (id: string, updates: Partial<Omit<Client, 'id' | 'createdAt'>>) => {
    const payload: Record<string, any> = {};
    if (updates.name !== undefined) payload.full_name = updates.name;
    if (updates.phone !== undefined) payload.phone = updates.phone;
    if (updates.email !== undefined) payload.email = updates.email || null;
    const { error } = await supabase.from('tenants').update(payload).eq('id', id);
    if (error) throw error;
    setClients(prev =>
      prev.map(c =>
        c.id === id ? { ...c, ...updates } : c
      )
    );
  }, []);

  const addContract = useCallback(async (data: Omit<Contract, 'id' | 'createdAt'>): Promise<Contract> => {
    const { data: row, error } = await supabase
      .from('contracts')
      .insert({
        property_id: data.propertyId,
        tenant_id: data.tenantId,
        start_date: data.startDate,
        end_date: data.endDate,
        rent_amount: data.rentAmount,
        status: data.status,
      })
      .select()
      .single();
    if (error) throw error;
    const contract: Contract = {
      id: row.id,
      propertyId: row.property_id,
      tenantId: row.tenant_id,
      startDate: row.start_date,
      endDate: row.end_date,
      rentAmount: Number(row.rent_amount ?? 0),
      status: row.status,
      createdAt: row.created_at ?? new Date().toISOString(),
    };
    setContracts(prev => [contract, ...prev]);
    return contract;
  }, []);

  const updateContract = useCallback(async (id: string, updates: Partial<Omit<Contract, 'id' | 'createdAt'>>) => {
    const payload: Record<string, any> = {};
    if (updates.propertyId !== undefined) payload.property_id = updates.propertyId;
    if (updates.tenantId !== undefined) payload.tenant_id = updates.tenantId;
    if (updates.startDate !== undefined) payload.start_date = updates.startDate;
    if (updates.endDate !== undefined) payload.end_date = updates.endDate;
    if (updates.rentAmount !== undefined) payload.rent_amount = updates.rentAmount;
    if (updates.status !== undefined) payload.status = updates.status;
    const { error } = await supabase.from('contracts').update(payload).eq('id', id);
    if (error) throw error;
    setContracts(prev =>
      prev.map(c => (c.id === id ? { ...c, ...updates } : c))
    );
  }, []);

  const updateContractStatus = useCallback(async (id: string, status: Contract['status']) => {
    const { error } = await supabase.from('contracts').update({ status }).eq('id', id);
    if (error) throw error;
    setContracts(prev => prev.map(c => (c.id === id ? { ...c, status } : c)));
  }, []);

  const addPayment = useCallback(async (data: Omit<Payment, 'id' | 'createdAt'>): Promise<Payment> => {
    const { data: row, error } = await supabase
      .from('payments')
      .insert({
        contract_id: data.contractId,
        amount: data.amount,
        paid_at: data.paidAt,
        method: data.method,
        status: data.status,
      })
      .select()
      .single();
    if (error) throw error;
    const payment: Payment = {
      id: row.id,
      contractId: row.contract_id,
      amount: Number(row.amount ?? 0),
      paidAt: row.paid_at,
      method: row.method,
      status: row.status,
      createdAt: row.created_at ?? new Date().toISOString(),
    };
    setPayments(prev => [payment, ...prev]);
    return payment;
  }, []);

  const updatePayment = useCallback(async (id: string, updates: Partial<Omit<Payment, 'id' | 'createdAt'>>) => {
    const payload: Record<string, any> = {};
    if (updates.contractId !== undefined) payload.contract_id = updates.contractId;
    if (updates.amount !== undefined) payload.amount = updates.amount;
    if (updates.paidAt !== undefined) payload.paid_at = updates.paidAt;
    if (updates.method !== undefined) payload.method = updates.method;
    if (updates.status !== undefined) payload.status = updates.status;
    const { error } = await supabase.from('payments').update(payload).eq('id', id);
    if (error) throw error;
    setPayments(prev =>
      prev.map(p => (p.id === id ? { ...p, ...updates } : p))
    );
  }, []);

  const updatePaymentStatus = useCallback(async (id: string, status: Payment['status']) => {
    const { error } = await supabase.from('payments').update({ status }).eq('id', id);
    if (error) throw error;
    setPayments(prev => prev.map(p => (p.id === id ? { ...p, status } : p)));
  }, []);

  const addTenantDocumentRecord = (doc: TenantDocument) => {
    setTenantDocuments(prev => [doc, ...prev]);
  };

  const updateNeighborhood = async (oldName: string, newName: string) => {
    const cleaned = newName.trim();
    if (!cleaned) return;
    const exists = neighborhoods.some(
      item => item.toLowerCase() === cleaned.toLowerCase()
    );
    if (exists && cleaned.toLowerCase() !== oldName.toLowerCase()) {
      throw new Error('Neighborhood already exists');
    }
    const { error: neighborhoodError } = await supabase
      .from('neighborhoods')
      .update({ name: cleaned })
      .eq('name', oldName);
    if (neighborhoodError) {
      throw neighborhoodError;
    }
    const { error: propertiesError } = await supabase
      .from('properties')
      .update({ neighborhood: cleaned })
      .eq('neighborhood', oldName);
    if (propertiesError) {
      throw propertiesError;
    }
    setNeighborhoods(prev =>
      prev.map(n => (n.toLowerCase() === oldName.toLowerCase() ? cleaned : n))
    );
    setProperties(prev =>
      prev.map(p =>
        (p.neighborhood ?? '').toLowerCase() === oldName.toLowerCase()
          ? { ...p, neighborhood: cleaned }
          : p
      )
    );
  };

  const removeNeighborhood = async (name: string) => {
    const usageCount = properties.filter(
      p => (p.neighborhood ?? '').toLowerCase() === name.toLowerCase()
    ).length;
    if (usageCount > 0) {
      throw new Error(`Neighborhood "${name}" is used by ${usageCount} property(ies).`);
    }
    const { error: propertiesError } = await supabase
      .from('properties')
      .update({ neighborhood: null })
      .eq('neighborhood', name);
    if (propertiesError) throw propertiesError;
    const { error: deleteError } = await supabase.from('neighborhoods').delete().eq('name', name);
    if (deleteError) throw deleteError;
    setNeighborhoods(prev => prev.filter(n => n.toLowerCase() !== name.toLowerCase()));
    setProperties(prev =>
      prev.map(p =>
        (p.neighborhood ?? '').toLowerCase() === name.toLowerCase()
          ? { ...p, neighborhood: null }
          : p
      )
    );
  };

  const addMyPropertyId = (id: string) => {
    setMyPropertyIds(prev => (prev.includes(id) ? prev : [id, ...prev]));
  };

  const toggleFavorite = async (id: string) => {
    const wasFavorite = favorites.includes(id);
    setFavorites(prev => wasFavorite ? prev.filter(x => x !== id) : [id, ...prev]);
    setPropertyStats(statsPrev => {
      const current = statsPrev[id] || { views: 0, contacts: 0, shares: 0, likes: 0 };
      const currentLikes = typeof current.likes === 'number' ? current.likes : 0;
      return {
        ...statsPrev,
        [id]: { ...current, likes: Math.max(0, currentLikes + (wasFavorite ? -1 : 1)) },
      };
    });
    try {
      if (currentUser?.id) {
        const result = wasFavorite
          ? await supabase.from('favorites').delete().match({ user_id: currentUser.id, property_id: id })
          : await supabase.from('favorites').insert({ user_id: currentUser.id, property_id: id });
        if (result.error) throw result.error;
      }
    } catch (error) {
      setFavorites(prev => wasFavorite ? [id, ...prev.filter(item => item !== id)] : prev.filter(item => item !== id));
      setPropertyStats(statsPrev => {
        const current = statsPrev[id] || { views: 0, contacts: 0, shares: 0, likes: 0 };
        return {
          ...statsPrev,
          [id]: {
            ...current,
            likes: Math.max(0, current.likes + (wasFavorite ? 1 : -1)),
          },
        };
      });
      throw error;
    }
  };

  const isFavorite = (id: string) => favorites.includes(id);

  const addSavedSearch = (data: Omit<SavedSearch, 'id' | 'createdAt' | 'userId'>) => {
    const saved: SavedSearch = {
      ...data,
      ...(currentUser ? { userId: currentUser.id } : {}),
      id: Date.now().toString(),
      createdAt: new Date().toISOString(),
    };
    setSavedSearches(prev => [saved, ...prev]);
  };

  const removeSavedSearch = (id: string) => {
    setSavedSearches(prev => prev.filter(s => s.id !== id));
  };

  const addSearchHistory = useCallback((query: string) => {
    const cleaned = query.trim();
    if (!cleaned) return;
    setSearchHistory(prev => {
      const next = [cleaned, ...prev.filter(item => item.toLowerCase() !== cleaned.toLowerCase())];
      return next.slice(0, 10);
    });
  }, []);

  const clearSearchHistory = () => {
    setSearchHistory([]);
  };

  const toggleNeighborhoodAlert = (name: string) => {
    setNeighborhoodAlerts(prev => {
      const exists = prev.some(n => n.toLowerCase() === name.toLowerCase());
      if (exists) {
        return prev.filter(n => n.toLowerCase() !== name.toLowerCase());
      }
      return [...prev, name];
    });
  };

  const setPrivacySetting = (key: 'hideContact' | 'hideListings', value: boolean) => {
    setPrivacySettings(prev => ({ ...prev, [key]: value }));
  };

  const registerUser = useCallback(async (data: { name: string; email: string; phone: string; password: string; wantsAgentAccess: boolean }) => {
    const email = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return { ok: false, code: 'invalid email' } as { ok: false; code: string };
    }
    const { data: authData, error } = await supabase.auth.signUp({
      email,
      password: data.password,
      options: {
        emailRedirectTo: getAuthCallbackUrl(),
        data: {
          name: data.name,
          phone: data.phone,
          wants_agent_access: data.wantsAgentAccess,
        }
      }
    });
    if (error) {
      return { ok: false, code: error.message } as { ok: false; code: string };
    }
    return { ok: true as const, confirmationRequired: !authData.session };
  }, []);

  const loginUser = useCallback(async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizedEmail)) {
      return { ok: false, code: 'invalid email' } as { ok: false; code: string };
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    if (error) {
      return { ok: false, code: error.message } as { ok: false; code: string };
    }
    return { ok: true } as { ok: true };
  }, []);

  const requestAgentAccess = useCallback(async () => {
    if (!currentUser) throw new Error('Une connexion est requise pour demander le statut agent.');
    if (currentUser.role === 'AGENT' || currentUser.role === 'ADMIN') return;
    if (currentUser.agentStatus === 'pending') return;

    const { error } = await supabase.rpc('request_agent_access');
    if (error) throw error;
    setCurrentUser(previous =>
      previous && previous.id === currentUser.id
        ? { ...previous, agentStatus: 'pending', agentRejectionReason: null }
        : previous
    );
  }, [currentUser]);

  const logoutUser = useCallback(async () => {
    const userId = currentUser?.id;
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    if (userId) {
      await Promise.all([
        AsyncStorage.removeItem(`imo:agent-analytics:${userId}`),
        AsyncStorage.removeItem(`imo:admin-analytics:${userId}`),
      ]);
    }
  }, [currentUser?.id]);

  const verifyUser = async (id: string, value: boolean) => {
    setUsers(prev => prev.map(u => (u.id === id ? { ...u, verified: value } : u)));
  };

  const reviewAgentRequest = async (id: string, approved: boolean, reason?: string) => {
    if (!currentUser?.isAdmin) throw new Error('Accès administrateur requis.');
    const updates = getAgentReviewUpdates(
      approved,
      reason,
      translate(language, 'agent_review_default_rejection_reason')
    );
    const { error } = await supabase.from('profiles').update(updates).eq('id', id);
    if (error) throw error;
    setUsers(prev => prev.map(user => (
      user.id === id
        ? { ...user, role: updates.role, agentStatus: updates.agent_status, agentRejectionReason: updates.agent_rejection_reason, verified: approved }
        : user
    )));
  };

  const updateUser = (id: string, updates: Partial<Pick<User, 'name' | 'email' | 'phone'>>) => {
    setUsers(prev =>
      prev.map(u => (u.id === id ? { ...u, ...updates } : u))
    );
  };

  const updateProfile = useCallback(async (updates: Partial<Pick<User, 'name' | 'phone'>> & { photoUri?: string }) => {
    if (!currentUser) throw new Error('User not logged in');

    const payload: Partial<Pick<User, 'name' | 'phone'>> = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    const metadataUpdates: Record<string, string> = {};
    if (updates.name !== undefined) metadataUpdates.name = updates.name.trim();
    if (updates.phone !== undefined) metadataUpdates.phone = updates.phone.trim();
    if (updates.photoUri !== undefined) {
      metadataUpdates.photo_url = updates.photoUri;
    }
    if (Object.keys(metadataUpdates).length > 0) {
      const { error } = await supabase.auth.updateUser({
        data: metadataUpdates,
      });
      if (error) throw error;
    }

    if (Object.keys(payload).length > 0) {
      const profilePayload: { full_name?: string; phone?: string } = {};
      if (payload.name !== undefined) profilePayload.full_name = payload.name;
      if (payload.phone !== undefined) profilePayload.phone = payload.phone;
      const { error } = await supabase.from('profiles')
        .update(profilePayload)
        .eq('id', currentUser.id);
      if (error) throw error;
    }

    setUsers(prev =>
      prev.map(u => (u.id === currentUser.id ? { ...u, ...payload } : u))
    );
    setCurrentUser(previous =>
      previous?.id === currentUser.id
        ? {
            ...previous,
            ...payload,
            ...(updates.photoUri !== undefined ? { avatarUrl: updates.photoUri } : {}),
          }
        : previous
    );
  }, [currentUser]);

  useEffect(() => {
    if (!hydrated) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;
    const timer = setTimeout(() => {
      addSearchHistory(trimmed);
    }, 700);
    return () => clearTimeout(timer);
  }, [searchQuery, hydrated, addSearchHistory]);

  useEffect(() => {
    if (!hydrated) return;
    const channel = supabase
      .channel('neighborhoods-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'neighborhoods' },
        payload => {
          if (payload.eventType === 'INSERT') {
            const name = (payload.new as { name?: string })?.name?.trim();
            if (!name) return;
            setNeighborhoods(prev => {
              const exists = prev.some(n => n.toLowerCase() === name.toLowerCase());
              return exists ? prev : [...prev, name];
            });
          } else if (payload.eventType === 'UPDATE') {
            const nextName = (payload.new as { name?: string })?.name?.trim();
            const oldName = (payload.old as { name?: string })?.name?.trim();
            if (!nextName) return;
            setNeighborhoods(prev => {
              const updated = prev.map(n =>
                oldName && n.toLowerCase() === oldName.toLowerCase() ? nextName : n
              );
              const exists = updated.some(n => n.toLowerCase() === nextName.toLowerCase());
              return exists ? updated : [...updated, nextName];
            });
          } else if (payload.eventType === 'DELETE') {
            const oldName = (payload.old as { name?: string })?.name?.trim();
            if (!oldName) return;
            setNeighborhoods(prev => prev.filter(n => n.toLowerCase() !== oldName.toLowerCase()));
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const urls = properties
      .flatMap(p => p.images || [])
      .filter(value => typeof value === 'string' && value.trim().length > 0 && value !== 'null')
      .slice(0, 24);
    urls.forEach(url => {
      Image.prefetch(url).catch(() => undefined);
    });
  }, [properties, hydrated]);

  const addReport = useCallback(async (data: { propertyId: string; reason: ReportReason; message: string }): Promise<Report> => {
    const reporterId = await resolveAuthUserId();
    const { data: row, error } = await supabase
      .from('property_reports')
      .insert({ property_id: data.propertyId, user_id: reporterId, reason: data.reason, message: data.message })
      .select()
      .single();
    if (error) throw error;
    const report = mapReportRow(row);
    setReports(prev => [report, ...prev.filter(item => item.id !== report.id)]);
    return report;
  }, [resolveAuthUserId]);

  const resolveReport = useCallback(async (id: string): Promise<void> => {
    const { error } = await supabase.from('property_reports').update({ status: 'RESOLVED' }).eq('id', id);
    if (error) throw error;
    setReports(prev => prev.map(report => (report.id === id ? { ...report, status: 'RESOLVED' } : report)));
  }, []);

  const bumpStat = useCallback((id: string, key: keyof PropertyStats) => {
    setPropertyStats(prev => {
      const current = prev[id] || { views: 0, contacts: 0, shares: 0, likes: 0 };
      const currentValue = typeof current[key] === 'number' ? current[key] : 0;
      return {
        ...prev,
        [id]: { ...current, [key]: currentValue + 1 },
      };
    });
  }, []);

  const trackPropertyView = useCallback((id: string) => {
    bumpStat(id, 'views');
    setRecentViewedIds(prev => {
      const next = [id, ...prev.filter(item => item !== id)];
      return next.slice(0, 10);
    });
  }, [bumpStat]);
  const trackContact = useCallback((id: string) => bumpStat(id, 'contacts'), [bumpStat]);
  const trackShare = useCallback((id: string) => bumpStat(id, 'shares'), [bumpStat]);

  const t = useCallback((key: TranslationKey) => translate(language, key), [language]);
  const tType = useCallback((type: PropertyType) => translateType(language, type), [language]);
  const tStatus = useCallback((status: PropertyStatus) => translateStatus(language, status), [language]);

  const replaceData = (data: { properties: Property[]; clients: Client[] }) => {
    setProperties(data.properties);
    setClients(data.clients);
    setNeighborhoods(normalizeNeighborhoods(data.properties.map(p => p.neighborhood ?? p.location)));
    setSelectedProperty(null);
  };

  const getFilteredProperties = (): Property[] => {
    return filterPropertiesBySearch(properties.filter(isPublicProperty), {
      type: filterType,
      filters,
      active: activeSearchCriteria,
      query: searchQuery,
    });
  };

    const getMyProperties = (): Property[] => {
      return currentUser?.id
        ? properties.filter(p => p.ownerId === currentUser.id)
        : properties.filter(p => myPropertyIds.includes(p.id));
    };

  // Enhanced features implementations

  // Messaging functions
  const sendMessage = useCallback(async (receiverId: string, content: string, propertyId?: string): Promise<{ message: Message; chatId: string }> => {
    if (!currentUser) throw new Error('User not logged in');

    // Client-side validation before sending
    const validation = validateMessageContent({ content });
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const participants = [currentUser.id, receiverId].sort();
    const chatId = getChatKey(participants, propertyId);
    const existingChat = chats.find(chat =>
      getChatKey(chat.participants, chat.propertyId) === chatId
    );
    const optimisticMessage: Message = {
      id: `pending-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      senderId: currentUser.id,
      receiverId,
      propertyId,
      content: validation.trimmedContent ?? content,
      timestamp: new Date().toISOString(),
      read: false,
      type: propertyId ? 'property_link' : 'text',
    };
    setMessages(prev => [...prev, optimisticMessage]);
    setChats(prev => {
      const currentChat = prev.find(chat =>
        getChatKey(chat.participants, chat.propertyId) === chatId
      );
      if (currentChat) {
        return prev.map(chat => getChatKey(chat.participants, chat.propertyId) === chatId
          ? {
              ...chat,
              id: chatId,
              lastMessage: optimisticMessage,
              updatedAt: optimisticMessage.timestamp,
              unreadCount: {
                ...chat.unreadCount,
                [receiverId]: (chat.unreadCount[receiverId] || 0) + 1,
              },
            }
          : chat
        );
      }
      const newChat: Chat = {
        id: chatId,
        participants,
        propertyId,
        lastMessage: optimisticMessage,
        updatedAt: optimisticMessage.timestamp,
        unreadCount: { [receiverId]: 1 },
      };
      return [...prev, newChat];
    });
    try {
      const { data, error } = await supabase
        .from('messages')
        .insert({
          sender_id: currentUser.id,
          receiver_id: receiverId,
          property_id: propertyId ?? null,
          content: validation.trimmedContent ?? content.trim(),
          read: false,
          type: propertyId ? 'property_link' : 'text',
        })
        .select()
        .single();
      if (error) throw error;

      const message = mapMessageRow(data);
      setMessages(prev => prev.map(item => item.id === optimisticMessage.id ? message : item));
      setChats(prev => prev.map(chat => {
        if (getChatKey(chat.participants, chat.propertyId) !== chatId) return chat;
        const isLatest = !chat.lastMessage ||
          new Date(message.timestamp).getTime() >= new Date(chat.lastMessage.timestamp).getTime();
        return {
          ...chat,
          id: chatId,
          ...(isLatest ? { lastMessage: message, updatedAt: message.timestamp } : {}),
        };
      }));
      return { message, chatId };
    } catch (error) {
      setMessages(prev => prev.filter(item => item.id !== optimisticMessage.id));
      setChats(prev => {
        const currentChat = prev.find(chat =>
          getChatKey(chat.participants, chat.propertyId) === chatId
        );
        if (!currentChat) return prev;

        const unreadCount = {
          ...currentChat.unreadCount,
          [receiverId]: Math.max(0, (currentChat.unreadCount[receiverId] ?? 0) - 1),
        };
        if (currentChat.lastMessage?.id !== optimisticMessage.id) {
          return prev.map(chat =>
            getChatKey(chat.participants, chat.propertyId) === chatId
              ? { ...chat, unreadCount }
              : chat
          );
        }

        if (!existingChat) {
          return prev.filter(chat =>
            getChatKey(chat.participants, chat.propertyId) !== chatId
          );
        }

        return prev.map(chat =>
          getChatKey(chat.participants, chat.propertyId) === chatId
            ? {
                ...chat,
                id: chatId,
                lastMessage: existingChat.lastMessage,
                updatedAt: existingChat.updatedAt,
                unreadCount,
              }
            : chat
        );
      });
      throw error;
    }
  }, [chats, currentUser]);

  const getChatMessages = useCallback((chatId: string): Message[] => {
    const chat = chats.find(c => c.id === chatId);
    if (!chat) return [];

    return messages.filter(m =>
      (
        (m.senderId === chat.participants[0] && m.receiverId === chat.participants[1]) ||
        (m.senderId === chat.participants[1] && m.receiverId === chat.participants[0])
      ) &&
      (m.propertyId ?? null) === (chat.propertyId ?? null)
    ).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }, [chats, messages]);

  const markMessagesAsRead = useCallback(async (chatId: string, userId: string) => {
    const chat = chats.find(c => c.id === chatId);
    const otherUserId = chat?.participants.find(id => id !== userId);
    if (!chat || !otherUserId || chat.unreadCount[userId] === 0) return;
    setChats(prev =>
      prev.map(item =>
        item.id === chatId
          ? { ...item, unreadCount: { ...item.unreadCount, [userId]: 0 } }
          : item
      )
    );
    try {
      let query = supabase
          .from('messages')
          .update({ read: true })
          .match({ receiver_id: userId, sender_id: otherUserId });
      query = chat.propertyId === undefined
          ? query.is('property_id', null)
          : query.eq('property_id', chat.propertyId);
      const { error } = await query;
      if (error) throw error;
      setMessages(prev => prev.map(message =>
        message.receiverId === userId &&
        message.senderId === otherUserId &&
        (message.propertyId ?? null) === (chat.propertyId ?? null)
          ? { ...message, read: true }
          : message
      ));
    } catch (error) {
      setChats(prev =>
          prev.map(item =>
            item.id === chatId
              ? {
                  ...item,
                  unreadCount: {
                    ...item.unreadCount,
                    [userId]: (item.unreadCount[userId] ?? 0) + (chat.unreadCount[userId] ?? 0),
                  },
                }
              : item
          )
      );
      throw error;
    }
  }, [chats]);

  // Review functions
  const addReview = useCallback(async (propertyId: string, rating: number, comment: string): Promise<Review> => {
    if (!currentUser) throw new Error('User not logged in');
    const { data, error } = await supabase
      .from('reviews')
      .insert({ property_id: propertyId, user_id: currentUser.id, rating, comment })
      .select()
      .single();
    if (error) throw error;
    const review = mapReviewRow(data);
    setReviews(prev => [review, ...prev.filter(item => item.id !== review.id)]);
    return review;
  }, [currentUser]);

  const setReviewVerified = useCallback(async (id: string, verified: boolean) => {
    const { error } = await supabase.from('reviews').update({ verified }).eq('id', id);
    if (error) throw error;
    setReviews(previous => previous.map(review =>
      review.id === id ? { ...review, verified } : review
    ));
  }, []);

  const getPropertyReviews = useCallback((propertyId: string): Review[] => {
    return reviews.filter(r => r.propertyId === propertyId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [reviews]);

  const getAverageRating = useCallback((propertyId: string): number => {
    const propertyReviews = getPropertyReviews(propertyId);
    if (propertyReviews.length === 0) return 0;
    const sum = propertyReviews.reduce((acc, review) => acc + review.rating, 0);
    return sum / propertyReviews.length;
  }, [getPropertyReviews]);

  // Agent profile functions
  const createAgentProfile = useCallback(async (
    data: Omit<AgentProfile, 'rating' | 'reviewCount' | 'totalSales' | 'totalCommission'>
  ) => {
    if (!currentUser) throw new Error('User not logged in');
    if (data.userId !== currentUser.id) throw new Error('Cannot create another user’s agent profile');
    const { data: row, error } = await supabase
      .from('agent_profiles')
      .insert({
        user_id: currentUser.id,
        bio: data.bio,
        specialties: data.specialties,
        experience: data.experience,
        license_number: data.licenseNumber ?? null,
        company: data.company ?? null,
        portfolio: data.portfolio,
      })
      .select('*')
      .single();
    if (error) throw error;
    const profile = mapAgentProfileRow(row as AgentProfileRow);
    setAgentProfiles(prev => [...prev.filter(item => item.userId !== profile.userId), profile]);
  }, [currentUser]);

  const updateAgentProfile = useCallback(async (userId: string, updates: Partial<AgentProfile>) => {
    if (!currentUser) throw new Error('User not logged in');
    if (userId !== currentUser.id) throw new Error('Cannot update another user’s agent profile');
    const payload = {
      ...(updates.bio !== undefined ? { bio: updates.bio } : {}),
      ...(updates.specialties !== undefined ? { specialties: updates.specialties } : {}),
      ...(updates.experience !== undefined ? { experience: updates.experience } : {}),
      ...(updates.licenseNumber !== undefined ? { license_number: updates.licenseNumber } : {}),
      ...(updates.company !== undefined ? { company: updates.company } : {}),
      ...(updates.portfolio !== undefined ? { portfolio: updates.portfolio } : {}),
    };
    if (Object.keys(payload).length === 0) return;
    const { data: row, error } = await supabase
      .from('agent_profiles')
      .update(payload)
      .eq('user_id', userId)
      .select('*')
      .single();
    if (error) throw error;
    const profile = mapAgentProfileRow(row as AgentProfileRow);
    setAgentProfiles(prev => prev.map(item => item.userId === userId ? profile : item));
  }, [currentUser]);

  const getAgentProfile = useCallback((userId: string): AgentProfile | null => {
    return agentProfiles.find(profile => profile.userId === userId) || null;
  }, [agentProfiles]);

  // Search alerts
  const createSearchAlert = useCallback(async (
    data: Omit<SearchAlert, 'id' | 'createdAt'>
  ): Promise<SearchAlert> => {
    if (!currentUser) throw new Error('User not logged in');
    const { data: row, error } = await supabase
      .from('search_alerts')
      .insert({
        user_id: currentUser.id,
        label: data.label,
        filters: data.filters,
        property_type: data.type,
        active: data.active,
        last_triggered: data.lastTriggered ?? null,
      })
      .select('*')
      .single();
    if (error) throw error;
    const alert = mapSearchAlertRow(row as SearchAlertRow);
    setSearchAlerts(prev => [alert, ...prev]);
    return alert;
  }, [currentUser]);

  const updateSearchAlert = useCallback(async (id: string, updates: Partial<SearchAlert>) => {
    if (!currentUser) throw new Error('User not logged in');
    const payload = {
      ...(updates.label !== undefined ? { label: updates.label } : {}),
      ...(updates.filters !== undefined ? { filters: updates.filters } : {}),
      ...(updates.type !== undefined ? { property_type: updates.type } : {}),
      ...(updates.active !== undefined ? { active: updates.active } : {}),
      ...(updates.lastTriggered !== undefined ? { last_triggered: updates.lastTriggered } : {}),
    };
    if (Object.keys(payload).length === 0) return;
    const { data: row, error } = await supabase
      .from('search_alerts')
      .update(payload)
      .eq('id', id)
      .eq('user_id', currentUser.id)
      .select('*')
      .single();
    if (error) throw error;
    const alert = mapSearchAlertRow(row as SearchAlertRow);
    setSearchAlerts(prev => prev.map(item => item.id === id ? alert : item));
  }, [currentUser]);

  const deleteSearchAlert = useCallback(async (id: string) => {
    if (!currentUser) throw new Error('User not logged in');
    const { error } = await supabase
      .from('search_alerts')
      .delete()
      .eq('id', id)
      .eq('user_id', currentUser.id);
    if (error) throw error;
    setSearchAlerts(prev => prev.filter(alert => alert.id !== id));
  }, [currentUser]);

  const checkSearchAlerts = useCallback(async (newProperty: Property) => {
    const matchingAlerts = searchAlerts.filter(alert =>
      alert.active &&
      (alert.type === 'ALL' || alert.type === newProperty.type) &&
      (alert.filters.minPrice === null || newProperty.price >= alert.filters.minPrice) &&
      (alert.filters.maxPrice === null || newProperty.price <= alert.filters.maxPrice) &&
      (alert.filters.minArea === null || (newProperty.area ?? 0) >= alert.filters.minArea)
    );
    if (matchingAlerts.length === 0) return;
    const lastTriggered = new Date().toISOString();
    const results = await Promise.all(matchingAlerts.map(async alert => {
      const { error } = await supabase
        .from('search_alerts')
        .update({ last_triggered: lastTriggered })
        .eq('id', alert.id)
        .select('id')
        .single();
      return { id: alert.id, error };
    }));
    const successfulIds = new Set(results.filter(result => !result.error).map(result => result.id));
    setSearchAlerts(prev => prev.map(alert =>
      successfulIds.has(alert.id) ? { ...alert, lastTriggered } : alert
    ));
    const failed = results.find(result => result.error);
    if (failed?.error) throw failed.error;
  }, [searchAlerts]);

  // Premium listings
  const createPremiumListing = useCallback(async (
    _propertyId: string,
    _plan: 'BASIC' | 'FEATURED' | 'PREMIUM'
  ): Promise<PremiumListing> => {
    throw new Error('Premium listings require a verified server-side payment');
  }, []);

  const getPremiumFeatures = useCallback((propertyId: string): string[] => {
    const listing = premiumListings.find(p => p.propertyId === propertyId);
    return listing && new Date(listing.endDate).getTime() > Date.now()
      ? listing.features
      : [];
  }, [premiumListings]);

  const isPremium = useCallback((propertyId: string): boolean => {
    return premiumListings.some(p =>
      p.propertyId === propertyId && new Date(p.endDate).getTime() > Date.now()
    );
  }, [premiumListings]);

  // Commission system
  const createCommissionRule = useCallback(async (
    data: Omit<CommissionRule, 'id'>
  ): Promise<CommissionRule> => {
    if (!currentUser) throw new Error('User not logged in');
    if (data.agentId !== currentUser.id && currentUser.role !== 'ADMIN') {
      throw new Error('Cannot create a commission rule for another agent');
    }
    const { data: row, error } = await supabase
      .from('commission_rules')
      .insert({
        agent_id: data.agentId,
        property_type: data.propertyType,
        percentage: data.percentage,
        min_amount: data.minAmount,
        max_amount: data.maxAmount,
        active: data.active,
      })
      .select('*')
      .single();
    if (error) throw error;
    const rule = mapCommissionRuleRow(row as CommissionRuleRow);
    setCommissionRules(prev => [rule, ...prev]);
    return rule;
  }, [currentUser]);

  const toggleCommissionRule = useCallback(async (id: string) => {
    if (!currentUser) throw new Error('User not logged in');
    const rule = commissionRules.find(item => item.id === id);
    if (!rule) throw new Error('Commission rule not found');
    const { data: row, error } = await supabase
      .from('commission_rules')
      .update({ active: !rule.active })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    const updatedRule = mapCommissionRuleRow(row as CommissionRuleRow);
    setCommissionRules(prev => prev.map(item => item.id === id ? updatedRule : item));
  }, [commissionRules, currentUser]);

  const calculateCommission = useCallback((propertyId: string, salePrice: number): number => {
    const property = properties.find(p => p.id === propertyId);
    if (!property) return 0;

    const rule = commissionRules.find(r =>
      r.agentId === property.clientId &&
      (r.propertyType === property.type || r.propertyType === 'ALL') &&
      r.active &&
      salePrice >= r.minAmount &&
      salePrice <= r.maxAmount
    );

    return rule ? (salePrice * rule.percentage) / 100 : 0;
  }, [properties, commissionRules]);

  // Transactions
  const createTransaction = useCallback(async (
    data: Omit<Transaction, 'id' | 'createdAt'>
  ): Promise<Transaction> => {
    if (!currentUser) throw new Error('User not logged in');
    const { data: row, error } = await supabase
      .from('property_transactions')
      .insert({
        property_id: data.propertyId,
        buyer_id: currentUser.id,
        seller_id: data.sellerId,
        agent_id: data.agentId ?? null,
        amount: data.amount,
        commission: data.commission ?? null,
        status: 'PENDING',
      })
      .select('*')
      .single();
    if (error) throw error;
    const transaction = mapTransactionRow(row as TransactionRow);
    setTransactions(prev => [transaction, ...prev]);
    return transaction;
  }, [currentUser]);

  const updateTransactionStatus = useCallback(async (
    id: string,
    status: Transaction['status']
  ) => {
    if (!currentUser) throw new Error('User not logged in');
    if (currentUser.role !== 'ADMIN') throw new Error('Only administrators can update transaction status');
    const { data: row, error } = await supabase
      .from('property_transactions')
      .update({
        status,
        completed_at: status === 'COMPLETED' ? new Date().toISOString() : null,
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    const transaction = mapTransactionRow(row as TransactionRow);
    setTransactions(prev => prev.map(item => item.id === id ? transaction : item));
  }, [currentUser]);

  // Documents
  const addDocument = useCallback(async (
    data: Omit<Document, 'id' | 'uploadedAt'>
  ): Promise<Document> => {
    if (!currentUser) throw new Error('User not logged in');
    const { data: row, error } = await supabase
      .from('property_documents')
      .insert({
        property_id: data.propertyId,
        name: data.name,
        type: data.type,
        url: data.url,
        uploaded_by: currentUser.id,
      })
      .select('*')
      .single();
    if (error) throw error;
    const document = mapPropertyDocumentRow(row as PropertyDocumentRow);
    setDocuments(prev => [document, ...prev]);
    return document;
  }, [currentUser]);

  const getPropertyDocuments = useCallback((propertyId: string): Document[] => {
    return documents.filter(d => d.propertyId === propertyId)
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  }, [documents]);

  const visibleNotifications = notifications.filter(notification => currentUser
    ? notification.userId === currentUser.id
    : !notification.userId
  );

  return (
    <AppContext.Provider
        value={{
          properties,
          clients,
          neighborhoods,
          favorites,
          savedSearches,
          searchHistory,
          recentViewedIds,
          neighborhoodAlerts,
        users,
        currentUser,
        hydrated,
        syncError,
        syncLoading,
        retrySync,
        reports,
        loadAdminOperationalData,
        loadAgentAnalyticsData,
        loadAdminAnalyticsData,
        loadAgentSmartTrustData,
        loadAdminSmartTrustData,
        reviewSmartTrustProperty,
        reviewSmartTrustReport,
        propertyStats,
        myPropertyIds,
        visitorCount,
        privacySettings,
        language,
        setLanguage,
        theme,
        setTheme,
        t,
        tType,
        tStatus,
        filters,
        selectedProperty,
        setSelectedProperty,
        filterType,
        setFilterType,
        searchQuery,
        setSearchQuery,
        activeSearchCriteria,
        setActiveSearchCriteria,
        setFilters,
        resetFilters,
        addProperty,
        updateProperty,
        updatePropertyStatus,
        completeProperty,
        markPropertySold,
        clearSoldStatus,
        deleteProperty,
        addClient,
        updateClient,
        addNeighborhood,
        updateNeighborhood,
        removeNeighborhood,
        addMyPropertyId,
        toggleFavorite,
        isFavorite,
        addSavedSearch,
        removeSavedSearch,
        addSearchHistory,
        clearSearchHistory,
        toggleNeighborhoodAlert,
        setPrivacySetting,
        registerUser,
        loginUser,
        requestAgentAccess,
        logoutUser,
        verifyUser,
        reviewAgentRequest,
        updateUser,
        addReport,
        resolveReport,
        trackPropertyView,
        trackContact,
        trackShare,
        updateProfile,
        replaceData,
        getFilteredProperties,
        getMyProperties,
        // New enhanced features
        messages,
        chats,
        reviews,
        agentProfiles,
        searchAlerts,
        premiumListings,
        commissionRules,
        transactions,
        documents,
        contracts,
        payments,
        tenantDocuments,
        notifications: visibleNotifications,
        notifySmartAlert,
        markNotificationRead,
        clearNotifications,
        addContract,
        updateContract,
        updateContractStatus,
        addPayment,
        updatePayment,
        updatePaymentStatus,
        addTenantDocumentRecord,
        sendMessage,
        getChatMessages,
        markMessagesAsRead,
        addReview,
        setReviewVerified,
        getPropertyReviews,
        getAverageRating,
        createAgentProfile,
        updateAgentProfile,
        getAgentProfile,
        createSearchAlert,
        updateSearchAlert,
        deleteSearchAlert,
        checkSearchAlerts,
        createPremiumListing,
        getPremiumFeatures,
        isPremium,
        createCommissionRule,
        toggleCommissionRule,
        calculateCommission,
        createTransaction,
        updateTransactionStatus,
        addDocument,
        getPropertyDocuments,
        onboardingProgress,
        updateOnboardingProgress,
        getOnboardingProgress,
        smartGuideMode,
        setSmartGuideMode,
        smartGuideEnabled,
        setSmartGuideEnabled,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
