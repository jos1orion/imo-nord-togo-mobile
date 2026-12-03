import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '../context/AppContext';
import { calculateAdminStats, calculateAgentPerformance, calculateAgentPropertyStats, getAgentPortfolioTips, isAnalyticsCacheFresh, type AdminStats, type AgentPerformanceSummary, type AgentPropertyStats, type PropertyMetricInput } from '../lib/analysis/smartAnalytics';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';

const cardStyle = { borderRadius: 16, borderWidth: 1, padding: 16, marginTop: 16 } as const;
const EMPTY_ANALYTICS_PROPERTIES: PropertyMetricInput[] = [];

type CacheState<T> = { key: string; data: T | null; updatedAt: number | null; loading: boolean; error: string | null };

const useCachedAnalytics = <T,>(key: string, loader: () => Promise<T>) => {
  const [state, setState] = useState<CacheState<T>>({ key, data: null, updatedAt: null, loading: true, error: null });
  const visibleState = state.key === key ? state : { key, data: null, updatedAt: null, loading: true, error: null };
  const refresh = useCallback(async () => {
    setState(previous => ({ ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }), loading: true, error: null }));
    try {
      const data = await loader();
      const updatedAt = Date.now();
      setState({ key, data, updatedAt, loading: false, error: null });
      await AsyncStorage.setItem(key, JSON.stringify({ data, updatedAt }));
    } catch (error) {
      setState(previous => ({ ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }), loading: false, error: error instanceof Error ? error.message : 'Chargement impossible.' }));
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
        if (active) setState(previous => ({ ...(previous.key === key ? previous : { key, data: null, updatedAt: null, loading: true, error: null }), error: 'Le cache local est illisible.', loading: false }));
      }
      if (active) await refresh();
    };
    void load();
    return () => { active = false; };
  }, [key, refresh]);

  return { ...visibleState, refresh };
};

const formatValue = (value: number | null | undefined) => value === null || value === undefined ? '—' : value.toLocaleString('fr-FR');
const updatedLabel = (value: number | null) => value === null ? 'Pas encore actualisé' : `Mis à jour le ${new Date(value).toLocaleString('fr-FR')}`;

const usePanelColors = () => {
  const colors = useThemeColors() as ThemePalette;
  return { colors, card: [cardStyle, { backgroundColor: colors.surface, borderColor: colors.border }] };
};

export const AgentSmartAnalyticsPanel = () => {
  const { currentUser, loadAgentAnalyticsData, properties: appProperties } = useApp();
  const { colors, card } = usePanelColors();
  const userId = currentUser?.id ?? '';
  const load = useCallback(() => loadAgentAnalyticsData(), [loadAgentAnalyticsData]);
  const cache = useCachedAnalytics(`imo:agent-analytics:${userId}`, load);
  const metrics = cache.data?.properties ?? EMPTY_ANALYTICS_PROPERTIES;
  const stats: AgentPropertyStats = useMemo(
    () => calculateAgentPropertyStats(metrics, userId), [metrics, userId]
  );
  const performance: AgentPerformanceSummary = useMemo(
    () => calculateAgentPerformance(metrics, userId), [metrics, userId]
  );
  const tips = useMemo(() => getAgentPortfolioTips(stats, performance), [stats, performance]);
  const ownedProperties = useMemo(
    () => appProperties.filter(property => property.ownerId === userId), [appProperties, userId]
  );
  const bestTitle = performance.bestPerforming
    ? ownedProperties.find(property => property.id === performance.bestPerforming?.propertyId)?.title ?? 'Annonce'
    : null;
  const needsImprovement = performance.needsAttention.map(item => ({
    ...item,
    title: ownedProperties.find(property => property.id === item.propertyId)?.title ?? 'Annonce',
  }));
  const publicationPeriods = useMemo(() => {
    if (!metrics.length || metrics.some(property => !property.createdAt || !Number.isFinite(Date.parse(property.createdAt)))) return null;
    const counts = new Map<string, number>();
    metrics.forEach(property => {
      const month = new Date(property.createdAt as string).toISOString().slice(0, 7);
      counts.set(month, (counts.get(month) ?? 0) + 1);
    });
    return [...counts].sort(([left], [right]) => right.localeCompare(left)).slice(0, 6);
  }, [metrics]);

  return (
    <View style={card}>
      <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '700' }}>Smart Analytics</Text>
      <Text style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>{updatedLabel(cache.updatedAt)}</Text>
      {cache.loading && !cache.data ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} /> : null}
      {cache.error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{cache.error}</Text> : null}
      {cache.data ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
        {[
          ['Annonces', stats.propertiesCount],
          ['Vues', stats.totalViews],
          ['Messages reçus', stats.totalContacts],
          ['Favoris', stats.totalLikes],
          ['Partages', stats.totalShares],
        ].map(([label, value]) => (
          <View key={String(label)} style={{ minWidth: '30%', flexGrow: 1, padding: 10, borderRadius: 10, backgroundColor: colors.surfaceAlt }}>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>{label}</Text>
            <Text style={{ color: colors.onSurface, fontSize: 18, fontWeight: '700', marginTop: 4 }}>{formatValue(value as number | null)}</Text>
          </View>
        ))}
      </View> : null}
      {cache.data && metrics.length === 0 ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 12 }}>Aucune annonce ne vous est attribuée.</Text> : null}
      {bestTitle ? <Text style={{ color: colors.onSurface, marginTop: 14 }}>Meilleure annonce selon les messages reçus : {bestTitle}</Text> : null}
      {metrics.length > 0 ? <View style={{ marginTop: 14 }}>
        <Text style={{ color: colors.onSurface, fontWeight: '600' }}>Performance par annonce</Text>
        {metrics.slice(0, 10).map(item => {
          const title = ownedProperties.find(property => property.id === item.id)?.title ?? item.title ?? 'Annonce';
          return <Text key={item.id} style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>
            {title} · messages reçus : {formatValue(item.contacts)} · vues : — · favoris : — · partages : —
          </Text>;
        })}
      </View> : null}
      {needsImprovement.length > 0 ? (
        <View style={{ marginTop: 12 }}>
          <Text style={{ color: colors.onSurface, fontWeight: '600' }}>Annonces à examiner</Text>
          {needsImprovement.map(item => <Text key={item.propertyId} style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>• {item.title} · contacts : {formatValue(item.contacts)}</Text>)}
        </View>
      ) : null}
      <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 14 }}>Annonces créées par mois</Text>
      {!cache.data ? null : metrics.length === 0
        ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>Aucune donnée de publication.</Text>
        : publicationPeriods === null
          ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>Tendances indisponibles : dates de publication manquantes.</Text>
          : publicationPeriods.map(([period, count]) => <Text key={period} style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>{period} · {formatValue(count)}</Text>)}
      {tips.map(tip => <Text key={tip.tip} style={{ color: colors.onSurfaceMuted, marginTop: 10 }}>{tip.tip}</Text>)}
      <TouchableOpacity onPress={() => void cache.refresh()} disabled={cache.loading} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 14, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 9, backgroundColor: colors.primary }}>
        <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>{cache.loading ? 'Actualisation…' : 'Actualiser'}</Text>
      </TouchableOpacity>
    </View>
  );
};

export const AdminSmartAnalyticsPanel = () => {
  const { currentUser, loadAdminAnalyticsData } = useApp();
  const { colors, card } = usePanelColors();
  const userId = currentUser?.id ?? '';
  const load = useCallback(async () => {
    const data = await loadAdminAnalyticsData();
    return calculateAdminStats(data.properties, data.users, data.reports);
  }, [loadAdminAnalyticsData]);
  const cache = useCachedAnalytics<AdminStats>(`imo:admin-analytics:${userId}`, load);
  const stats = cache.data;
  return (
    <View style={card}>
      <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '700' }}>Smart Analytics</Text>
      <Text style={{ color: colors.onSurfaceMuted, marginTop: 4 }}>{updatedLabel(cache.updatedAt)}</Text>
      {cache.loading && !stats ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} /> : null}
      {cache.error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{cache.error}</Text> : null}
      {stats ? <>
        <Text style={{ color: colors.onSurface, marginTop: 14 }}>Utilisateurs {formatValue(stats.totalUsers)} · Agents {formatValue(stats.totalAgents)} · Annonces publiées {formatValue(stats.totalProperties)} · Signalements {formatValue(stats.reportsCount)}</Text>
        <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 14 }}>Par ville</Text>
        {stats.propertiesByCity.length ? stats.propertiesByCity.slice(0, 5).map(item => <Text key={item.city} style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>{item.city} · {formatValue(item.count)}</Text>) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>Aucune annonce publiée.</Text>}
        <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 12 }}>Par type</Text>
        {stats.propertiesByType.length ? stats.propertiesByType.map(item => <Text key={item.type} style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>{item.type} · {formatValue(item.count)}</Text>) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>Aucune donnée.</Text>}
        <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 12 }}>Annonces créées par mois</Text>
        {stats.totalProperties === 0
          ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>Aucune donnée de publication.</Text>
          : stats.trendsAvailable
          ? stats.publicationsByPeriod.slice(0, 6).map(item => <Text key={item.period} style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>{item.period} · {formatValue(item.count)}</Text>)
          : <Text style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>Tendances indisponibles : dates de publication manquantes.</Text>}
        <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 12 }}>Signalements par statut</Text>
        {stats.reportsByStatus.length ? stats.reportsByStatus.map(item => <Text key={item.status} style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>{item.status} · {formatValue(item.count)}</Text>) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 3 }}>Aucun signalement.</Text>}
      </> : null}
      <TouchableOpacity onPress={() => void cache.refresh()} disabled={cache.loading} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 14, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 9, backgroundColor: colors.primary }}>
        <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>{cache.loading ? 'Actualisation…' : 'Actualiser'}</Text>
      </TouchableOpacity>
    </View>
  );
};
