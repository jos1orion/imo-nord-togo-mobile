import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useApp } from '../context/AppContext';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';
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
  const tx = (fr: string, en: string) => language === 'fr' ? fr : en;
  const notificationSignature = notifications.map(item => item.id).join('|');
  const userId = currentUser?.id;

  const cities = useMemo(() => [...new Set(properties.map(property => property.city?.trim()).filter((value): value is string => Boolean(value)))].sort(), [properties]);
  const neighborhoods = useMemo(() => [...new Set(properties
    .filter(property => !selectedCities.length || selectedCities.includes(property.city))
    .map(property => property.neighborhood?.trim()).filter((value): value is string => Boolean(value)))].sort(), [properties, selectedCities]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void loadSmartAlertHistory(AsyncStorage, userId).then(value => { if (active) setHistory(value); });
    return () => { active = false; };
  }, [userId, notificationSignature]);

  const reset = () => {
    setEditingId(null);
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
    const [parsedMinPrice, parsedMaxPrice, parsedMinBedrooms, parsedMinBathrooms, parsedMinArea, parsedMaxArea] = values as (number | null)[];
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
    <TouchableOpacity key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={{ paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, backgroundColor: selected ? colors.primary : colors.surfaceAlt, borderWidth: 1, borderColor: selected ? colors.primary : colors.border }}>
      <Text style={{ color: selected ? colors.onPrimary : colors.onSurface, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  );
  const field = (label: string, value: string, setValue: (next: string) => void, placeholder: string) => (
    <View style={{ flex: 1, minWidth: 118 }} key={label}>
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12 }}>{label}</Text>
      <TextInput value={value} onChangeText={setValue} keyboardType="numeric" placeholder={placeholder} placeholderTextColor={colors.onSurfaceMuted} style={{ color: colors.onSurface, backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginTop: 5 }} />
    </View>
  );
  const activeAlerts = currentUser ? searchAlerts.filter(alert => alert.userId === currentUser.id) : [];
  const accountSavedSearches = currentUser ? savedSearches.filter(search => search.userId === currentUser.id) : [];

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
    <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 16, marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primaryContainer }}>
          <Ionicons name="notifications-outline" size={19} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.onSurface, fontWeight: '800', fontSize: 17 }}>{tx('Smart Alerts', 'Smart Alerts')}</Text>
          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 2 }}>{tx('Alertes de recherche et de favoris', 'Saved search and favorite alerts')}</Text>
        </View>
      </View>

      <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 18 }}>{tx('Vos alertes', 'Your alerts')}</Text>
      {activeAlerts.length ? activeAlerts.map(alert => (
        <View key={alert.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.onSurface, fontWeight: '600' }}>{alert.label}</Text>
            <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>
              {tx('Budget', 'Budget')}: {alert.filters.minPrice?.toLocaleString() ?? '—'} – {alert.filters.maxPrice?.toLocaleString() ?? '—'} FCFA · {tx(alert.active ? 'Active' : 'Désactivée', alert.active ? 'Active' : 'Disabled')}
            </Text>
          </View>
          <Switch
            value={alert.active && (alert.filters.frequency ?? 'immediate') !== 'off'}
            onValueChange={value => void toggleAlert(alert, value)}
            disabled={saving}
            accessibilityLabel={tx(`Activer l’alerte ${alert.label}`, `Enable alert ${alert.label}`)}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.surface}
          />
          <TouchableOpacity onPress={() => edit(alert)} accessibilityRole="button"><Text style={{ color: colors.primary, fontWeight: '700' }}>{tx('Modifier', 'Edit')}</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => void deleteSearchAlert(alert.id).catch(deleteError => setError(deleteError instanceof Error ? deleteError.message : tx('Suppression impossible.', 'Could not delete alert.')))} accessibilityRole="button"><Text style={{ color: colors.danger, fontWeight: '700' }}>×</Text></TouchableOpacity>
        </View>
      )) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 7 }}>{tx('Aucune alerte enregistrée.', 'No alerts saved yet.')}</Text>}

      {accountSavedSearches.length ? <>
        <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 17 }}>{tx('Recherches enregistrées', 'Saved searches')}</Text>
        {accountSavedSearches.slice(0, 10).map(saved => {
          const matchingAlert = activeAlerts.find(alert => alert.filters.savedSearchId === saved.id);
          return <View key={saved.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.onSurface, fontWeight: '600' }}>{saved.label}</Text>
              <Text numberOfLines={1} style={{ color: colors.onSurfaceMuted, fontSize: 11, marginTop: 2 }}>{saved.query || tx('Critères structurés', 'Structured criteria')}</Text>
            </View>
            <TouchableOpacity disabled={saving} onPress={() => void activateSavedSearch(saved)} accessibilityRole="button">
              <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>{matchingAlert ? tx('Gérer', 'Manage') : tx('Activer', 'Enable')}</Text>
            </TouchableOpacity>
          </View>;
        })}
      </> : null}

      <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 18 }}>{editingId ? tx('Modifier les critères', 'Edit criteria') : tx('Créer une alerte', 'Create an alert')}</Text>
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 10 }}>{tx('Type de bien', 'Property type')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 }}>
        {types.map(type => chip(type === 'ALL' ? tx('Tous', 'All') : type, selectedType === type, () => setSelectedType(type)))}
      </View>

      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 12 }}>{tx('Villes', 'Cities')}</Text>
      {cities.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 }}>{cities.map(city => chip(city, selectedCities.includes(city), () => toggleValue(city, selectedCities, setSelectedCities)))}</View>
        : <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 5 }}>{tx('Les villes seront proposées après chargement des biens.', 'Cities will appear when property data loads.')}</Text>}
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 12 }}>{tx('Quartiers', 'Neighborhoods')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 }}>{neighborhoods.map(value => chip(value, selectedNeighborhoods.includes(value), () => toggleValue(value, selectedNeighborhoods, setSelectedNeighborhoods)))}</View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: 13 }}>
        {field(tx('Budget min. FCFA', 'Min budget XOF'), minPrice, setMinPrice, '0')}
        {field(tx('Budget max. FCFA', 'Max budget XOF'), maxPrice, setMaxPrice, '—')}
        {field(tx('Chambres min.', 'Min bedrooms'), minBedrooms, setMinBedrooms, '—')}
        {field(tx('Salles de bain min.', 'Min bathrooms'), minBathrooms, setMinBathrooms, '—')}
        {field(tx('Surface min. m²', 'Min area m²'), minArea, setMinArea, '—')}
        {field(tx('Surface max. m²', 'Max area m²'), maxArea, setMaxArea, '—')}
      </View>

      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 12 }}>{tx('Transaction', 'Transaction')}</Text>
      <View style={{ flexDirection: 'row', gap: 7, marginTop: 7 }}>
        {chip(tx('Toutes', 'Any'), intent === null, () => setIntent(null))}
        {chip(tx('Vente', 'Sale'), intent === 'sale', () => setIntent('sale'))}
        {chip(tx('Location', 'Rent'), intent === 'rent', () => setIntent('rent'))}
      </View>
      {intent ? <Text style={{ color: colors.warning, fontSize: 12, marginTop: 7 }}>{tx('Le schéma actuel ne stocke pas le type vente/location ; les biens sans cette donnée ne déclencheront pas cette alerte.', 'The current schema has no sale/rent field; listings without that data will not trigger this alert.')}</Text> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
        <Text style={{ color: colors.onSurface, flex: 1 }}>{tx('Suivre les baisses de prix et changements de mes favoris', 'Track price and availability changes for favorites')}</Text>
        <Switch value={watchFavorites} onValueChange={setWatchFavorites} trackColor={{ false: colors.border, true: colors.primary }} thumbColor={colors.surface} />
      </View>
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 8 }}>{tx('Fréquence', 'Frequency')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 7 }}>
        {frequencies.map(value => chip(value === 'immediate' ? tx('Immédiat', 'Immediate') : value === 'daily' ? tx('Résumé quotidien', 'Daily digest') : tx('Désactivé', 'Off'), frequency === value, () => setFrequency(value)))}
      </View>

      {error ? <Text accessibilityRole="alert" style={{ color: colors.danger, marginTop: 10 }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 }}>
        <TouchableOpacity onPress={() => void save()} disabled={saving} accessibilityRole="button" style={{ backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {saving ? <ActivityIndicator size="small" color={colors.onPrimary} /> : null}
          <Text style={{ color: colors.onPrimary, fontWeight: '700' }}>{editingId ? tx('Enregistrer', 'Save') : tx('Créer l’alerte', 'Create alert')}</Text>
        </TouchableOpacity>
        {editingId ? <TouchableOpacity onPress={reset} style={{ paddingHorizontal: 12, justifyContent: 'center' }}><Text style={{ color: colors.onSurfaceMuted }}>{tx('Annuler', 'Cancel')}</Text></TouchableOpacity> : null}
      </View>

      <Text style={{ color: colors.onSurface, fontWeight: '700', marginTop: 20 }}>{tx('Alertes récentes', 'Recent alerts')}</Text>
      {history.length ? history.slice(0, 5).map(item => (
        <View key={item.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text style={{ color: colors.onSurface, fontWeight: '600' }}>{item.propertyTitle || tx('Bien suivi', 'Watched property')}</Text>
          <Text style={{ color: colors.onSurfaceMuted, fontSize: 12, marginTop: 3 }}>
            {item.kind === 'price_drop' ? tx('Baisse de prix', 'Price drop') : item.kind === 'availability_change' ? tx('Disponibilité modifiée', 'Availability changed') : item.kind === 'important_change' ? tx('Annonce modifiée', 'Listing changed') : tx('Nouveau bien', 'New listing')} · {new Date(item.createdAt).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US')}
          </Text>
        </View>
      )) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 7 }}>{tx('Les correspondances apparaîtront ici après la synchronisation des biens.', 'Matches appear here after property data syncs.')}</Text>}
      <Text style={{ color: colors.onSurfaceMuted, fontSize: 11, lineHeight: 16, marginTop: 12 }}>{tx('Les alertes sont évaluées lorsque l’application synchronise les annonces. La notification système dépend des permissions Android/iOS ; sur Web, les alertes restent visibles dans l’application. La déduplication est locale à cet appareil.', 'Alerts are evaluated when the app syncs listings. System notifications depend on Android/iOS permissions; on Web, alerts remain in-app. Deduplication is local to this device.')}</Text>
    </View>
  );
};

export default SmartAlertsPanel;
