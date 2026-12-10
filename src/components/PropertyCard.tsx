import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  ScrollView,
  Platform,
} from 'react-native';
import { AppAlert as Alert } from './ui/appAlertService';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { safeImpactLight } from '../lib/expoHapticsSafe';
import { Property, PROPERTY_TYPE_COLORS } from '../types';
import { useApp } from '../context/AppContext';
import { useThemeColors, useThemedStyles } from '../theme/useThemedStyles';
import { COLORS, type ThemePalette } from '../theme/colors';
import { RADIUS, SPACING } from '../theme/spacing';
import { typography } from '../theme/typography';
import LazyImage from './LazyImage';
import Badge from './ui/Badge';
import { FullscreenImageViewer, PriceTag } from './ui';
import PropertyImage from './ui/PropertyImage';
import { isFeaturedProperty } from '../utils/propertyVisibility';

interface PropertyCardProps {
  property: Property;
  onPress: () => void;
  compact?: boolean;
  cardWidth?: number;
  isFeatured?: boolean;
  isVerified?: boolean;
}

const PropertyCard: React.FC<PropertyCardProps> = ({
  property,
  onPress,
  compact = false,
  cardWidth: cardWidthProp,
  isFeatured: isFeaturedProp,
  isVerified: isVerifiedProp,
}) => {
  const isFeatured = isFeaturedProp ?? isFeaturedProperty(property);
  const isVerified = isVerifiedProp ?? (property.listingStatus === 'approved');
  const styles = useThemedStyles(baseStyles);
  const themeColors = useThemeColors() as ThemePalette;
  const { width } = useWindowDimensions();

  const cardWidth = cardWidthProp ?? (compact ? Math.min(width * 0.8, 340) : Math.min(width - 32, 480));
  const carouselWidth = Math.max(1, cardWidth - 2);
  const isNarrowCard = cardWidth < 220;
  const isCompactFooter = cardWidth <= 250;
  const imageHeight = compact
    ? 132
    : isNarrowCard
      ? Math.max(128, Math.round(cardWidth * 0.78))
      : cardWidth >= 340
        ? Math.min(270, Math.round(cardWidth * 0.56))
        : 196;
  const { toggleFavorite, isFavorite, propertyStats, tType, t, language } = useApp();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const cardOpacity = useSharedValue(0);
  const favoriteScale = useSharedValue(1);
  const cardScrollRef = useRef<ScrollView>(null);
  const programmaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeImageIndexRef = useRef(0);
  const favorite = isFavorite(property.id);
  const likes = propertyStats[property.id]?.likes ?? 0;
  const statusLabel = property.status === 'occupied' ? t('status_occupied') : t('status_available');

  const formatShortDate = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const day = String(date.getDate()).padStart(2, '0');
    const locale = language === 'fr' ? 'fr-FR' : 'en-US';
    const month = date.toLocaleString(locale, { month: 'short' });
    return `${day} ${month}`;
  };

  const publishedLabel = formatShortDate(property.publishedAt ?? property.createdAt);
  const [now] = useState(() => Date.now());
  const isNew = useMemo(() => {
    const createdTime = new Date(property.publishedAt ?? property.createdAt).getTime();
    return Number.isFinite(createdTime) && now - createdTime < 7 * 24 * 60 * 60 * 1000;
  }, [property.publishedAt, property.createdAt, now]);

  const imageStatusLabel = property.status === 'occupied'
    ? t('status_occupied')
    : isFeaturedProperty(property) && isVerified
      ? t('card_badge_top')
      : null;
  const cardAnimatedStyle = useAnimatedStyle(() => ({ opacity: cardOpacity.value }));
  const favoriteAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: favoriteScale.value }],
  }));

  // Méthode pour rendre le badge
  const renderBadge = () => {
  // Utilise le composant Badge réutilisable
  if (isVerified) {
    return (
      <Badge
        label={t('card_badge_verified')}
        variant="premium"
        size="sm"
        style={styles.cardBadge}
        testID="badge-verified"
      />
    );
  }
  if (isFeatured) {
    return (
      <Badge
        label={t('featured_badge')}
        variant="featured"
        size="sm"
        style={styles.cardBadge}
        testID="badge-featured"
      />
    );
  }
  if (isNew) {
    return (
      <Badge
        label={t('card_badge_new')}
        variant="secondary"
        size="sm"
        style={styles.cardBadge}
        testID="badge-new"
      />
    );
  }
  return null;
};



  const locationLabel = [property.neighborhood, property.location].filter(Boolean).join(', ');
  const neighborhoodLabel = property.neighborhood?.trim();
  const images = (property.images || []).filter(
    value => typeof value === 'string' && value.trim().length > 0 && value !== 'null'
  );
  const displayImages = images.length ? images : [''];
  const scrollCardTo = (index: number) => {
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    cardScrollRef.current?.scrollTo({ x: index * carouselWidth, y: 0, animated: false });
    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, Platform.OS === 'web' ? 250 : 150);
  };

  const openViewerAt = (index: number) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const safeIndex = Math.max(0, Math.min(displayImages.length - 1, index));
    activeImageIndexRef.current = safeIndex;
    setActiveImageIndex(safeIndex);
    setViewerIndex(safeIndex);
    scrollCardTo(safeIndex);
    setViewerOpen(true);
  };

  const closeViewer = () => {
    const lockedIndex = activeImageIndexRef.current;
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
      webScrollTimerRef.current = null;
    }
    setViewerOpen(false);
    setActiveImageIndex(lockedIndex);
    setViewerIndex(lockedIndex);
    requestAnimationFrame(() => {
      scrollCardTo(lockedIndex);
    });
  };

  const resolveSwipeIndex = (offsetX: number, itemWidth: number) => {
    if (itemWidth <= 0 || displayImages.length <= 1) return 0;
    return Math.max(0, Math.min(displayImages.length - 1, Math.round(offsetX / itemWidth)));
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    cardOpacity.value = withTiming(1, { duration: 260 });
  }, [cardOpacity]);

  useEffect(() => () => {
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    if (webScrollTimerRef.current) clearTimeout(webScrollTimerRef.current);
  }, []);

  useEffect(() => {
    if (displayImages.length <= 1) return;
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    cardScrollRef.current?.scrollTo({
      x: activeImageIndexRef.current * carouselWidth,
      y: 0,
      animated: false,
    });
    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 150);
  }, [carouselWidth, displayImages.length]);

  const handleViewerIndexChange = (nextIndex: number) => {
    const safeIndex = Math.max(0, Math.min(displayImages.length - 1, nextIndex));
    activeImageIndexRef.current = safeIndex;
    setViewerIndex(safeIndex);
    setActiveImageIndex(safeIndex);
    scrollCardTo(safeIndex);
  };

  return (
    <Animated.View
      style={[
        styles.card,
        { width: cardWidth },
        cardWidthProp !== undefined && styles.gridCard,
        compact && styles.compactCard,
        cardAnimatedStyle,
      ]}
    >
      <View style={[styles.imageContainer, { height: imageHeight }]}>
        <ScrollView
          ref={cardScrollRef}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          scrollEventThrottle={16}
          style={styles.carouselScroll}
          contentContainerStyle={styles.carouselScrollContent}
          onScroll={
            Platform.OS === 'web'
              ? event => {
                  if (programmaticScrollRef.current || viewerOpen) return;
                  const offsetX = event.nativeEvent.contentOffset.x;
                  if (webScrollTimerRef.current) clearTimeout(webScrollTimerRef.current);
                  webScrollTimerRef.current = setTimeout(() => {
                    if (programmaticScrollRef.current || viewerOpen) return;
                    const next = resolveSwipeIndex(offsetX, carouselWidth);
                    activeImageIndexRef.current = next;
                    setActiveImageIndex(next);
                  }, 100);
                }
              : undefined
          }
          onMomentumScrollEnd={event => {
            if (programmaticScrollRef.current || viewerOpen) return;
            const next = resolveSwipeIndex(event.nativeEvent.contentOffset.x, carouselWidth);
            activeImageIndexRef.current = next;
            setActiveImageIndex(next);
          }}
        >
          {displayImages.map((uri, index) => (
            <TouchableOpacity
              key={`${uri}-${index}`}
              activeOpacity={1}
              style={{ width: carouselWidth, height: '100%' }}
              onPress={() => openViewerAt(index)}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${property.title}, ${index + 1}/${displayImages.length}`}
              testID={`property-card-image-slide-${index}`}
            >
              <LazyImage uri={uri} style={styles.image} resizeMode="cover" />
            </TouchableOpacity>
          ))}
        </ScrollView>
        <View style={[styles.topLeftBadges, isNarrowCard && styles.topLeftBadgesNarrow]} pointerEvents="none">
          <View
            style={[
              styles.typeBadge,
              isNarrowCard && styles.typeBadgeNarrow,
              { backgroundColor: PROPERTY_TYPE_COLORS[property.type] },
            ]}
          >
            <Text
              style={[styles.typeText, isNarrowCard && styles.typeTextNarrow]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {tType(property.type)}
            </Text>
          </View>
          {renderBadge()}
        </View>
        {!isNarrowCard && imageStatusLabel ? (
          <View
            style={[
              styles.statusBadgeRow,
              isNarrowCard && styles.statusBadgeRowNarrow,
              displayImages.length > 1 && styles.statusBadgeRowWithDots,
            ]}
            pointerEvents="none"
          >
            <View style={[styles.statusBadge, styles.statusBadgeNew, isNarrowCard && styles.statusBadgeCompact]}>
              <Text style={[styles.statusBadgeText, isNarrowCard && styles.statusBadgeTextCompact]} numberOfLines={1}>
                {imageStatusLabel}
              </Text>
            </View>
          </View>
        ) : null}
        <TouchableOpacity
          style={[
            styles.favoriteButton,
            isNarrowCard && styles.favoriteButtonNarrow,
            favorite && styles.favoriteButtonActive,
          ]}
          hitSlop={isNarrowCard ? { top: 6, right: 6, bottom: 6, left: 6 } : undefined}
          activeOpacity={0.82}
          onPress={(event) => {
            event.stopPropagation?.();
            void safeImpactLight();
            // eslint-disable-next-line react-hooks/immutability
            favoriteScale.value = withSequence(
              withTiming(1.2, { duration: 100 }),
              withSpring(1, { damping: 8, stiffness: 220 })
            );
            void toggleFavorite(property.id).catch(error => {
              Alert.alert(t('error'), error instanceof Error ? error.message : t('error'));
            });
          }}
          accessibilityRole="button"
          accessibilityLabel={favorite ? t('a11y_remove_favorite') : t('a11y_add_favorite')}
          accessibilityState={{ selected: favorite }}
          testID="favorite-button"
        >
          <Animated.View style={favoriteAnimatedStyle}>
            <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={isNarrowCard ? 17 : 20} color={favorite ? themeColors.danger : themeColors.onSurface} />
          </Animated.View>
        </TouchableOpacity>
        {(!isNarrowCard || likes > 0) && (
          <View style={[styles.likesBadge, isNarrowCard && styles.likesBadgeNarrow, likes === 0 && styles.likesBadgeEmpty]}>
            <Text style={[styles.likesText, likes === 0 && styles.likesTextEmpty]}>{likes}</Text>
          </View>
        )}
        {displayImages.length > 1 && (
          <>
            <View
              style={[
                styles.imageDots,
                isNarrowCard ? styles.imageDotsNarrow : styles.imageDotsWithCounter,
                isNarrowCard && displayImages.length > 6 && styles.imageDotsDense,
              ]}
              pointerEvents="none"
              testID="property-card-image-dots"
            >
              {displayImages.map((_, index) => (
                <View
                  key={`card-dot-${index}`}
                  style={[
                    styles.imageDot,
                    isNarrowCard && displayImages.length > 6 && styles.imageDotDense,
                    index === activeImageIndex && styles.imageDotActive,
                    index === activeImageIndex && isNarrowCard && displayImages.length > 6 && styles.imageDotDenseActive,
                  ]}
                  testID={`property-card-image-dot-${index}`}
                />
              ))}
            </View>
            <View
              style={styles.imageCounter}
              pointerEvents="none"
              accessible
              accessibilityRole="text"
              testID="property-card-image-counter"
              accessibilityLabel={`${activeImageIndex + 1}/${displayImages.length}`}
            >
              <Text style={styles.imageCounterText} numberOfLines={1}>{activeImageIndex + 1}/{displayImages.length}</Text>
            </View>
          </>
        )}
      </View>
      {displayImages.length > 1 && width >= 360 && !compact && cardWidth >= 260 && (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.cardThumbsRow}
          testID="property-card-thumbs"
        >
          {displayImages.map((uri, index) => (
            <TouchableOpacity
              key={`card-thumb-${uri}-${index}`}
              style={[
                styles.cardThumbButton,
                index === activeImageIndex && styles.cardThumbButtonActive,
              ]}
              onPress={() => openViewerAt(index)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`${property.title}, ${index + 1}/${displayImages.length}`}
              accessibilityState={{ selected: index === activeImageIndex }}
              testID={`property-card-thumb-${index}`}
            >
              <PropertyImage uri={uri} style={styles.cardThumbImage} resizeMode="cover" />
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      <TouchableOpacity
        style={[
          styles.content,
          isNarrowCard && styles.contentNarrow,
          compact && styles.contentCompact,
        ]}
        onPress={onPress}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel={`${t('view_details')}: ${property.title}`}
      >
        <Text style={[styles.title, (isNarrowCard || compact) && styles.titleNarrow]} numberOfLines={2}>{property.title}</Text>
        <View style={styles.locationRow}>
          <Ionicons name="location" size={13} color={themeColors.onSurfaceSoft} />
          <Text style={styles.location} numberOfLines={1}>{locationLabel}</Text>
        </View>
        {neighborhoodLabel && !isNarrowCard && (
          <View style={styles.neighborhoodBadge}>
            <Ionicons name="navigate" size={12} color={themeColors.primary} />
            <Text style={styles.neighborhoodBadgeText} numberOfLines={1}>{neighborhoodLabel}</Text>
          </View>
        )}
        <View style={[styles.metaRow, isNarrowCard && styles.metaRowNarrow]}>
          <View style={styles.metaTag}>
            <Ionicons name="pricetag" size={11} color={themeColors.primary} />
            <Text style={styles.metaTagText}>{statusLabel}</Text>
          </View>
          {!compact && !isNarrowCard && publishedLabel.length > 0 && (
            <Text style={[styles.metaDate, isNarrowCard && styles.metaDateNarrow]} numberOfLines={1}>
              {t('published_on')} {publishedLabel}
            </Text>
          )}
        </View>

        {!compact && (
          <View style={[styles.details, isNarrowCard && styles.detailsNarrow]}>
            {property.bedrooms !== undefined && (
              <View style={styles.detailItem}>
                <Ionicons name="bed" size={14} color={themeColors.onSurfaceSoft} />
                <Text style={styles.detailText}>{property.bedrooms}</Text>
              </View>
            )}
            {property.bathrooms !== undefined && (
              <View style={styles.detailItem}>
                <Ionicons name="water" size={14} color={themeColors.onSurfaceSoft} />
                <Text style={styles.detailText}>{property.bathrooms}</Text>
              </View>
            )}
            {property.area !== undefined && (
              <View style={styles.detailItem}>
                <Ionicons name="resize" size={14} color={themeColors.onSurfaceSoft} />
                <Text style={styles.detailText}>{property.area} m2</Text>
              </View>
            )}
          </View>
        )}

        <View style={[styles.priceRow, isCompactFooter && styles.priceRowStacked]} testID="property-card-price-row">
          <PriceTag
            price={property.price}
            currency={property.currency}
            style={isNarrowCard ? styles.priceNarrow : undefined}
          />
          <View style={[styles.priceActions, isCompactFooter && styles.priceActionsFull]}>
            {!compact && (
              <TouchableOpacity
                style={[styles.detailsButton, isCompactFooter && styles.detailsButtonFull, isNarrowCard && styles.detailsButtonNarrow]}
                onPress={(event) => {
                  event.stopPropagation?.();
                  onPress();
                }}
              >
                <Text style={styles.detailsButtonText}>{t('view_details')}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </TouchableOpacity>
      <FullscreenImageViewer
        visible={viewerOpen}
        images={displayImages}
        initialIndex={viewerIndex}
        onIndexChange={handleViewerIndexChange}
        onClose={closeViewer}
        closeLabel={t('close')}
        prevLabel={t('a11y_prev_photo')}
        nextLabel={t('a11y_next_photo')}
        counterTestID="property-card-viewer-counter"
        prevTestID="property-card-viewer-prev"
        nextTestID="property-card-viewer-next"
      />
    </Animated.View>
  );
};

const baseStyles = StyleSheet.create({
  premiumBadgeContainer: {
    position: 'absolute',
    top: 12,
    right: 62,
    zIndex: 10,
    backgroundColor: COLORS.premiumGold,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: COLORS.premiumBorder,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  premiumFeaturedBadge: {
    backgroundColor: COLORS.premiumGoldLight,
  },
  topLeftBadges: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 72,
    zIndex: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  topLeftBadgesNarrow: {
    top: 8,
    left: 8,
    right: 68,
    gap: 4,
  },
  cardBadge: {
    maxWidth: '100%',
  },
  premiumBadgeText: {
    color: COLORS.premiumDarkBlue,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    marginHorizontal: 8,
    marginVertical: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
    overflow: 'hidden',
  },
  compactCard: {
    marginVertical: 6,
  },
  gridCard: {
    marginHorizontal: 0,
  },
  imageContainer: {
    position: 'relative',
    height: 205,
  },
  imageContainerCompact: {
    height: 176,
  },
  carouselScroll: {
    width: '100%',
    height: '100%',
  },
  carouselScrollContent: {
    height: '100%',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imageDots: {
    position: 'absolute',
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    gap: 5,
  },
  imageDotsWithCounter: {
    paddingHorizontal: 56,
  },
  imageDotsNarrow: {
    left: 8,
    right: 54,
    justifyContent: 'flex-start',
    gap: 4,
  },
  imageDotsDense: {
    gap: 3,
  },
  imageDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.overlayWhite55,
  },
  imageDotDense: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  imageDotActive: {
    width: 16,
    backgroundColor: COLORS.surfaceAlt,
  },
  imageDotDenseActive: {
    width: 11,
  },
  imageCounter: {
    position: 'absolute',
    right: 10,
    bottom: 8,
    zIndex: 20,
    minWidth: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: COLORS.scrimStrong,
  },
  imageCounterText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  cardThumbsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingTop: SPACING.sm,
  },
  cardThumbButton: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  cardThumbButtonActive: {
    borderColor: COLORS.primary,
  },
  cardThumbImage: {
    width: '100%',
    height: '100%',
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    maxWidth: '100%',
    flexShrink: 1,
  },
  typeBadgeNarrow: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  typeText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
  },
  typeTextNarrow: {
    fontSize: 11,
  },
  statusBadgeRow: {
    position: 'absolute',
    left: 10,
    right: 64,
    bottom: 10,
    zIndex: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  statusBadgeRowNarrow: {
    left: 8,
  },
  statusBadgeRowWithDots: {
    bottom: 32,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: COLORS.overlayWhite90,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  statusBadgeCompact: {
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  statusBadgeNew: {
    backgroundColor: COLORS.overlayAmber20,
    borderColor: COLORS.gold,
  },
  statusBadgeVerified: {
    backgroundColor: COLORS.overlayBlue15,
    borderColor: COLORS.info,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  statusBadgeTextCompact: {
    fontSize: 11,
  },
  occupiedBadge: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: COLORS.danger,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },
  occupiedText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  featuredBadge: {
    position: 'absolute',
    top: 44,
    right: 12,
    backgroundColor: COLORS.overlaySlate70,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  featuredText: {
    color: COLORS.gold,
    fontSize: 12,
    fontWeight: '600',
  },
  favoriteButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 20,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 6,
  },
  favoriteButtonNarrow: {
    top: 8,
    right: 8,
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  favoriteButtonActive: {
    backgroundColor: COLORS.surfaceAlt,
  },
  likesBadge: {
    position: 'absolute',
    top: 66,
    right: 12,
    zIndex: 20,
    backgroundColor: COLORS.overlaySlate75,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  likesBadgeNarrow: {
    top: 48,
    right: 8,
  },
  likesBadgeEmpty: {
    backgroundColor: COLORS.scrimSoft,
  },
  likesText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  likesTextEmpty: {
    color: COLORS.overlayWhite70,
  },
  content: {
    padding: SPACING.lg,
    minHeight: 156,
  },
  contentNarrow: {
    padding: SPACING.sm + 2,
    minHeight: 0,
  },
  contentCompact: {
    padding: SPACING.sm + 2,
    paddingVertical: 8,
    minHeight: 0,
  },
  title: {
    ...typography.subtitle,
    color: COLORS.onSurface,
    marginBottom: 6,
  },
  titleNarrow: {
    fontSize: 14,
    lineHeight: 19,
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,
  },
  location: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
    flex: 1,
  },
  neighborhoodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: COLORS.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 8,
  },
  neighborhoodBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  metaRowNarrow: {
    flexWrap: 'wrap',
    gap: 6,
  },
  metaTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primaryContainer,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  metaTagText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  metaDate: {
    fontSize: 12,
    color: COLORS.onSurfaceSoft,
    maxWidth: 110,
    textAlign: 'right',
  },
  metaDateNarrow: {
    maxWidth: '100%',
    textAlign: 'left',
  },
  details: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 10,
    flexWrap: 'wrap',
  },
  detailsNarrow: {
    gap: 8,
    marginBottom: 8,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailText: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 'auto',
    gap: SPACING.sm,
  },
  priceRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  priceNarrow: {
    fontSize: 15,
  },
  priceActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  priceActionsFull: {
    width: '100%',
  },
  detailsButton: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.full,
    alignItems: 'center',
  },
  detailsButtonFull: {
    width: '100%',
  },
  detailsButtonNarrow: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  detailsButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
});

export default React.memo(PropertyCard);
