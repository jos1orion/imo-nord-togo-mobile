import type { Property } from '../../types';

export type TrustRisk = 'consistent' | 'review' | 'high_risk' | 'insufficient';
export type TrustConfidence = 'low' | 'medium' | 'high';
export type TrustSignalKind =
  | 'missing_information'
  | 'duplicate_title'
  | 'similar_title'
  | 'copied_description'
  | 'similar_description'
  | 'possible_duplicate'
  | 'price_anomaly'
  | 'invalid_area'
  | 'invalid_room_count'
  | 'land_room_mismatch'
  | 'text_field_mismatch'
  | 'reused_photo_url'
  | 'repeated_lifecycle_changes';

export type SmartTrustSignal = {
  kind: TrustSignalKind;
  reason: string;
  data: string[];
  confidence: TrustConfidence;
  recommendation: string;
  relatedPropertyIds?: string[];
};

export type SmartTrustAssessment = {
  propertyId: string;
  score: number | null;
  risk: TrustRisk;
  signals: SmartTrustSignal[];
  dataSufficient: boolean;
};

export type SmartTrustProperty = Omit<Pick<Property,
  'id' | 'title' | 'description' | 'type' | 'price' | 'location' | 'city' | 'neighborhood'
  | 'area' | 'bedrooms' | 'bathrooms' | 'images' | 'amenities' | 'status' | 'listingStatus'
  | 'createdAt' | 'updatedAt' | 'ownerId'
>, 'type' | 'price' | 'status' | 'listingStatus'> & {
  type: Property['type'] | null;
  price: number | null;
  status: Property['status'] | null;
  listingStatus: Property['listingStatus'] | null;
};

export type TrustedPriceAssessment = {
  anomalous: boolean;
  direction: 'low' | 'high';
  confidence: TrustConfidence;
  referenceDescription: string;
};

export type SmartTrustContext = {
  comparableProperties?: SmartTrustProperty[];
  priceAssessments?: Record<string, TrustedPriceAssessment>;
  lifecycleEventCounts?: Record<string, number>;
};

const normalise = (text: string | null | undefined) => (text ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase()
  .replace(/https?:\/\/\S+/g, ' ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

const tokensOf = (text: string) => new Set(normalise(text).split(/\s+/).filter(token => token.length > 2));

const jaccard = (left: Set<string>, right: Set<string>) => {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  left.forEach(token => { if (right.has(token)) intersection += 1; });
  return intersection / (left.size + right.size - intersection);
};

const scopeKey = (property: SmartTrustProperty) =>
  `${property.type ?? 'unknown'}:${normalise(property.city || property.location)}`;

const candidatePairs = (properties: SmartTrustProperty[], readText: (property: SmartTrustProperty) => string) => {
  const buckets = new Map<string, SmartTrustProperty[]>();
  properties.forEach(property => {
    const key = scopeKey(property);
    if (!normalise(property.city || property.location)) return;
    const bucket = buckets.get(key) ?? [];
    bucket.push(property);
    buckets.set(key, bucket);
  });
  const pairs: [SmartTrustProperty, SmartTrustProperty][] = [];
  const seen = new Set<string>();
  for (const bucket of buckets.values()) {
    const postings = new Map<string, SmartTrustProperty[]>();
    bucket.forEach(property => {
      const tokens = tokensOf(readText(property));
      const candidates = new Map<string, SmartTrustProperty>();
      tokens.forEach(token => {
        (postings.get(token) ?? []).slice(-30).forEach(candidate => candidates.set(candidate.id, candidate));
      });
      for (const candidate of [...candidates.values()].slice(-30)) {
        const key = [property.id, candidate.id].sort().join(':');
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push([property, candidate]);
        }
      }
      tokens.forEach(token => {
        const list = postings.get(token) ?? [];
        list.push(property);
        postings.set(token, list);
      });
    });
  }
  return pairs;
};

const photoKey = (url: string) => {
  try {
    const parsed = new URL(url);
    return `${parsed.host.toLocaleLowerCase()}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const compareTextWithStructuredFields = (property: SmartTrustProperty): SmartTrustSignal[] => {
  const signals: SmartTrustSignal[] = [];
  const description = property.description ?? '';
  const checks: { pattern: RegExp; field: number | undefined; label: string }[] = [
    { pattern: /(\d+)\s*(?:chambres?|bedrooms?)\b/i, field: property.bedrooms, label: 'chambres' },
    { pattern: /(\d+)\s*(?:salles?\s*(?:de\s*)?bains?|sdb|bathrooms?)\b/i, field: property.bathrooms, label: 'salles de bain' },
  ];
  checks.forEach(({ pattern, field, label }) => {
    const match = description.match(pattern);
    if (match && typeof field === 'number' && Number(match[1]) !== field) {
      signals.push({
        kind: 'text_field_mismatch',
        reason: `La description indique ${match[1]} ${label}, alors que le champ structuré indique ${field}.`,
        data: [`description=${match[0]}`, `${label}=${field}`],
        confidence: 'high',
        recommendation: 'Vérifier la description et le champ de l’annonce avant publication.',
      });
    }
  });
  const surface = description.match(/(\d+(?:[.,]\d+)?)\s*(?:m²|m2|sqm)(?![\p{L}\p{N}])/iu);
  if (surface && typeof property.area === 'number' && Math.abs(Number(surface[1].replace(',', '.')) - property.area) > 0.01) {
    signals.push({
      kind: 'text_field_mismatch',
      reason: `La surface indiquée dans le texte (${surface[1]} m²) diffère du champ structuré (${property.area} m²).`,
      data: [`description=${surface[1]} m²`, `surface=${property.area} m²`],
      confidence: 'high',
      recommendation: 'Confirmer la surface exacte du bien.',
    });
  }
  return signals;
};

export const analyzeSmartTrust = (
  properties: SmartTrustProperty[],
  context: SmartTrustContext = {},
): SmartTrustAssessment[] => {
  const signalsByProperty = new Map(properties.map(property => [property.id, [] as SmartTrustSignal[]]));
  const add = (id: string, signal: SmartTrustSignal) => signalsByProperty.get(id)?.push(signal);

  const titlePairs = candidatePairs(properties, property => property.title);
  titlePairs.forEach(([left, right]) => {
    const similarity = jaccard(tokensOf(left.title), tokensOf(right.title));
    const exact = normalise(left.title) === normalise(right.title) && Boolean(normalise(left.title));
    if (!exact && similarity < 0.82) return;
    const kind = exact ? 'duplicate_title' : 'similar_title';
    const reason = exact ? 'Un titre identique existe pour une autre annonce du même type et de la même zone.' : 'Le titre est très similaire à celui d’une autre annonce du même type et de la même zone.';
    [left, right].forEach(property => add(property.id, {
      kind,
      reason,
      data: [`Titre : ${property.title}`, `Annonce liée : ${property.id === left.id ? right.id : left.id}`],
      confidence: exact ? 'high' : 'medium',
      recommendation: 'Comparer les informations et les photos avant de conclure à un doublon.',
      relatedPropertyIds: [property.id === left.id ? right.id : left.id],
    }));
  });

  const descriptionPairs = candidatePairs(properties, property => property.description ?? '');
  descriptionPairs.forEach(([left, right]) => {
    const similarity = jaccard(tokensOf(left.description ?? ''), tokensOf(right.description ?? ''));
    const exact = normalise(left.description) === normalise(right.description) && Boolean(normalise(left.description));
    if (!exact && similarity < 0.78) return;
    [left, right].forEach(property => add(property.id, {
      kind: exact ? 'copied_description' : 'similar_description',
      reason: exact ? 'Une description identique existe dans une annonce comparable.' : 'La description partage de nombreux termes avec une annonce comparable.',
      data: [`Similarité textuelle : ${Math.round(similarity * 100)} %`, `Annonce liée : ${property.id === left.id ? right.id : left.id}`],
      confidence: exact ? 'high' : 'medium',
      recommendation: 'Vérifier que le texte décrit bien cette propriété et ne provient pas d’une autre annonce.',
      relatedPropertyIds: [property.id === left.id ? right.id : left.id],
    }));
  });

  const exactListingBuckets = new Map<string, SmartTrustProperty[]>();
  properties.forEach(property => {
    if (!normalise(property.city || property.location) || !Number.isFinite(property.price) || !Number.isFinite(property.area)) return;
    const key = [scopeKey(property), normalise(property.title), property.area ?? '', property.price ?? ''].join('|');
    if (!normalise(property.title)) return;
    const group = exactListingBuckets.get(key) ?? [];
    group.push(property);
    exactListingBuckets.set(key, group);
  });
  exactListingBuckets.forEach(group => {
    if (group.length < 2) return;
    group.forEach(property => add(property.id, {
      kind: 'possible_duplicate',
      reason: 'Type, zone, titre, surface et prix correspondent à une autre annonce.',
      data: [`Annonce(s) liée(s) : ${group.filter(item => item.id !== property.id).map(item => item.id).join(', ')}`],
      confidence: 'high',
      recommendation: 'Vérifier que les annonces correspondent à des biens distincts.',
      relatedPropertyIds: group.filter(item => item.id !== property.id).map(item => item.id),
    }));
  });

  const photos = new Map<string, SmartTrustProperty[]>();
  properties.forEach(property => (property.images ?? []).forEach(image => {
    const key = photoKey(image);
    if (key) {
      const group = photos.get(key) ?? [];
      group.push(property);
      photos.set(key, group);
    }
  }));
  photos.forEach((group, key) => {
    const distinct = [...new Map(group.map(property => [property.id, property])).values()];
    if (distinct.length < 2) return;
    distinct.forEach(property => add(property.id, {
      kind: 'reused_photo_url',
      reason: 'La même URL de photo est utilisée dans plusieurs annonces.',
      data: [`Photo : ${key}`, `Annonces concernées : ${distinct.map(item => item.id).join(', ')}`],
      confidence: 'low',
      recommendation: 'Comparer visuellement les fichiers ; une URL identique ne prouve pas un réemploi frauduleux.',
      relatedPropertyIds: distinct.filter(item => item.id !== property.id).map(item => item.id),
    }));
  });

  properties.forEach(property => {
    const missing: string[] = [];
    if (!property.title?.trim()) missing.push('titre');
    if (!property.description?.trim()) missing.push('description');
    if (!property.city?.trim() && !property.location?.trim()) missing.push('ville');
    if (property.price === null || !Number.isFinite(property.price) || property.price <= 0) missing.push('prix');
    if (!(property.images?.length)) missing.push('photo');
    if (missing.length) add(property.id, {
      kind: 'missing_information',
      reason: `Informations importantes absentes ou invalides : ${missing.join(', ')}.`,
      data: missing,
      confidence: 'high',
      recommendation: 'Compléter les champs avec des informations vérifiables.',
    });
    if (property.area != null && (!Number.isFinite(property.area) || property.area <= 0)) add(property.id, {
      kind: 'invalid_area',
      reason: 'La surface doit être un nombre positif.',
      data: [`surface=${property.area}`],
      confidence: 'high',
      recommendation: 'Vérifier la surface renseignée.',
    });
    if ([property.bedrooms, property.bathrooms].some(value => value != null && (!Number.isInteger(value) || value < 0))) add(property.id, {
      kind: 'invalid_room_count',
      reason: 'Le nombre de chambres ou de salles de bain est négatif ou non entier.',
      data: [`chambres=${property.bedrooms ?? 'inconnu'}`, `salles de bain=${property.bathrooms ?? 'inconnu'}`],
      confidence: 'high',
      recommendation: 'Corriger les valeurs à partir des informations vérifiées du logement.',
    });
    if (property.type === 'land' && ((property.bedrooms ?? 0) > 0 || (property.bathrooms ?? 0) > 0)) add(property.id, {
      kind: 'land_room_mismatch',
      reason: 'Un terrain comporte des chambres ou salles de bain renseignées.',
      data: [`chambres=${property.bedrooms ?? 0}`, `salles de bain=${property.bathrooms ?? 0}`],
      confidence: 'medium',
      recommendation: 'Vérifier le type du bien et les champs de pièces.',
    });
    compareTextWithStructuredFields(property).forEach(signal => add(property.id, signal));

    const priceAssessment = context.priceAssessments?.[property.id];
    if (priceAssessment?.anomalous) add(property.id, {
      kind: 'price_anomaly',
      reason: `Le prix paraît ${priceAssessment.direction === 'low' ? 'bas' : 'élevé'} selon ${priceAssessment.referenceDescription}.`,
      data: [`prix=${property.price ?? 'inconnu'}`, priceAssessment.referenceDescription],
      confidence: priceAssessment.confidence,
      recommendation: 'Faire vérifier le prix et les comparables par une personne habilitée.',
    });
    const lifecycleCount = context.lifecycleEventCounts?.[property.id];
    if (typeof lifecycleCount === 'number' && lifecycleCount >= 5) add(property.id, {
      kind: 'repeated_lifecycle_changes',
      reason: `${lifecycleCount} événements de cycle de publication sont enregistrés pour cette annonce.`,
      data: [`événements de publication=${lifecycleCount}`],
      confidence: 'low',
      recommendation: 'Vérifier l’historique de publication ; ces événements ne représentent pas nécessairement des modifications du contenu.',
    });
  });

  return properties.map(property => {
    const signals = signalsByProperty.get(property.id) ?? [];
    const dataSufficient = Boolean(property.type && (property.city?.trim() || property.location?.trim()) && property.title?.trim() && typeof property.price === 'number' && Number.isFinite(property.price));
    if (!dataSufficient) return { propertyId: property.id, score: null, risk: 'insufficient', signals, dataSufficient };
    const penalties: Record<TrustSignalKind, number> = {
      missing_information: 8, duplicate_title: 28, similar_title: 16, copied_description: 30,
      similar_description: 18, possible_duplicate: 28, price_anomaly: 25, invalid_area: 20,
      invalid_room_count: 18, land_room_mismatch: 15, text_field_mismatch: 22,
      reused_photo_url: 8, repeated_lifecycle_changes: 10,
    };
    const score = Math.max(0, 100 - signals.reduce((sum, signal) => sum + penalties[signal.kind], 0));
    const risk: TrustRisk = score < 45 ? 'high_risk' : score < 80 ? 'review' : 'consistent';
    return { propertyId: property.id, score, risk, signals, dataSufficient };
  });
};
