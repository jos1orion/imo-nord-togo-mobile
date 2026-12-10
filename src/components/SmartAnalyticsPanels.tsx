import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  calculateAdminStats,
  calculateAgentPerformance,
  calculateAgentPropertyStats,
  getAgentPortfolioTips,
  isAnalyticsCacheFresh,
  type AdminStats,
  type AgentPerformanceSummary,
  type AgentPropertyStats,
  type PropertyMetricInput,
} from '../lib/analysis/smartAnalytics';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';
import { RADIUS, SPACING, getShadowStyle } from '../theme/spacing';

const EMPTY_ANALYTICS_PROPERTIES: PropertyMetricInput[] = [];

type CacheState<T> = { key: string; data: T | null; updatedAt: number | null; loading: boolean; error: string | null };

const useCachedAnalytics = <T,>(key: string, loader: () => Promise<T>) => {
  const [state, setState] = useState<CacheState<T>>({ key, data: null, updatedAt: null, loading: true, error: null });
  const visibleState = state.key === key ? state : { key, data: null, updatedAt: null, loading: true, error: null };
  const refresh = useCallback(async () => {
    setState(previous => ({
      ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }),
      loading: true,
      error: null,
    }));
    try {
      const data = await loader();
      const updatedAt = Date.now();
      setState({ key, data, updatedAt, loading: false, error: null });
      await AsyncStorage.setItem(key, JSON.stringify({ data, updatedAt }));
    } catch (error) {
      setState(previous => ({
        ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }),
        loading: false,
        error: error instanceof Error ? error.message : 'Chargement impossible.',
      }));
    }
  }, [key, loader]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const raw = await AsyncStorage.getItem(key);
        const cached = raw ? JSON.parse(raw) as { data: T; updatedAt: number } : null;
        if (active && cached && Number.isFinite(cached.updatedAt)) {
          setState({ key, data: cached.data, updatedAt: cached.updatedAt, loading: false, error: null });
          if (isAnalyticsCacheFresh(cached.updatedAt)) return;
        }
      } catch {
        if (active) {
          setState(previous => ({
            ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }),
            error: 'Le cache local est illisible.',
            loading: false,
          }));
        }
      }
      if (active) await refresh();
    };
    void load();
    return () => { active = false; };
  }, [key, refresh]);

  return { ...visibleState, refresh };
};

const formatValue = (value: number | null | undefined) =>
  value === null || value === undefined ? '—' : value.toLocaleString('fr-FR');

const updatedLabel = (value: number | null) =>
  value === null ? 'Non actualisé' : `Màj ${new Date(value).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;

const usePanelColors = () => {
  const colors = useThemeColors() as ThemePalette;
  return {
    colors,
    card: {
      borderRadius: RADIUS.xl,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      padding: SPACING.lg,
      marginTop: SPACING.lg,
      ...getShadowStyle(colors.shadow, 6, 16, 0.06, 2),
    } as const,
  };
};

export const AgentSmartAnalyticsPanel = () => {
  const { currentUser, loadAgentAnalyticsData, properties: appProperties } = useApp();
  const { colors, card } = usePanelColors();
  const [showAllPerformance, setShowAllPerformance] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const userId = currentUser?.id ?? '';
  const load = useCallback(() => loadAgentAnalyticsData(), [loadAgentAnalyticsData]);
  const cache = useCachedAnalytics(`imo:agent-analytics:${userId}`, load);
  const metrics = cache.data?.properties ?? EMPTY_ANALYTICS_PROPERTIES;
  const stats: AgentPropertyStats = useMemo(
    () => calculateAgentPropertyStats(metrics, userId),
    [metrics, userId]
  );
  const performance: AgentPerformanceSummary = useMemo(
    () => calculateAgentPerformance(metrics, userId),
    [metrics, userId]
  );
  const tips = useMemo(() => getAgentPortfolioTips(stats, performance), [stats, performance]);
  const ownedProperties = useMemo(
    () => appProperties.filter(property => property.ownerId === userId),
    [appProperties, userId]
  );
  const bestTitle = performance.bestPerforming
    ? ownedProperties.find(property => property.id === performance.bestPerforming?.propertyId)?.title ?? 'Annonce'
    : null;
  const needsImprovement = performance.needsAttention.map(item => ({
    ...item,
    title: ownedProperties.find(property => property.id === item.propertyId)?.title ?? 'Annonce',
  }));
  const publicationPeriods = useMemo(() => {
    if (!metrics.length || metrics.some(property => !property.createdAt || !Number.isFinite(Date.parse(property.createdAt)))) {
      return null;
    }
    const counts = new Map<string, number>();
    metrics.forEach(property => {
      const month = new Date(property.createdAt as string).toISOString().slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    });
    return [...counts].sort(([left], [right]) => right.localeCompare(left)).slice(0, 6);
  }, [metrics]);

  const visibleMetrics = showAllPerformance ? metrics.slice(0, 10) : metrics.slice(0, 3);

  return (
    <View style={card}>
      {/* ── En-tête VIP ── */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flex: 1 }}>
          <View style={{
            width: 38,
            height: 38,
            borderRadius: RADIUS.md,
            backgroundColor: colors.primaryContainer,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Ionicons name="analytics-outline" size={19} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '800' }}>Smart Analytics</Text>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 1 }}>{updatedLabel(cache.updatedAt)}</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => void cache.refresh()}
          disabled={cache.loading}
          accessibilityRole="button"
          accessibilityLabel="Actualiser"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingVertical: 7,
            paddingHorizontal: 12,
            borderRadius: RADIUS.full,
            backgroundColor: colors.primary,
          }}
        >
          {cache.loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons name="refresh" size={14} color={colors.onPrimary} />
          )}
          <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
            {cache.loading ? 'Sync…' : 'Actualiser'}
          </Text>
        </TouchableOpacity>
      </View>

      {cache.loading && !cache.data ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} /> : null}
      {cache.error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 12, fontSize: 13 }}>{cache.error}</Text> : null}

      {/* ── KPIs Principaux ── */}
      {cache.data ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {([
            ['Annonces', stats.propertiesCount, 'home-outline'],
            ['Vues', stats.totalViews, 'eye-outline'],
            ['Messages', stats.totalContacts, 'chatbubble-ellipses-outline'],
            ['Favoris', stats.totalLikes, 'heart-outline'],
            ['Partages', stats.totalShares, 'share-social-outline'],
          ] as const).map(([label, value, icon]) => (
            <View
              key={label}
              style={{
                minWidth: '30%',
                flexGrow: 1,
                paddingVertical: 10,
                paddingHorizontal: 10,
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, fontWeight: '600' }}>{label}</Text>
                <Ionicons name={icon} size={13} color={colors.primary} />
              </View>
              <Text style={{ color: colors.onSurface, fontSize: 18, fontWeight: '800', marginTop: 4 }}>
                {formatValue(value)}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {cache.data && metrics.length === 0 ? (
        <Text style={{ color: colors.onSurfaceMuted, marginTop: 12, fontSize: 13 }}>
          Aucune annonce ne vous est attribuée.
        </Text>
      ) : null}

      {/* ── Meilleure annonce ── */}
      {bestTitle ? (
        <View style={{
          marginTop: 14,
          padding: 12,
          borderRadius: RADIUS.md,
          borderWidth: 1,
          borderColor: colors.premiumGold,
          backgroundColor: colors.overlayGold14,
          flexDirection: 'row',
          alignItems: 'center',
          gap: SPACING.sm,
        }}>
          <View style={{
            width: 34,
            height: 34,
            borderRadius: RADIUS.sm,
            backgroundColor: colors.premiumGold,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Ionicons name="trophy" size={17} color={colors.onGold} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 }}>
              Meilleure annonce (messages reçus)
            </Text>
            <Text style={{ color: colors.onSurface, fontSize: 14, fontWeight: '800', marginTop: 2 }} numberOfLines={1}>
              {bestTitle}
            </Text>
          </View>
        </View>
      ) : null}

      {/* ── Performance par annonce (compacte & VIP) ── */}
      {metrics.length > 0 ? (
        <View style={{ marginTop: 16, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="bar-chart-outline" size={16} color={colors.primary} />
              <Text style={{ color: colors.onSurface, fontSize: 14, fontWeight: '800' }}>
                Performance par annonce
              </Text>
              <View style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: RADIUS.full,
                backgroundColor: colors.primaryContainer,
              }}>
                <Text style={{ color: colors.onPrimaryContainer, fontSize: 11, fontWeight: '700' }}>
                  {metrics.length}
                </Text>
              </View>
            </View>
            {metrics.length > 3 ? (
              <TouchableOpacity onPress={() => setShowAllPerformance(prev => !prev)} accessibilityRole="button">
                <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                  {showAllPerformance ? 'Réduire' : `Voir tout (${Math.min(metrics.length, 10)})`}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {visibleMetrics.map(item => {
            const title = ownedProperties.find(property => property.id === item.id)?.title ?? item.title ?? 'Annonce';
            const isBest = performance.bestPerforming?.propertyId === item.id;
            const kpis: { icon: keyof typeof Ionicons.glyphMap; label: string; value: number | null | undefined }[] = [
              { icon: 'chatbubble-ellipses-outline', label: 'Msg', value: item.contacts },
              { icon: 'eye-outline', label: 'Vues', value: item.views },
              { icon: 'heart-outline', label: 'Fav', value: item.likes },
              { icon: 'share-social-outline', label: 'Part.', value: item.shares },
            ];
            return (
              <View
                key={item.id}
                style={{
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: isBest ? colors.premiumGold : colors.border,
                  backgroundColor: colors.surfaceMuted,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  gap: 8,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ flex: 1, color: colors.onSurface, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                    {title}
                  </Text>
                  {isBest ? (
                    <View style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 3,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: RADIUS.full,
                      backgroundColor: colors.premiumGold,
                    }}>
                      <Ionicons name="sparkles" size={10} color={colors.onGold} />
                      <Text style={{ color: colors.onGold, fontSize: 10, fontWeight: '800' }}>TOP</Text>
                    </View>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  {kpis.map(kpi => (
                    <View
                      key={kpi.label}
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        paddingVertical: 5,
                        paddingHorizontal: 4,
                        borderRadius: RADIUS.sm,
                        backgroundColor: colors.surface,
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <Ionicons name={kpi.icon} size={12} color={colors.primary} />
                      <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '800' }}>
                        {formatValue(kpi.value)}
                      </Text>
                      <Text style={{ color: colors.onSurfaceMuted, fontSize: 10, fontWeight: '600' }}>
                        {kpi.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* ── Détails, tendances & conseils (repliable pour garder la page aérée) ── */}
      {cache.data ? (
        <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          <TouchableOpacity
            onPress={() => setShowDetails(prev => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showDetails }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="bulb-outline" size={16} color={colors.primary} />
              <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '700' }}>
                Tendances & conseils ({tips.length})
              </Text>
            </View>
            <Ionicons name={showDetails ? 'chevron-up' : 'chevron-down'} size={16} color={colors.onSurfaceMuted} />
          </TouchableOpacity>

          {showDetails ? (
            <View style={{ marginTop: 12, gap: 10 }}>
              {needsImprovement.length > 0 ? (
                <View style={{ gap: 4 }}>
                  <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Annonces à examiner</Text>
                  {needsImprovement.map(item => (
                    <Text key={item.propertyId} style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>
                      • {item.title} · contacts : {formatValue(item.contacts)}
                    </Text>
                  ))}
                </View>
              ) : null}

              <View style={{ gap: 4 }}>
                <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Annonces créées par mois</Text>
                {metrics.length === 0 ? (
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>Aucune donnée de publication.</Text>
                ) : publicationPeriods === null ? (
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>Tendances indisponibles : dates manquantes.</Text>
                ) : (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    {publicationPeriods.map(([period, count]) => (
                      <View
                        key={period}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: RADIUS.full,
                          backgroundColor: colors.surfaceAlt,
                          borderWidth: 1,
                          borderColor: colors.border,
                        }}
                      >
                        <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '600' }}>
                          {period} · {formatValue(count)}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>

              {tips.map(tip => (
                <View
                  key={tip.tip}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: 10,
                    borderRadius: RADIUS.sm,
                    backgroundColor: colors.surfaceAlt,
                  }}
                >
                  <Ionicons name="information-circle-outline" size={16} color={colors.primary} style={{ marginTop: 1 }} />
                  <Text style={{ flex: 1, color: colors.onSurfaceMuted, fontSize: 12, lineHeight: 17 }}>{tip.tip}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export const AdminSmartAnalyticsPanel = () => {
  const { currentUser, loadAdminAnalyticsData } = useApp();
  const { colors, card } = usePanelColors();
  const [showBreakdown, setShowBreakdown] = useState(false);
  const userId = currentUser?.id ?? '';
  const load = useCallback(async () => {
    const data = await loadAdminAnalyticsData();
    return calculateAdminStats(data.properties, data.users, data.reports);
  }, [loadAdminAnalyticsData]);
  const cache = useCachedAnalytics<AdminStats>(`imo:admin-analytics:${userId}`, load);
  const stats = cache.data;

  return (
    <View style={card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, flex: 1 }}>
          <View style={{
            width: 38,
            height: 38,
            borderRadius: RADIUS.md,
            backgroundColor: colors.primaryContainer,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Ionicons name="analytics-outline" size={19} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '800' }}>Smart Analytics</Text>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 1 }}>{updatedLabel(cache.updatedAt)}</Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => void cache.refresh()}
          disabled={cache.loading}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingVertical: 7,
            paddingHorizontal: 12,
            borderRadius: RADIUS.full,
            backgroundColor: colors.primary,
          }}
        >
          {cache.loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons name="refresh" size={14} color={colors.onPrimary} />
          )}
          <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
            {cache.loading ? 'Sync…' : 'Actualiser'}
          </Text>
        </TouchableOpacity>
      </View>

      {cache.loading && !stats ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} /> : null}
      {cache.error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{cache.error}</Text> : null}

      {stats ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
            {([
              ['Utilisateurs', stats.totalUsers],
              ['Agents', stats.totalAgents],
              ['Annonces', stats.totalProperties],
              ['Signalements', stats.reportsCount],
            ] as const).map(([label, value]) => (
              <View
                key={label}
                style={{
                  minWidth: '45%',
                  flexGrow: 1,
                  padding: 10,
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceMuted,
                }}
              >
                <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, fontWeight: '600' }}>{label}</Text>
                <Text style={{ color: colors.onSurface, fontSize: 18, fontWeight: '800', marginTop: 4 }}>{formatValue(value)}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            onPress={() => setShowBreakdown(prev => !prev)}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}
          >
            <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '700' }}>Répartition détaillée</Text>
            <Ionicons name={showBreakdown ? 'chevron-up' : 'chevron-down'} size={16} color={colors.onSurfaceMuted} />
          </TouchableOpacity>

          {showBreakdown ? (
            <View style={{ marginTop: 10, gap: 10 }}>
              <View>
                <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Par ville</Text>
                {stats.propertiesByCity.length
                  ? stats.propertiesByCity.slice(0, 5).map(item => <Text key={item.city} style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{item.city} · {formatValue(item.count)}</Text>)
                  : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>Aucune annonce publiée.</Text>}
              </View>
              <View>
                <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Par type</Text>
                {stats.propertiesByType.length
                  ? stats.propertiesByType.map(item => <Text key={item.type} style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{item.type} · {formatValue(item.count)}</Text>)
                  : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>Aucune donnée.</Text>}
              </View>
              <View>
                <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Annonces créées par mois</Text>
                {stats.totalProperties === 0
                  ? <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>Aucune donnée de publication.</Text>
                  : stats.trendsAvailable
                    ? stats.publicationsByPeriod.slice(0, 6).map(item => <Text key={item.period} style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{item.period} · {formatValue(item.count)}</Text>)
                    : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>Tendances indisponibles : dates de publication manquantes.</Text>}
              </View>
              <View>
                <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '700' }}>Signalements par statut</Text>
                {stats.reportsByStatus.length
                  ? stats.reportsByStatus.map(item => <Text key={item.status} style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{item.status} · {formatValue(item.count)}</Text>)
                  : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>Aucun signalement.</Text>}
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
};
