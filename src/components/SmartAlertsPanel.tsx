import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '../context/AppContext';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';
import { RADIUS, SPACING, getShadowStyle } from '../theme/spacing';
import type { PropertyType, SearchAlert } from '../types';
import { loadSmartAlertHistory } from '../lib/analysis/smartAlertsData';
import type { SmartAlertEvent } from '../lib/analysis/smartAlerts';

const types: (PropertyType | 'ALL')[] = ['ALL', 'house', 'apartment', 'land', 'shop'];
const frequencies = ['immediate', 'daily', 'off'] as const;

const SmartAlertsPanel = () => {
  const {
    currentUser, properties, searchAlerts, savedSearches, createSearchAlert, updateSearchAlert, deleteSearchAlert,
    notifications, language,
  } = useApp();
  const colors = useThemeColors() as ThemePalette;
  const [showForm, setShowForm] = useState(false);
  const [showAllAlerts, setShowAllAlerts] = useState(false);
  const [showSavedAndHistory, setShowSavedAndHistory] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedType, setSelectedType] = useState<PropertyType | 'ALL'>('ALL');
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [selectedNeighborhoods, setSelectedNeighborhoods] = useState<string[]>([]);
  const [frequency, setFrequency] = useState<(typeof frequencies)[number]>('immediate');
  const [intent, setIntent] = useState<'sale' | 'rent' | null>(null);
  const [watchFavorites, setWatchFavorites] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minBedrooms, setMinBedrooms] = useState('');
  const [minBathrooms, setMinBathrooms] = useState('');
  const [minArea, setMinArea] = useState('');
  const [maxArea, setMaxArea] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SmartAlertEvent[]>([]);
  const tx = (fr: string, en: string) => (language === 'fr' ? fr : en);
  const notificationSignature = notifications.map(item => item.id).join('|');
  const userId = currentUser?.id;

  const cities = useMemo(
    () => [...new Set(properties.map(property => property.city?.trim()).filter((value): value is string => Boolean(value)))].sort(),
    [properties]
  );
  const neighborhoods = useMemo(
    () =>
      [
        ...new Set(
          properties
            .filter(property => !selectedCities.length || selectedCities.includes(property.city))
            .map(property => property.neighborhood?.trim())
            .filter((value): value is string => Boolean(value))
        ),
      ].sort(),
    [properties, selectedCities]
  );

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void loadSmartAlertHistory(AsyncStorage, userId).then(value => {
      if (active) setHistory(value);
    });
    return () => {
      active = false;
    };
  }, [userId, notificationSignature]);

  const reset = () => {
    setEditingId(null);
    setShowForm(false);
    setSelectedType('ALL');
    setSelectedCities([]);
    setSelectedNeighborhoods([]);
    setFrequency('immediate');
    setIntent(null);
    setWatchFavorites(false);
    setMinPrice('');
    setMaxPrice('');
    setMinBedrooms('');
    setMinBathrooms('');
    setMinArea('');
    setMaxArea('');
    setError(null);
  };

  const edit = (alert: SearchAlert) => {
    setEditingId(alert.id);
    setShowForm(true);
    setSelectedType(alert.type);
    setSelectedCities(alert.filters.city ?? []);
    setSelectedNeighborhoods(alert.filters.neighborhood ?? []);
    setFrequency(alert.filters.frequency ?? (alert.active ? 'immediate' : 'off'));
    setIntent(alert.filters.transactionIntent ?? null);
    setWatchFavorites(Boolean(alert.filters.watchFavorites));
    setMinPrice(alert.filters.minPrice == null ? '' : String(alert.filters.minPrice));
    setMaxPrice(alert.filters.maxPrice == null ? '' : String(alert.filters.maxPrice));
    setMinBedrooms(alert.filters.minBedrooms == null ? '' : String(alert.filters.minBedrooms));
    setMinBathrooms(alert.filters.minBathrooms == null ? '' : String(alert.filters.minBathrooms));
    setMinArea(alert.filters.minArea == null ? '' : String(alert.filters.minArea));
    setMaxArea(alert.filters.maxArea == null ? '' : String(alert.filters.maxArea));
  };

  const save = async () => {
    if (!currentUser) return;
    const numeric = (value: string) => {
      if (!value.trim()) return null;
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
    };
    const values = [minPrice, maxPrice, minBedrooms, minBathrooms, minArea, maxArea].map(numeric);
    if (values.some(value => value === undefined)) {
      setError(tx('Saisissez des nombres positifs valides.', 'Enter valid non-negative numbers.'));
      return;
    }
    const [parsedMinPrice, parsedMaxPrice, parsedMinBedrooms, parsedMinBathrooms, parsedMinArea, parsedMaxArea] =
      values as (number | null)[];
    if (parsedMinPrice != null && parsedMaxPrice != null && parsedMinPrice > parsedMaxPrice) {
      setError(tx('Le budget minimum dépasse le maximum.', 'Minimum budget exceeds maximum.'));
      return;
    }
    if (parsedMinArea != null && parsedMaxArea != null && parsedMinArea > parsedMaxArea) {
      setError(tx('La surface minimale dépasse le maximum.', 'Minimum area exceeds maximum.'));
      return;
    }
    const filters = {
      minPrice: parsedMinPrice,
      maxPrice: parsedMaxPrice,
      minBedrooms: parsedMinBedrooms,
      minBathrooms: parsedMinBathrooms,
      minArea: parsedMinArea,
      maxArea: parsedMaxArea,
      city: selectedCities,
      neighborhood: selectedNeighborhoods,
      transactionIntent: intent,
      frequency,
      watchFavorites,
    };
    const label = [selectedType === 'ALL' ? tx('Tous types', 'All types') : selectedType, ...selectedCities].join(' · ');
    setSaving(true);
    setError(null);
    try {
      if (editingId) await updateSearchAlert(editingId, { label, type: selectedType, filters, active: frequency !== 'off' });
      else await createSearchAlert({ userId: currentUser.id, label, type: selectedType, filters, active: frequency !== 'off' });
      reset();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : tx('Enregistrement impossible.', 'Could not save alert.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleAlert = async (alert: SearchAlert, active: boolean) => {
    setSaving(true);
    setError(null);
    const nextFrequency = active ? 'immediate' : 'off';
    try {
      await updateSearchAlert(alert.id, {
        active,
        filters: { ...alert.filters, frequency: nextFrequency },
      });
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : tx('Modification impossible.', 'Could not update alert.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleValue = (value: string, selected: string[], setSelected: (items: string[]) => void) => {
    setSelected(selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]);
  };

  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <TouchableOpacity
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={{
        paddingHorizontal: 11,
        paddingVertical: 7,
        borderRadius: RADIUS.full,
        backgroundColor: selected ? colors.primary : colors.surface,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
      }}
    >
      <Text style={{ color: selected ? colors.onPrimary : colors.onSurface, fontSize: 12, fontWeight: '600' }}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const field = (label: string, value: string, setValue: (next: string) => void, placeholder: string) => (
    <View style={{ flex: 1, minWidth: 118 }} key={label}>
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, fontWeight: '600' }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        keyboardType="numeric"
        placeholder={placeholder}
        placeholderTextColor={colors.onSurfaceMuted}
        style={{
          color: colors.onSurface,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: RADIUS.sm,
          paddingHorizontal: 10,
          paddingVertical: 8,
          marginTop: 4,
          fontSize: 13,
          fontWeight: '600',
        }}
      />
    </View>
  );

  const activeAlerts = currentUser ? searchAlerts.filter(alert => alert.userId === currentUser.id) : [];
  const accountSavedSearches = currentUser ? savedSearches.filter(search => search.userId === currentUser.id) : [];
  const visibleAlerts = showAllAlerts ? activeAlerts : activeAlerts.slice(0, 3);

  const activateSavedSearch = async (saved: (typeof accountSavedSearches)[number]) => {
    const existing = activeAlerts.find(alert => alert.filters.savedSearchId === saved.id);
    if (existing) {
      edit(existing);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await createSearchAlert({
        userId: currentUser!.id,
        label: saved.label,
        type: saved.type,
        active: true,
        filters: {
          ...saved.filters,
          city: saved.criteria?.city ? [saved.criteria.city] : [],
          neighborhood: saved.criteria?.neighborhood ? [saved.criteria.neighborhood] : [],
          transactionIntent: saved.criteria?.transactionIntent ?? null,
          query: saved.criteria?.isInterpreted ? saved.criteria.residualQuery : saved.query,
          savedSearchId: saved.id,
          frequency: 'immediate',
          watchFavorites: false,
        },
      });
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : tx('Enregistrement impossible.', 'Could not save alert.'));
    } finally {
      setSaving(false);
    }
  };

  if (!currentUser) return null;

  return (
    <View style={{
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: RADIUS.xl,
      padding: SPACING.lg,
      marginTop: SPACING.lg,
      ...getShadowStyle(colors.shadow, 6, 16, 0.06, 2),
    }}>
      {/* ── En-tête VIP ── */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <View style={{
            width: 38,
            height: 38,
            borderRadius: RADIUS.md,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primaryContainer,
          }}>
            <Ionicons name="notifications-outline" size={19} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ color: colors.onSurface, fontWeight: '800', fontSize: 17 }}>Smart Alerts</Text>
              {activeAlerts.length > 0 ? (
                <View style={{
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  borderRadius: RADIUS.full,
                  backgroundColor: colors.primaryContainer,
                }}>
                  <Text style={{ color: colors.onPrimaryContainer, fontSize: 11, fontWeight: '700' }}>
                    {activeAlerts.length}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 1 }} numberOfLines={1}>
              {tx('Alertes de recherche et favoris', 'Saved search and favorite alerts')}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={() => {
            if (showForm) reset();
            else setShowForm(true);
          }}
          accessibilityRole="button"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: RADIUS.full,
            backgroundColor: showForm ? colors.surfaceAlt : colors.primary,
            borderWidth: showForm ? 1 : 0,
            borderColor: colors.border,
          }}
        >
          <Ionicons
            name={showForm ? 'close' : 'add'}
            size={15}
            color={showForm ? colors.onSurface : colors.onPrimary}
          />
          <Text style={{ color: showForm ? colors.onSurface : colors.onPrimary, fontSize: 12, fontWeight: '700' }}>
            {showForm ? tx('Fermer', 'Close') : tx('Créer', 'Create')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* ── Liste compacte des alertes actives ── */}
      <View style={{ marginTop: 14, gap: 8 }}>
        {visibleAlerts.length ? visibleAlerts.map(alert => {
          const isEnabled = alert.active && (alert.filters.frequency ?? 'immediate') !== 'off';
          return (
            <View
              key={alert.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 11,
                borderRadius: RADIUS.md,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '700' }} numberOfLines={1}>
                  {alert.label}
                </Text>
                <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 2 }} numberOfLines={1}>
                  {tx('Budget', 'Budget')}: {alert.filters.minPrice?.toLocaleString() ?? '—'} – {alert.filters.maxPrice?.toLocaleString() ?? '—'} FCFA
                </Text>
              </View>
              <Switch
                value={isEnabled}
                onValueChange={value => void toggleAlert(alert, value)}
                disabled={saving}
                accessibilityLabel={tx(`Activer l’alerte ${alert.label}`, `Enable alert ${alert.label}`)}
                trackColor={{ false: colors.border, true: colors.primary }}
                thumbColor={colors.surface}
              />
              <TouchableOpacity
                onPress={() => edit(alert)}
                accessibilityRole="button"
                accessibilityLabel={tx('Modifier', 'Edit')}
                style={{ padding: 6 }}
              >
                <Ionicons name="create-outline" size={17} color={colors.primary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() =>
                  void deleteSearchAlert(alert.id).catch(deleteError =>
                    setError(deleteError instanceof Error ? deleteError.message : tx('Suppression impossible.', 'Could not delete alert.'))
                  )
                }
                accessibilityRole="button"
                accessibilityLabel={tx('Supprimer', 'Delete')}
                style={{ padding: 6 }}
              >
                <Ionicons name="trash-outline" size={17} color={colors.danger} />
              </TouchableOpacity>
            </View>
          );
        }) : (
          <Text style={{ color: colors.onSurfaceMuted, fontSize: 13 }}>
            {tx('Aucune alerte enregistrée. Appuyez sur « Créer » pour être notifié.', 'No alerts saved yet. Tap "Create" to get notified.')}
          </Text>
        )}

        {activeAlerts.length > 3 ? (
          <TouchableOpacity onPress={() => setShowAllAlerts(prev => !prev)} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
            <Text style={{ color: colors.primary, fontSize: 12, fontWeight: '700' }}>
              {showAllAlerts ? tx('Afficher moins', 'Show less') : tx(`Voir toutes (${activeAlerts.length})`, `Show all (${activeAlerts.length})`)}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {/* ── Formulaire de création / édition (dépliable) ── */}
      {showForm ? (
        <View style={{
          marginTop: 14,
          padding: 12,
          borderRadius: RADIUS.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceMuted,
        }}>
          <Text style={{ color: colors.onSurface, fontWeight: '800', fontSize: 14 }}>
            {editingId ? tx('Modifier les critères', 'Edit criteria') : tx('Nouvelle alerte VIP', 'New VIP alert')}
          </Text>
          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '600', marginTop: 10 }}>
            {tx('Type de bien', 'Property type')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
            {types.map(type => chip(type === 'ALL' ? tx('Tous', 'All') : type, selectedType === type, () => setSelectedType(type)))}
          </View>

          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '600', marginTop: 12 }}>
            {tx('Villes', 'Cities')}
          </Text>
          {cities.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
              {cities.map(city => chip(city, selectedCities.includes(city), () => toggleValue(city, selectedCities, setSelectedCities)))}
            </View>
          ) : (
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 5 }}>
              {tx('Les villes seront proposées après chargement des biens.', 'Cities will appear when property data loads.')}
            </Text>
          )}

          {neighborhoods.length ? (
            <>
              <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '600', marginTop: 12 }}>
                {tx('Quartiers', 'Neighborhoods')}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
                {neighborhoods.slice(0, 12).map(value =>
                  chip(value, selectedNeighborhoods.includes(value), () => toggleValue(value, selectedNeighborhoods, setSelectedNeighborhoods))
                )}
              </View>
            </>
          ) : null}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {field(tx('Budget min. FCFA', 'Min budget XOF'), minPrice, setMinPrice, '0')}
            {field(tx('Budget max. FCFA', 'Max budget XOF'), maxPrice, setMaxPrice, '—')}
            {field(tx('Chambres min.', 'Min bedrooms'), minBedrooms, setMinBedrooms, '—')}
            {field(tx('Salles de bain min.', 'Min bathrooms'), minBathrooms, setMinBathrooms, '—')}
            {field(tx('Surface min. m²', 'Min area m²'), minArea, setMinArea, '—')}
            {field(tx('Surface max. m²', 'Max area m²'), maxArea, setMaxArea, '—')}
          </View>

          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '600', marginTop: 12 }}>
            {tx('Transaction', 'Transaction')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 7, marginTop: 6 }}>
            {chip(tx('Toutes', 'Any'), intent === null, () => setIntent(null))}
            {chip(tx('Vente', 'Sale'), intent === 'sale', () => setIntent('sale'))}
            {chip(tx('Location', 'Rent'), intent === 'rent', () => setIntent('rent'))}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, gap: 10 }}>
            <Text style={{ color: colors.onSurface, flex: 1, fontSize: 12, fontWeight: '600' }}>
              {tx('Suivre les baisses de prix et changements des favoris', 'Track favorite price and status changes')}
            </Text>
            <Switch
              value={watchFavorites}
              onValueChange={setWatchFavorites}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.surface}
            />
          </View>

          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '600', marginTop: 10 }}>
            {tx('Fréquence', 'Frequency')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 }}>
            {frequencies.map(value =>
              chip(
                value === 'immediate' ? tx('Immédiat', 'Immediate') : value === 'daily' ? tx('Quotidien', 'Daily') : tx('Désactivé', 'Off'),
                frequency === value,
                () => setFrequency(value)
              )
            )}
          </View>

          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10, fontSize: 12 }}>{error}</Text> : null}

          <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 }}>
            <TouchableOpacity
              onPress={() => void save()}
              disabled={saving}
              accessibilityRole="button"
              style={{
                backgroundColor: colors.primary,
                borderRadius: RADIUS.md,
                paddingHorizontal: 16,
                paddingVertical: 10,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {saving ? <ActivityIndicator size="small" color={colors.onPrimary} /> : null}
              <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13 }}>
                {editingId ? tx('Enregistrer', 'Save') : tx('Créer l’alerte', 'Create alert')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={reset} style={{ paddingHorizontal: 12, justifyContent: 'center' }}>
              <Text style={{ color: colors.onSurfaceMuted, fontWeight: '600', fontSize: 13 }}>{tx('Annuler', 'Cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* ── Recherches enregistrées & Historique (repliable) ── */}
      {(accountSavedSearches.length > 0 || history.length > 0) ? (
        <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
          <TouchableOpacity
            onPress={() => setShowSavedAndHistory(prev => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded: showSavedAndHistory }}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '700' }}>
              {tx('Recherches & historique récent', 'Saved searches & recent history')}
            </Text>
            <Ionicons
              name={showSavedAndHistory ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.onSurfaceMuted}
            />
          </TouchableOpacity>

          {showSavedAndHistory ? (
            <View style={{ marginTop: 10, gap: 10 }}>
              {accountSavedSearches.length ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '700' }}>
                    {tx('Recherches enregistrées', 'Saved searches')}
                  </Text>
                  {accountSavedSearches.slice(0, 6).map(saved => {
                    const matchingAlert = activeAlerts.find(alert => alert.filters.savedSearchId === saved.id);
                    return (
                      <View
                        key={saved.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingVertical: 7,
                          borderBottomWidth: 1,
                          borderBottomColor: colors.border,
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ color: colors.onSurface, fontSize: 13, fontWeight: '600' }}>{saved.label}</Text>
                          <Text numberOfLines={1} style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 2 }}>
                            {saved.query || tx('Critères structurés', 'Structured criteria')}
                          </Text>
                        </View>
                        <TouchableOpacity disabled={saving} onPress={() => void activateSavedSearch(saved)} accessibilityRole="button">
                          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                            {matchingAlert ? tx('Gérer', 'Manage') : tx('Activer', 'Enable')}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {history.length ? (
                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, fontWeight: '700' }}>
                    {tx('Alertes récentes', 'Recent alerts')}
                  </Text>
                  {history.slice(0, 5).map(item => (
                    <View key={item.id} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                      <Text style={{ color: colors.onSurface, fontSize: 13, fontWeight: '600' }}>
                        {item.propertyTitle || tx('Bien suivi', 'Watched property')}
                      </Text>
                      <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 2 }}>
                        {item.kind === 'price_drop'
                          ? tx('Baisse de prix', 'Price drop')
                          : item.kind === 'availability_change'
                            ? tx('Disponibilité modifiée', 'Availability changed')
                            : item.kind === 'important_change'
                              ? tx('Annonce modifiée', 'Listing changed')
                              : tx('Nouveau bien', 'New listing')}{' '}
                        · {new Date(item.createdAt).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US')}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export default SmartAlertsPanel;
