import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { analyzeSmartTrust, type SmartTrustAssessment, type TrustRisk } from '../lib/analysis/smartTrust';
import type { AdminSmartTrustData, SmartTrustReview } from '../lib/analysis/smartTrustData';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';
import { RADIUS, SPACING, getShadowStyle } from '../theme/spacing';

const riskText: Record<TrustRisk, { fr: string; en: string }> = {
  consistent: { fr: 'Aucun signal détecté', en: 'No signal detected' },
  review: { fr: 'Vérification recommandée', en: 'Review recommended' },
  high_risk: { fr: 'Priorité de vérification élevée', en: 'High review priority' },
  insufficient: { fr: 'Données insuffisantes', en: 'Insufficient data' },
};
const riskLabel = (risk: TrustRisk, language: string) => language === 'fr' ? riskText[risk].fr : riskText[risk].en;

const riskColor = (risk: TrustRisk, colors: ThemePalette) => risk === 'high_risk'
  ? colors.danger
  : risk === 'review' ? colors.warning : risk === 'insufficient' ? colors.onSurfaceMuted : colors.success;

const reviewStatus = (reviews: SmartTrustReview[], entity: SmartTrustReview['entity'], id: string) => {
  const latest = reviews.find(review => review.entity === entity && review.entityId === id);
  if (!latest) return 'pending';
  if (latest.action.endsWith('verified')) return 'verified';
  if (latest.action.endsWith('rejected')) return 'rejected';
  if (latest.action.endsWith('review')) return 'review';
  if (latest.action.endsWith('confirmed')) return 'confirmed';
  return 'pending';
};

const statusLabel = (status: string, language: string) => {
  const labels: Record<string, [string, string]> = {
    pending: ['En attente', 'Pending'], verified: ['Vérifié', 'Verified'], rejected: ['Rejeté', 'Rejected'],
    review: ['À revoir', 'Review again'], confirmed: ['Confirmé', 'Confirmed'],
  };
  const pair = labels[status] ?? labels.pending;
  return language === 'fr' ? pair[0] : pair[1];
};

const baseCard = { backgroundColor: '', borderColor: '', borderWidth: 1, borderRadius: 15, padding: 14, marginTop: 10 } as const;

const AgentSmartTrustPanel = () => {
  const { currentUser, loadAgentSmartTrustData, language } = useApp();
  const colors = useThemeColors() as ThemePalette;
  const [properties, setProperties] = useState<Awaited<ReturnType<typeof loadAgentSmartTrustData>>['properties']>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const tx = useCallback((fr: string, en: string) => language === 'fr' ? fr : en, [language]);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await loadAgentSmartTrustData();
      if (result.properties.some(property => property.ownerId !== currentUser?.id)) {
        throw new Error(tx('Des données hors de votre portefeuille ont été refusées.', 'Foreign portfolio data was rejected.'));
      }
      setProperties(result.properties);
      setLoaded(true);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : tx('Chargement impossible.', 'Could not load checks.'));
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id, loadAgentSmartTrustData, tx]);
  const assessments = useMemo(() => analyzeSmartTrust(properties), [properties]);
  const byId = useMemo(() => new Map(properties.map(property => [property.id, property])), [properties]);

  React.useEffect(() => {
    const task = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(task);
  }, [refresh]);

  const visibleAssessments = showAll ? assessments : assessments.slice(0, 2);

  return (
    <View style={[
      baseCard,
      {
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderRadius: RADIUS.xl,
        padding: SPACING.lg,
        marginTop: SPACING.lg,
        ...getShadowStyle(colors.shadow, 6, 16, 0.06, 2),
      },
    ]}>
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
            <Ionicons name="shield-checkmark-outline" size={19} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '800' }}>Smart Trust</Text>
            <Text style={{ color: colors.onSurfaceMuted, marginTop: 1, fontSize: 12 }} numberOfLines={1}>
              {tx('Contrôle de cohérence de vos annonces', 'Consistency checks for your listings')}
            </Text>
          </View>
        </View>
        <TouchableOpacity
          onPress={() => void refresh()}
          disabled={loading}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            backgroundColor: colors.primary,
            borderRadius: RADIUS.full,
            paddingHorizontal: 12,
            paddingVertical: 7,
          }}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.onPrimary} />
          ) : (
            <Ionicons name="refresh" size={14} color={colors.onPrimary} />
          )}
          <Text style={{ color: colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
            {tx('Actualiser', 'Refresh')}
          </Text>
        </TouchableOpacity>
      </View>
      {loading && !loaded ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{error}</Text> : null}
      {loaded && properties.length === 0 ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 12, fontSize: 13 }}>{tx('Aucune annonce à contrôler.', 'No listings to check.')}</Text> : null}
      {!loaded && !loading && !error ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 12, fontSize: 13 }}>{tx('Les contrôles se chargent à la demande.', 'Checks load on demand.')}</Text> : null}
      {assessments.length > 0 ? (
        <View style={{ marginTop: 14, gap: 8 }}>
          {visibleAssessments.map((assessment: SmartTrustAssessment) => {
            const property = byId.get(assessment.propertyId);
            if (!property) return null;
            const badgeColor = riskColor(assessment.risk, colors);
            return (
              <View
                key={assessment.propertyId}
                style={{
                  borderRadius: RADIUS.md,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceMuted,
                  padding: 12,
                  gap: 6,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <Text numberOfLines={1} style={{ color: colors.onSurface, fontWeight: '700', fontSize: 13, flex: 1 }}>
                    {property.title || tx('Annonce sans titre', 'Untitled listing')}
                  </Text>
                  <View style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: RADIUS.full,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: badgeColor,
                  }}>
                    <Text style={{ color: badgeColor, fontWeight: '700', fontSize: 11 }}>
                      {riskLabel(assessment.risk, language)}
                    </Text>
                  </View>
                </View>
                <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>
                  {assessment.score === null ? tx('Score : indisponible', 'Score: unavailable') : `${tx('Score cohérence', 'Consistency score')}: ${assessment.score}/100`}
                </Text>
                {assessment.signals.length ? assessment.signals.slice(0, 2).map((signal, index) => (
                  <View key={`${signal.kind}-${index}`} style={{ marginTop: 4, paddingLeft: 9, borderLeftWidth: 2, borderLeftColor: badgeColor }}>
                    <Text style={{ color: colors.onSurface, fontSize: 12, fontWeight: '600' }}>{signal.reason}</Text>
                    <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 2 }}>{signal.recommendation}</Text>
                  </View>
                )) : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>{tx('Aucun problème détecté par les contrôles disponibles.', 'No issue detected by available checks.')}</Text>}
              </View>
            );
          })}
          {assessments.length > 2 ? (
            <TouchableOpacity onPress={() => setShowAll(prev => !prev)} accessibilityRole="button" style={{ alignSelf: 'flex-start', marginTop: 2 }}>
              <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
                {showAll ? tx('Réduire', 'Show less') : tx(`Voir tout (${assessments.length})`, `Show all (${assessments.length})`)}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, lineHeight: 15, marginTop: 12 }}>{tx('Ces contrôles sont indicatifs. Ils ne sont pas une preuve de fraude ; les informations de modération sont réservées à l’administration.', 'These checks are indicative, not proof of fraud. Moderation information is restricted to administrators.')}</Text>
    </View>
  );
};

const AdminSmartTrustPanel = () => {
  const { currentUser, loadAdminSmartTrustData, reviewSmartTrustProperty, reviewSmartTrustReport, language } = useApp();
  const colors = useThemeColors() as ThemePalette;
  const [data, setData] = useState<AdminSmartTrustData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [riskFilter, setRiskFilter] = useState<'all' | TrustRisk>('all');
  const [cityFilter, setCityFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const tx = useCallback((fr: string, en: string) => language === 'fr' ? fr : en, [language]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await loadAdminSmartTrustData());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : tx('Chargement impossible.', 'Could not load checks.'));
    } finally {
      setLoading(false);
    }
  }, [loadAdminSmartTrustData, tx]);
  React.useEffect(() => {
    const task = setTimeout(() => { void refresh(); }, 0);
    return () => clearTimeout(task);
  }, [refresh]);

  const assessments = useMemo(() => analyzeSmartTrust(data?.properties ?? []), [data?.properties]);
  const propertyById = useMemo(() => new Map((data?.properties ?? []).map(property => [property.id, property])), [data?.properties]);
  const cities = useMemo(() => [...new Set((data?.properties ?? []).map(property => property.city?.trim()).filter((value): value is string => Boolean(value)))].sort(), [data?.properties]);
  const types = useMemo(() => [...new Set((data?.properties ?? []).map(property => property.type).filter((value): value is NonNullable<typeof value> => value !== null))].sort(), [data?.properties]);
  const filteredAssessments = assessments.filter(assessment => {
    const property = propertyById.get(assessment.propertyId);
    const status = reviewStatus(data?.reviews ?? [], 'property', assessment.propertyId);
    return Boolean(property)
      && (riskFilter === 'all' || assessment.risk === riskFilter)
      && (!cityFilter || property?.city === cityFilter)
      && (!typeFilter || property?.type === typeFilter)
      && (statusFilter === 'all' || status === statusFilter);
  });

  const reviewProperty = async (propertyId: string, decision: 'verified' | 'rejected' | 'review') => {
    setBusyId(propertyId);
    setError(null);
    try {
      await reviewSmartTrustProperty(propertyId, decision);
      await refresh();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : tx('Enregistrement impossible.', 'Could not save review.'));
    } finally {
      setBusyId(null);
    }
  };
  const reviewReport = async (reportId: string, decision: 'confirmed' | 'rejected') => {
    setBusyId(reportId);
    setError(null);
    try {
      await reviewSmartTrustReport(reportId, decision);
      await refresh();
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : tx('Enregistrement impossible.', 'Could not save review.'));
    } finally {
      setBusyId(null);
    }
  };
  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, backgroundColor: selected ? colors.primary : colors.surfaceAlt, borderWidth: 1, borderColor: selected ? colors.primary : colors.border }}>
      <Text style={{ color: selected ? colors.onPrimary : colors.onSurface, fontSize: 11, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  );
  const button = (label: string, action: () => void, disabled: boolean, destructive = false) => (
    <TouchableOpacity onPress={action} disabled={disabled} accessibilityRole="button" style={{ backgroundColor: destructive ? colors.danger : colors.primary, opacity: disabled ? 0.5 : 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8, marginRight: 7 }}>
      <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 12 }}>{label}</Text>
    </TouchableOpacity>
  );
  const propertyStatusOptions = ['all', 'pending', 'verified', 'rejected', 'review'];

  if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.isAdmin !== true)) return null;

  return (
    <View style={[baseCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.onSurface, fontSize: 17, fontWeight: '800' }}>Smart Trust</Text>
          <Text style={{ color: colors.onSurfaceMuted, marginTop: 3, fontSize: 12 }}>{tx('Examiner les signaux de cohérence et signalements', 'Review consistency signals and user reports')}</Text>
        </View>
        <TouchableOpacity onPress={() => void refresh()} disabled={loading} accessibilityRole="button" style={{ backgroundColor: colors.primary, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8 }}>
          <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>{tx('Actualiser', 'Refresh')}</Text>
        </TouchableOpacity>
      </View>
      {loading && !data ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 18 }} /> : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{error}</Text> : null}
      {data && !data.properties.length ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 12 }}>{tx('Aucune annonce disponible pour le contrôle.', 'No listings available for review.')}</Text> : null}
      {data ? <>
        <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 16 }}>{tx('Niveau du signal', 'Signal level')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {(['all', 'high_risk', 'review', 'consistent', 'insufficient'] as const).map(value => chip(value === 'all' ? tx('Tous', 'All') : riskLabel(value, language), riskFilter === value, () => setRiskFilter(value)))}
        </ScrollView>
        <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 7 }}>{tx('Statut de revue', 'Review status')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
          {propertyStatusOptions.map(value => chip(value === 'all' ? tx('Tous', 'All') : statusLabel(value, language), statusFilter === value, () => setStatusFilter(value)))}
        </ScrollView>
        <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{tx('Ville', 'City')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 7 }}>
          {['', ...cities].map(value => chip(value || tx('Toutes', 'All'), cityFilter === value, () => setCityFilter(value)))}
        </ScrollView>
        <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{tx('Type de bien', 'Property type')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 7 }}>
          {['', ...types].map(value => chip(value || tx('Tous', 'All'), typeFilter === value, () => setTypeFilter(value)))}
        </ScrollView>
        {!filteredAssessments.length ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 10 }}>{tx('Aucune annonce ne correspond à ces filtres.', 'No listings match these filters.')}</Text> : null}
        {filteredAssessments.slice(0, 50).map(assessment => {
          const property = propertyById.get(assessment.propertyId);
          if (!property) return null;
          const status = reviewStatus(data.reviews, 'property', property.id);
          return (
            <View key={property.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 11, marginTop: 11 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                <Text numberOfLines={1} style={{ color: colors.onSurface, fontWeight: '700', flex: 1 }}>{property.title || tx('Annonce sans titre', 'Untitled listing')}</Text>
                <Text style={{ color: riskColor(assessment.risk, colors), fontSize: 11, fontWeight: '700' }}>{riskLabel(assessment.risk, language)}</Text>
              </View>
              <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 4 }}>{property.city || tx('Ville inconnue', 'Unknown city')} · {property.type ?? tx('Type inconnu', 'Unknown type')} · {tx('Revue', 'Review')}: {statusLabel(status, language)} · {assessment.score === null ? tx('Score indisponible', 'Score unavailable') : `${assessment.score}/100`}</Text>
              {assessment.signals.length ? assessment.signals.slice(0, 5).map((signal, index) => (
                <View key={`${signal.kind}-${index}`} style={{ marginTop: 8 }}>
                  <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '600' }}>{signal.reason}</Text>
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 3 }}>{signal.data.join(' · ')} · {tx('Confiance', 'Confidence')}: {signal.confidence}</Text>
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>{signal.recommendation}</Text>
                </View>
              )) : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 6 }}>{tx('Aucun signal détecté par les contrôles locaux disponibles.', 'No signal found by the available local checks.')}</Text>}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {button(tx('Marquer vérifié', 'Mark verified'), () => void reviewProperty(property.id, 'verified'), busyId === property.id)}
                {button(tx('À revoir', 'Review again'), () => void reviewProperty(property.id, 'review'), busyId === property.id)}
                {button(tx('Rejeter le signal', 'Reject signal'), () => void reviewProperty(property.id, 'rejected'), busyId === property.id, true)}
              </View>
            </View>
          );
        })}

        <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 22 }}>{tx('Signalements utilisateurs', 'User reports')}</Text>
        {data.reports.length ? data.reports.slice(0, 30).map(report => {
          const property = propertyById.get(report.property_id);
          const decision = reviewStatus(data.reviews, 'property_report', report.id);
          return (
            <View key={report.id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10, marginTop: 10 }}>
              <Text style={{ color: colors.onSurface, fontWeight: '700' }}>{property?.title ?? report.property_id} · {report.reason}</Text>
              <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 4 }}>{report.message} · {statusLabel(decision === 'pending' && report.status === 'RESOLVED' ? 'review' : decision, language)}</Text>
              {report.status === 'OPEN' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {button(tx('Confirmer le signalement', 'Confirm report'), () => void reviewReport(report.id, 'confirmed'), busyId === report.id)}
                {button(tx('Rejeter le signalement', 'Reject report'), () => void reviewReport(report.id, 'rejected'), busyId === report.id, true)}
              </View> : null}
            </View>
          );
        }) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 7 }}>{tx('Aucun signalement.', 'No reports.')}</Text>}

        <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 22 }}>{tx('Historique récent des vérifications', 'Recent review history')}</Text>
        {data.reviews.slice(0, 10).map(review => (
          <Text key={review.id} style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 6 }}>
            {statusLabel(reviewStatus([review], review.entity, review.entityId ?? ''), language)} · {review.entityId} · {review.actorName ?? review.actorId ?? tx('Administrateur', 'Administrator')} · {new Date(review.createdAt).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US')}
          </Text>
        ))}
      </> : null}
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, lineHeight: 15, marginTop: 14 }}>{tx('Le score est explicable et heuristique, jamais une preuve de fraude. Une décision finale exige une vérification humaine. Les comparables de prix ne sont pas calculés faute de type de transaction explicite dans le schéma.', 'The score is explainable and heuristic, never proof of fraud. Final decisions require human review. Price comparables are not calculated because the schema has no explicit transaction type.')}</Text>
    </View>
  );
};

export { AgentSmartTrustPanel, AdminSmartTrustPanel };
