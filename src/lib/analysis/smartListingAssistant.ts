import type { PropertyType } from '../../types';

export type ListingAssistantInput = {
  title?: string;
  description?: string;
  type?: PropertyType;
  price?: number;
  city?: string;
  neighborhood?: string;
  location?: string;
  area?: number;
  bedrooms?: number;
  bathrooms?: number;
  features?: string[];
  amenities?: string[];
  images?: string[];
};

export type ListingSuggestion = {
  field: 'title' | 'description' | 'keywords';
  value: string | string[];
  source: 'existing_data' | 'text_correction';
};

const TYPE_LABELS: Record<PropertyType, string> = {
  house: 'Maison',
  apartment: 'Appartement',
  land: 'Terrain',
  shop: 'Boutique',
};

export const correctListingText = (value: string): string => value
  .replace(/\s+/g, ' ')
  .replace(/\s+([,.;!?])/g, '$1')
  .replace(/([,;])(?=\S)/g, '$1 ')
  .trim();

export const generateListingTitles = (input: ListingAssistantInput): string[] => {
  const details = [
    input.area && input.area > 0 ? `${input.area} m²` : null,
    input.bedrooms !== undefined ? `${input.bedrooms} ch.` : null,
    input.bathrooms !== undefined ? `${input.bathrooms} sdb` : null,
  ].filter((value): value is string => Boolean(value));
  const location = [input.neighborhood?.trim(), input.city?.trim()].filter(Boolean).join(', ');
  const core = [input.type ? TYPE_LABELS[input.type] : null, ...details, location || null]
    .filter((value): value is string => Boolean(value))
    .join(' — ');
  const title = correctListingText(core);
  if (!title) return [];
  return [...new Set([title, input.title ? correctListingText(input.title) : ''].filter(Boolean))].slice(0, 2);
};

export const improveListingDescription = (input: ListingAssistantInput): string =>
  correctListingText(input.description ?? '');

export const suggestListingKeywords = (input: ListingAssistantInput): string[] => {
  const source = [
    input.title,
    input.description,
    input.city,
    input.neighborhood,
    input.location,
    ...(input.features ?? []),
    ...(input.amenities ?? []),
  ].filter((value): value is string => Boolean(value?.trim())).join(' ');
  const stopWords = new Set(['avec', 'dans', 'pour', 'une', 'des', 'les', 'sur', 'cette', 'bien', 'situé', 'situe']);
  return [...new Set((source.match(/[\p{L}\p{N}]{3,}/gu) ?? [])
    .map(word => word.toLocaleLowerCase())
    .filter(word => !stopWords.has(word)))].slice(0, 12);
};

export const validateListingInput = (input: ListingAssistantInput) => {
  const missingFields: string[] = [];
  const contradictions: string[] = [];
  if (!input.type) missingFields.push('Type du bien');
  if (!input.city?.trim()) missingFields.push('Ville');
  if (!input.price || input.price <= 0) missingFields.push('Prix');
  if (!input.description?.trim()) missingFields.push('Description');
  if (!input.images?.length) missingFields.push('Photos');
  if (input.price !== undefined && input.price < 0) contradictions.push('Le prix ne peut pas être négatif.');
  if (input.area !== undefined && input.area < 0) contradictions.push('La surface ne peut pas être négative.');
  if (input.bedrooms !== undefined && input.bedrooms < 0) contradictions.push('Le nombre de chambres ne peut pas être négatif.');
  if (input.bathrooms !== undefined && input.bathrooms < 0) contradictions.push('Le nombre de salles de bain ne peut pas être négatif.');
  if (input.type === 'land' && ((input.bedrooms ?? 0) > 0 || (input.bathrooms ?? 0) > 0)) {
    contradictions.push('Vérifiez les chambres/salles de bain indiquées pour un terrain.');
  }
  const suggestions: ListingSuggestion[] = [];
  if (input.title && correctListingText(input.title) !== input.title.trim()) {
    suggestions.push({ field: 'title', value: correctListingText(input.title), source: 'text_correction' });
  }
  if (input.description && improveListingDescription(input) !== input.description.trim()) {
    suggestions.push({ field: 'description', value: improveListingDescription(input), source: 'text_correction' });
  }
  return {
    hasIssues: missingFields.length > 0 || contradictions.length > 0,
    missingFields,
    contradictions,
    suggestions,
  };
};

export const buildListingPreview = (input: ListingAssistantInput) => ({
  title: input.title?.trim() ?? '',
  description: input.description?.trim() ?? '',
  price: input.price,
  city: input.city?.trim() ?? '',
  images: input.images ?? [],
  features: [...(input.features ?? []), ...(input.amenities ?? [])],
});
