import { Property, PropertyType, SearchFilters } from '../types';

// ── Types de résultat de recommandation ──
export interface RecommendationEngineResult {
  recommendedProperties: Property[];
  reason: string;
  score: number;
}

export interface RecommendationContext {
  userId: string | null;
  favorites: string[];
  recentViewedIds: string[];
  searchHistory: string[];
  properties: Property[];
  filters?: SearchFilters;
  currentCity?: string | null;
  preferredType?: PropertyType | null;
}

// ── Calculateur de score de recommandation ──
const scoreProperty = (
  property: Property,
  context: RecommendationContext,
  scores: { type: number; budget: number; location: number; popularity: number; diversity: number }
): number => {
  let score = 0;

  // Score type : correspondance avec le type préféré
  if (context.preferredType) {
    if (property.type === context.preferredType) {
      score += scores.type * 40;
    } else if (scores.type > 0) {
      score += scores.type * 10;
    }
  }

  // Score budget : conformité avec les filtres de prix
  if (context.filters) {
    const withinBudget = (
      (!context.filters.minPrice || property.price >= context.filters.minPrice) &&
      (!context.filters.maxPrice || property.price <= context.filters.maxPrice)
    );
    if (withinBudget) {
      score += scores.budget * 30;
    }
  }

  // Score localisation : correspondance avec la ville ou quartier
  if (context.currentCity) {
    const matchesCity = (property.city || property.location).toLowerCase() === context.currentCity.toLowerCase();
    if (matchesCity) {
      score += scores.location * 20;
    } else if (scores.location > 0) {
      score += scores.location * 5;
    }
  }

  // Score popularité : stats agrégées (views, contacts, likes)
  const stats = property.views || property.contacts || property.likes || 0;
  if (stats > 0) {
    const normalizedStats = Math.min(stats / 100, 1);
    score += scores.popularity * normalizedStats * 20;
  }

  // Score diversité : éviter les doublons avec récents/favoris
  const isRecent = context.recentViewedIds.includes(property.id);
  const isFavorite = context.favorites.includes(property.id);
  if (!isRecent && !isFavorite) {
    score += scores.diversity * 10;
  }

  return Math.min(score, 100);
};

// ── Analyse des préférences utilisateur ──
const analyzeUserPreferences = (context: RecommendationContext): {
  preferredTypes: PropertyType[];
  priceRange: { min: number | null; max: number | null };
  location: string | null;
} => {
  const typeCounts: Record<PropertyType, number> = {
    house: 0,
    apartment: 0,
    land: 0,
    shop: 0,
  };

  // Analyser les vues récentes
  context.recentViewedIds.forEach(id => {
    const prop = context.properties.find(p => p.id === id);
    if (prop) {
      typeCounts[prop.type] = (typeCounts[prop.type] || 0) + 1;
    }
  });

  // Analyser les favoris
  context.favorites.forEach(id => {
    const prop = context.properties.find(p => p.id === id);
    if (prop) {
      typeCounts[prop.type] = (typeCounts[prop.type] || 0) + 2; // Favoris = poids plus élevé
    }
  });

  // Analyser l'historique de recherche
  context.searchHistory.forEach(query => {
    const queryLower = query.toLowerCase();
    if (queryLower.includes('maison') || queryLower.includes('house') || queryLower.includes('villa')) {
      typeCounts.house = (typeCounts.house || 0) + 1;
    }
    if (queryLower.includes('appart') || queryLower.includes('apartment') || queryLower.includes('flat') || queryLower.includes('condo')) {
      typeCounts.apartment = (typeCounts.apartment || 0) + 1;
    }
    if (queryLower.includes('terrain') || queryLower.includes('land') || queryLower.includes('lot')) {
      typeCounts.land = (typeCounts.land || 0) + 1;
    }
    if (queryLower.includes('boutique') || queryLower.includes('shop') || queryLower.includes('commerce')) {
      typeCounts.shop = (typeCounts.shop || 0) + 1;
    }
  });

  // Trier les types par popularité
  const sortedTypes = Object.entries(typeCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([type]) => type as PropertyType);

  // Calculer la fourchette de prix moyenne
  let minPrice = context.filters?.minPrice ?? null;
  let maxPrice = context.filters?.maxPrice ?? null;

  if (minPrice === null || maxPrice === null) {
    const prices = context.properties.map(p => p.price).sort((a, b) => a - b);
    const medianIndex = Math.floor(prices.length / 2);
    const medianPrice = prices[medianIndex];

    if (minPrice === null) {
      minPrice = medianPrice * 0.5;
    }
    if (maxPrice === null) {
      maxPrice = medianPrice * 1.5;
    }
  }

  // Extraire la localisation de l'historique
  const lastSearches = context.searchHistory.slice(0, 3).join(' ').toLowerCase();
  const commonCities = ['kara', 'lomé', 'cotonou', 'aného', 'xévi', 'tsévié', 'kpalimé', 'nékossi', 'gouzénou', 'sotoko', 'blita', 'sotouboua', 'kante', 'mango', 'dapaong'];
  let location: string | null = null;

  for (const city of commonCities) {
    if (lastSearches.includes(city)) {
      location = city.charAt(0).toUpperCase() + city.slice(1);
      break;
    }
  }

  return {
    preferredTypes: sortedTypes.filter((_, i) => i < 3), // Top 3 types
    priceRange: { min: minPrice, max: maxPrice },
    location,
  };
};

// ── Vérification de la disponibilité d'une propriété ──
export const isPropertyAvailableForRecommendation = (
  property: Property,
  context: RecommendationContext
): boolean => {
  // Ne pas recommander les biens appartenant à l'utilisateur courant
  if (context.userId && property.ownerId === context.userId) {
    return false;
  }
  // Ne pas recommander les biens non disponibles
  if (property.status !== 'available') {
    return false;
  }
  // Ne pas recommander les biens non approuvés
  if (property.listingStatus !== 'approved') {
    return false;
  }
  // Ne pas recommander les biens expirés
  const hasExpired = (value?: string | null): boolean => {
    if (!value) return false;
    const time = new Date(value).getTime();
    return Number.isFinite(time) && time <= Date.now();
  };
  if (hasExpired(property.expiresAt)) {
    return false;
  }
  return true;
};

// ── Recommandations basées sur le contenu ──
export const getContentBasedRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  const preferences = analyzeUserPreferences(context);
  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);

  // Filtrer les propriétés accessibles et disponibles
  let availableProperties = context.properties.filter(property => {
    if (excludedIds.has(property.id)) return false;
    return isPropertyAvailableForRecommendation(property, context);
  });

  // Filtrer par budget si des filtres prix sont définis
  if (context.filters) {
    const hasMinPrice = context.filters.minPrice !== null && context.filters.minPrice !== undefined;
    const hasMaxPrice = context.filters.maxPrice !== null && context.filters.maxPrice !== undefined;
    const minPrice = context.filters.minPrice;
    const maxPrice = context.filters.maxPrice;
    if (!hasMinPrice && !hasMaxPrice) {
      // Aucun filtre prix actif, garder toutes les propriétés
    } else {
      availableProperties = availableProperties.filter(property => {
        const aboveMin = !hasMinPrice || property.price >= minPrice!;
        const belowMax = !hasMaxPrice || property.price <= maxPrice!;
        return aboveMin && belowMax;
      });
    }
  }

  // Calculer les scores
  const scoredProperties = availableProperties.map(property => {
    const recommendedType = preferences.preferredTypes.length > 0
      ? preferences.preferredTypes[0]
      : property.type;

    // Calculer le score budget: si des filtres existent,attribuer un score maximal
    // car les biens hors budget sont déjà filtrés ci-dessus
    const budgetScore = context.filters ? 1 : 0.5;

    const scores = {
      type: preferences.preferredTypes.includes(property.type) ? 1 : 0,
      budget: budgetScore,
      location: preferences.location ? 1 : 0,
      popularity: 1,
      diversity: 1,
    };

    const score = scoreProperty(
      property,
      { ...context, preferredType: recommendedType },
      scores
    );

    return { property, score };
  });

  // Trier par score décroissant
  scoredProperties.sort((a, b) => b.score - a.score);

  const recommended = scoredProperties.slice(0, limit).map(s => s.property);

  return {
    recommendedProperties: recommended,
    reason: `Basé sur vos préférences de type (${preferences.preferredTypes.join(', ')})${
      (preferences.location || context.currentCity) ? ` et localisation (${preferences.location || context.currentCity})` : ''
    }`,
    score: recommended.length > 0 ? Math.round(scoredProperties[0]?.score || 0) : 0,
  };
};

// ── Recommandations basées sur le budget ──
export const getBudgetMatchingRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  // Vérifier si des filtres prix sont réellement définis (pas null)
  const hasMinPrice = context.filters?.minPrice !== null;
  const hasMaxPrice = context.filters?.maxPrice !== null;

  if (!hasMinPrice && !hasMaxPrice) {
    return {
      recommendedProperties: [],
      reason: 'Aucun filtre de budget défini',
      score: 0,
    };
  }

  const minPrice = context.filters?.minPrice;
  const maxPrice = context.filters?.maxPrice;

  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);

  const budgetProperties = context.properties.filter(property => {
    if (excludedIds.has(property.id)) return false;

    const withinMinPrice = !minPrice || property.price >= minPrice;
    const withinMaxPrice = !maxPrice || property.price <= maxPrice;

    return withinMinPrice && withinMaxPrice;
  });

  // Trier par prix moyen (pas trop cher, pas trop cher)
  budgetProperties.sort((a, b) => {
    const distanceToMidpoint = (p: Property) => {
      const midpoint = ((minPrice || 0) + (maxPrice || Infinity)) / 2;
      return Math.abs(p.price - midpoint);
    };
    return distanceToMidpoint(a) - distanceToMidpoint(b);
  });

  const recommended = budgetProperties.slice(0, limit);

  return {
    recommendedProperties: recommended,
    reason: `Biens dans votre fourchette de prix (${minPrice ? `${minPrice}FCFA` : ''} - ${maxPrice ? `${maxPrice}FCFA` : ''})`,
    score: 85,
  };
};

// ── Recommandations basées sur la ville/quartier ──
export const getLocationBasedRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  if (!context.currentCity) {
    return {
      recommendedProperties: [],
      reason: 'Aucune ville sélectionnée',
      score: 0,
    };
  }

  const city = context.currentCity.toLowerCase();
  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);

  const cityProperties = context.properties.filter(property => {
    if (excludedIds.has(property.id)) return false;
    const propCity = (property.city || property.location || '').toLowerCase();
    return propCity === city || propCity.includes(city);
  });

  // Trier par popularité (stats) puis par date
  cityProperties.sort((a, b) => {
    const aViews = a.views || 0;
    const bViews = b.views || 0;
    if (bViews !== aViews) return bViews - aViews;
    return new Date(b.publishedAt || b.createdAt).getTime() -
      new Date(a.publishedAt || a.createdAt).getTime();
  });

  const recommended = cityProperties.slice(0, limit);

  return {
    recommendedProperties: recommended,
    reason: `Biens à ${context.currentCity}`,
    score: recommended.length > 0 ? 90 : 0,
  };
};

// ── Recommandations basées sur le type de bien ──
export const getTypeMatchingRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);
  const preferredTypes = context.preferredType
    ? [context.preferredType]
    : analyzeUserPreferences(context).preferredTypes;

  if (preferredTypes.length === 0) {
    return {
      recommendedProperties: [],
      reason: 'Aucun type de bien préféré identifié',
      score: 0,
    };
  }

  const typeProperties = context.properties.filter(property => {
    if (excludedIds.has(property.id)) return false;
    return preferredTypes.includes(property.type);
  });

  // Trier par score combiné
  typeProperties.sort((a, b) => {
    const aScore = (a.views || 0) + (a.contacts || 0) + (a.likes || 0);
    const bScore = (b.views || 0) + (b.contacts || 0) + (b.likes || 0);
    if (bScore !== aScore) return bScore - aScore;
    return new Date(b.publishedAt || b.createdAt).getTime() -
      new Date(a.publishedAt || a.createdAt).getTime();
  });

  const recommended = typeProperties.slice(0, limit);

  const typeLabels: Record<PropertyType, string> = {
    house: 'maison',
    apartment: 'appartement',
    land: 'terrain',
    shop: 'commerce',
  };

  const typeNames = preferredTypes.map(t => typeLabels[t] || t).join(', ');

  return {
    recommendedProperties: recommended,
    reason: `Vos ${typeNames} préférés`,
    score: recommended.length > 0 ? 80 : 0,
  };
};

// ── Recommandations basées sur les favoris ──
export const getFavoritesBasedRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  if (context.favorites.length === 0) {
    return {
      recommendedProperties: [],
      reason: 'Aucune propriété favorite',
      score: 0,
    };
  }

  // Trouver les propriétés avec des types similaires aux favoris
  const favoriteProps = context.properties.filter(p => context.favorites.includes(p.id));
  const favoriteTypes = new Set(favoriteProps.map(p => p.type));
  const favoriteCities = new Set(favoriteProps.map(p => (p.city || p.location)));

  const similarProperties = context.properties.filter(property => {
    const isNotFavorited = !context.favorites.includes(property.id);
    const isNotRecentlyViewed = !context.recentViewedIds.includes(property.id);
    const typeMatch = favoriteTypes.has(property.type);
    const cityMatch = favoriteCities.has(property.city || property.location);
    return isNotFavorited && isNotRecentlyViewed && (typeMatch || cityMatch);
  });

  // Trier par proximité avec les favoris
  similarProperties.sort((a, b) => {
    const aTypeMatch = favoriteTypes.has(a.type) ? 1 : 0;
    const bTypeMatch = favoriteTypes.has(b.type) ? 1 : 0;
    const aCityMatch = favoriteCities.has(a.city || a.location) ? 1 : 0;
    const bCityMatch = favoriteCities.has(b.city || b.location) ? 1 : 0;

    const aScore = aTypeMatch + aCityMatch + (a.views || 0) + (a.likes || 0);
    const bScore = bTypeMatch + bCityMatch + (b.views || 0) + (b.likes || 0);

    return bScore - aScore;
  });

  const recommended = similarProperties.slice(0, limit);

  return {
    recommendedProperties: recommended,
    reason: `Découvrez des biens similaires à vos favoris`,
    score: 75,
  };
};

// ── Recommandations de biens tendance ──
export const getTrendingRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);

  // Calculer le score de tendance basé sur les stats agrégées
  const trendingProperties = context.properties
    .filter(p => !excludedIds.has(p.id))
    .map(property => {
      const trendScore = (property.views || 0) * 1 +
        (property.contacts || 0) * 5 +
        (property.shares || 0) * 3 +
        (property.likes || 0) * 2;
      return { property, trendScore };
    })
    .sort((a, b) => b.trendScore - a.trendScore);

  const recommended = trendingProperties.slice(0, limit).map(t => t.property);

  return {
    recommendedProperties: recommended,
    reason: 'Biens les plus populaires',
    score: Math.round(trendingProperties[0]?.trendScore / 10 || 0),
  };
};

// ── Recommandations diversifiées (éviter les doublons) ──
export const getDiversifiedRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  const excludedIds = new Set([...context.recentViewedIds, ...context.favorites]);
  const availableProperties = context.properties.filter(p => !excludedIds.has(p.id));

  // Répartir les biens par type pour assurer la diversité
  const propertiesByType: Record<PropertyType, Property[]> = {
    house: [],
    apartment: [],
    land: [],
    shop: [],
  };

  availableProperties.forEach(property => {
    propertiesByType[property.type].push(property);
  });

  // Calculer combien de biens prendre par type
  const typeCounts = Object.entries(propertiesByType)
    .map(([type, props]) => ({
      type: type as PropertyType,
      count: props.length,
    }))
    .sort((a, b) => b.count - a.count);

  const selected: Property[] = [];
  let perTypeLimit = Math.ceil(limit / 4); // 4 types max

  // Sélectionner les biens de manière équilibrée
  for (const { type } of typeCounts) {
    if (selected.length >= limit) break;

    const typeProps = propertiesByType[type as PropertyType]
      .sort((a, b) => {
        const aScore = (a.views || 0) + (a.contacts || 0);
        const bScore = (b.views || 0) + (b.contacts || 0);
        return bScore - aScore;
      })
      .slice(0, perTypeLimit);

    selected.push(...typeProps);
  }

  // Mélanger pour éviter le biais
  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selected[i], selected[j]] = [selected[j], selected[i]];
  }

  return {
    recommendedProperties: selected.slice(0, limit),
    reason: 'Biens variés pour découvrir',
    score: 70,
  };
};

// ── Gestion du cold start (nouveaux utilisateurs) ──
export const getColdStartRecommendations = (
  context: RecommendationContext,
  limit: number = 8
): RecommendationEngineResult => {
  // Pour les nouveaux utilisateurs sans historique
  const isNewUser = context.favorites.length === 0 &&
    context.recentViewedIds.length === 0 &&
    context.searchHistory.length === 0;

  // Si l'utilisateur a déjà un historique, retourner vide
  if (!isNewUser) {
    return {
      recommendedProperties: [],
      reason: 'Contexte utilisateur suffisant',
      score: 0,
    };
  }

  // Pour les nouveaux utilisateurs
  const trending = getTrendingRecommendations(context, limit);
  const diversified = getDiversifiedRecommendations(context, limit);

  // Combiner les deux
  const combinedMap = new Map<string, Property>();
  trending.recommendedProperties.forEach(p => combinedMap.set(p.id, p));
  diversified.recommendedProperties.forEach(p => combinedMap.set(p.id, p));

  return {
    recommendedProperties: Array.from(combinedMap.values()).slice(0, limit),
    reason: 'Découvrez nos biens les plus populaires',
    score: 65,
  };
};

// ── Moteur principal de recommandation ──
export const generateRecommendations = (
  context: RecommendationContext,
  options?: {
    limit?: number;
    strategy?: 'content' | 'budget' | 'location' | 'type' | 'favorites' | 'trending' | 'diversified' | 'coldstart' | 'mixed';
  }
): RecommendationEngineResult => {
  const limit = options?.limit ?? 8;
  const strategy = options?.strategy ?? 'mixed';

  // Vérifier si cold start nécessaire
  const isNewUser = context.favorites.length === 0 &&
    context.recentViewedIds.length === 0 &&
    context.searchHistory.length === 0;

  if (isNewUser && strategy !== 'mixed') {
    return getColdStartRecommendations(context, limit);
  }

  switch (strategy) {
    case 'content':
      return getContentBasedRecommendations(context, limit);
    case 'budget':
      return getBudgetMatchingRecommendations(context, limit);
    case 'location':
      return getLocationBasedRecommendations(context, limit);
    case 'type':
      return getTypeMatchingRecommendations(context, limit);
    case 'favorites':
      return getFavoritesBasedRecommendations(context, limit);
    case 'trending':
      return getTrendingRecommendations(context, limit);
    case 'diversified':
      return getDiversifiedRecommendations(context, limit);
    case 'coldstart':
      return getColdStartRecommendations(context, limit);
    case 'mixed':
    default: {
      // Stratégie mixte pour une meilleure couverture
      const allResults = [
        getContentBasedRecommendations(context, Math.ceil(limit / 3)),
        getBudgetMatchingRecommendations(context, Math.ceil(limit / 3)),
        getTrendingRecommendations(context, Math.ceil(limit / 3)),
        getColdStartRecommendations(context, limit), // Pour les nouveaux utilisateurs
      ];

      // Combiner et dédoublonner
      const combinedMap = new Map<string, { property: Property; bestReason: string; bestScore: number }>();

      for (const result of allResults) {
        for (const prop of result.recommendedProperties) {
          const current = combinedMap.get(prop.id);
          if (!current || result.score > current.bestScore) {
            combinedMap.set(prop.id, {
              property: prop,
              bestReason: result.reason,
              bestScore: result.score,
            });
          }
        }
      }

      const sorted = Array.from(combinedMap.values())
        .sort((a, b) => b.bestScore - a.bestScore)
        .slice(0, limit);

      const maxScore = sorted.length > 0 ? Math.max(...sorted.map(s => s.bestScore)) : 0;

      if (isNewUser) {
        return {
          recommendedProperties: sorted.map(s => s.property),
          reason: 'Découvrez nos biens les plus populaires et adaptés à vous',
          score: maxScore,
        };
      }

      return {
        recommendedProperties: sorted.map(s => s.property),
        reason: 'Recommandations personnalisées',
        score: maxScore,
      };
    }
  }
};