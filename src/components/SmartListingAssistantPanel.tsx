import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemeColors, type ThemePalette } from '../theme/useThemedStyles';
import { buildListingPreview, generateListingTitles, improveListingDescription, suggestListingKeywords, validateListingInput, type ListingAssistantInput } from '../lib/analysis/smartListingAssistant';

type Props = {
  visible: boolean;
  input: ListingAssistantInput;
  onClose: () => void;
  onApply: (updates: { title?: string; description?: string; amenities?: string }) => void;
};

export const SmartListingAssistantPanel = ({ visible, input, onClose, onApply }: Props) => {
  const colors = useThemeColors() as ThemePalette;
  const [titleDraft, setTitleDraft] = useState(() => generateListingTitles(input)[0] ?? input.title ?? '');
  const [descriptionDraft, setDescriptionDraft] = useState(() => improveListingDescription(input) || input.description || '');
  const [selectedKeywords, setSelectedKeywords] = useState<string[]>([]);
  const [keywordsDraft, setKeywordsDraft] = useState('');
  const titles = useMemo(() => generateListingTitles(input), [input]);
  const keywords = useMemo(() => suggestListingKeywords(input), [input]);
  const validation = useMemo(() => validateListingInput(input), [input]);
  const preview = useMemo(() => buildListingPreview({ ...input, title: titleDraft, description: descriptionDraft }), [descriptionDraft, input, titleDraft]);

  const toggleKeyword = (keyword: string) => {
    const next = selectedKeywords.includes(keyword)
      ? selectedKeywords.filter(item => item !== keyword)
      : [...selectedKeywords, keyword];
    setSelectedKeywords(next);
    setKeywordsDraft(next.join(', '));
  };
  const applyKeywords = () => {
    const chosen = keywordsDraft.split(',').map(value => value.trim()).filter(Boolean);
    const current = descriptionDraft.trim();
    const nextDescription = [current, chosen.join(', ')].filter(Boolean).join(current && chosen.length ? '\n\n' : '');
    setDescriptionDraft(nextDescription);
    onApply({ description: nextDescription });
  };
  const fieldStyle = { color: colors.onSurface, backgroundColor: colors.surfaceAlt, borderColor: colors.border, borderWidth: 1, borderRadius: 10, padding: 11, marginTop: 7 } as const;
  const primaryButton = { backgroundColor: colors.primary, padding: 12, borderRadius: 10, alignItems: 'center' as const, marginTop: 10 };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.48)' }}>
        <View style={{ maxHeight: '92%', backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <Text style={{ color: colors.onSurface, fontSize: 18, fontWeight: '700' }}>Assistant de rédaction</Text>
            <TouchableOpacity onPress={onClose} accessibilityRole="button"><Text style={{ color: colors.primary, fontWeight: '600' }}>Fermer</Text></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={{ color: colors.onSurfaceMuted, lineHeight: 20 }}>Les suggestions utilisent uniquement les informations déjà saisies. Rien n&apos;est publié automatiquement.</Text>
            {validation.missingFields.length > 0 ? <Text style={{ color: colors.warning, marginTop: 12 }}>Informations manquantes : {validation.missingFields.join(', ')}</Text> : null}
            {validation.contradictions.map(issue => <Text key={issue} style={{ color: colors.danger, marginTop: 8 }}>{issue}</Text>)}

            <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 16 }}>Titre proposé · modifiable</Text>
            {titles.length ? titles.map((title, index) => (
              <TouchableOpacity key={`${title}-${index}`} onPress={() => setTitleDraft(title)} style={{ padding: 8, marginTop: 5, borderRadius: 8, backgroundColor: colors.surfaceAlt }}>
                <Text style={{ color: colors.onSurface }}>{title}</Text>
              </TouchableOpacity>
            )) : <Text style={{ color: colors.onSurfaceMuted, marginTop: 6 }}>Saisissez au moins le type du bien ou sa ville pour proposer un titre.</Text>}
            <TextInput value={titleDraft} onChangeText={setTitleDraft} style={fieldStyle} placeholder="Titre" placeholderTextColor={colors.onSurfaceMuted} accessibilityLabel="Titre proposé modifiable" />
            <TouchableOpacity onPress={() => onApply({ title: titleDraft })} disabled={!titleDraft.trim()} style={[primaryButton, { opacity: titleDraft.trim() ? 1 : 0.5 }]}>
              <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>Utiliser ce titre</Text>
            </TouchableOpacity>

            <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 18 }}>Description corrigée · modifiable</Text>
            <TextInput value={descriptionDraft} onChangeText={setDescriptionDraft} style={[fieldStyle, { minHeight: 110, textAlignVertical: 'top' }]} multiline placeholder="Description corrigée" placeholderTextColor={colors.onSurfaceMuted} accessibilityLabel="Description proposée modifiable" />
            <TouchableOpacity onPress={() => onApply({ description: descriptionDraft })} disabled={!descriptionDraft.trim()} style={[primaryButton, { opacity: descriptionDraft.trim() ? 1 : 0.5 }]}>
              <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>Utiliser cette description</Text>
            </TouchableOpacity>

            <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 18 }}>Mots-clés tirés de vos informations</Text>
            {keywords.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 8 }}>
              {keywords.map(keyword => {
                const selected = selectedKeywords.includes(keyword);
                return <TouchableOpacity key={keyword} onPress={() => toggleKeyword(keyword)} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 20, backgroundColor: selected ? colors.primary : colors.surfaceAlt }}>
                  <Text style={{ color: selected ? colors.onPrimary : colors.onSurface }}>{keyword}</Text>
                </TouchableOpacity>;
              })}
            </View> : <Text style={{ color: colors.onSurfaceMuted, marginTop: 6 }}>Aucun mot-clé disponible dans les informations saisies.</Text>}
            {keywords.length ? <TextInput value={keywordsDraft} onChangeText={setKeywordsDraft} style={fieldStyle} placeholder="Modifier les mots-clés, séparés par des virgules" placeholderTextColor={colors.onSurfaceMuted} accessibilityLabel="Mots-clés proposés modifiables" /> : null}
            {selectedKeywords.length > 0 ? <TouchableOpacity onPress={applyKeywords} style={primaryButton}>
              <Text style={{ color: colors.onPrimary, fontWeight: '600' }}>Ajouter à la description</Text>
            </TouchableOpacity> : null}

            <Text style={{ color: colors.onSurface, fontWeight: '600', marginTop: 20 }}>Aperçu</Text>
            <View style={{ padding: 12, borderRadius: 10, backgroundColor: colors.surfaceAlt, marginTop: 7, marginBottom: 20 }}>
              <Text style={{ color: colors.onSurface, fontSize: 16, fontWeight: '700' }}>{preview.title || 'Sans titre'}</Text>
              <Text style={{ color: colors.onSurfaceMuted, marginTop: 8 }}>{preview.city || input.location || 'Localisation non renseignée'}</Text>
              <Text style={{ color: colors.onSurface, marginTop: 10 }}>{preview.description || 'Aucune description'}</Text>
              {preview.features.length ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 10 }}>{preview.features.join(' · ')}</Text> : null}
              {preview.images.length ? <Text style={{ color: colors.onSurfaceMuted, marginTop: 8 }}>{preview.images.length} photo(s) ajoutée(s)</Text> : null}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
