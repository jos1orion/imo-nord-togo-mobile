import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TouchableOpacity,
  Dimensions,
  useWindowDimensions,
  Linking,
  StatusBar,
  Platform,
  InteractionManager,
} from 'react-native';
import { AppAlert as Alert } from '../components/ui/appAlertService';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StackNavigationProp } from '@react-navigation/stack';
import { useApp } from '../context/AppContext';
import { useSmartGuideTrigger } from '../context/SmartGuideContext';
import { shareContent } from '../lib/shareContent';
import { logger } from '../lib/logger';
import { useThemeColors, useThemedStyles } from '../theme/useThemedStyles';
import { PROPERTY_TYPE_COLORS } from '../types';
import { getOfficialWebsiteUrl } from '../constants/appConfig';
import { RootStackParamList } from '../../App';
import { COLORS } from '../theme/colors';
import { canViewProperty, isPublicProperty } from '../utils/propertyVisibility';
import { RADIUS, SPACING } from '../theme/spacing';
import { typography } from '../theme/typography';
import { FullscreenImageViewer, PriceTag, formatPriceTagValue } from '../components/ui';
import PropertyImage from '../components/ui/PropertyImage';
import { SmartGuideFloatingButton } from '../components/SmartGuideFloatingButton';

const { width } = Dimensions.get('window');
const CONTENT_MAX_WIDTH = 1040;
const DESKTOP_GUTTER_THRESHOLD = 1360;

type NavigationProp = StackNavigationProp<RootStackParamList>;
type DetailRouteProp = RouteProp<RootStackParamList, 'PropertyDetail'>;

const PropertyDetailScreen: React.FC = () => {
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const styles = useThemedStyles(baseStyles);
  const themeColors = useThemeColors();
  const navigation = useNavigation<NavigationProp>();
  const insets = useSafeAreaInsets();
  const route = useRoute<DetailRouteProp>();
  const openSmartGuide = useSmartGuideTrigger();
  const isLargeViewport = viewportWidth >= 768;
  const galleryWidth = Math.min(viewportWidth, CONTENT_MAX_WIDTH);
  const galleryHeight = viewportWidth >= 1024 ? 500 : viewportWidth >= 768 ? 420 : 300;
  const isCompactMobile = viewportWidth < 380;
  const isSmallMobile = viewportWidth < 420;
  const showInlineSmartGuide = viewportWidth < DESKTOP_GUTTER_THRESHOLD;
  const [now] = useState(() => Date.now());
  const {
    properties,
    clients,
    users,
    toggleFavorite,
    isFavorite,
    trackPropertyView,
    trackContact,
    trackShare,
    propertyStats,
    t,
    tType,
    tStatus,
    currentUser,
    updatePropertyStatus,
    completeProperty,
  } = useApp();

  const property = properties.find(p => p.id === route.params.propertyId);
  const favorite = property ? isFavorite(property.id) : false;
  const stats = property
    ? propertyStats[property.id] || { views: 0, contacts: 0, shares: 0, likes: 0 }
    : null;
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [trackedPropertyId, setTrackedPropertyId] = useState(property?.id);
  if (property?.id !== trackedPropertyId) {
    setTrackedPropertyId(property?.id);
    setActiveImageIndex(0);
    setViewerIndex(0);
  }
  const imageScrollRef = useRef<ScrollView>(null);
  const programmaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeImageIndexRef = useRef(0);

  useEffect(() => {
    activeImageIndexRef.current = activeImageIndex;
  }, [activeImageIndex]);

  useEffect(() => () => {
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
  }, []);

  const currentPropertyId = property?.id;
  useEffect(() => {
    if (!currentPropertyId) return;
    trackPropertyView(currentPropertyId);
  }, [currentPropertyId, trackPropertyView]);

  useEffect(() => {
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    imageScrollRef.current?.scrollTo({
      x: activeImageIndexRef.current * galleryWidth,
      y: 0,
      animated: false,
    });
    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 150);
  }, [galleryWidth]);

  const agentPhone = useMemo(() => {
    if (!property) return '';
    const candidates = [
      property.contactPhone,
      property.client?.phone,
      clients.find(c => c.id === property.clientId)?.phone,
      users.find(u => u.id === property.clientId)?.phone,
      users.find(u => u.id === property.ownerId)?.phone,
      currentUser && (property.ownerId === currentUser.id || property.clientId === currentUser.id)
        ? currentUser.phone
        : null,
    ];
    return candidates.find(phone => typeof phone === 'string' && phone.trim().length > 0)?.trim() ?? '';
  }, [
    property,
    clients,
    users,
    currentUser,
  ]);

  const similarProperties = useMemo(() => {
    if (!property) return [];
    return properties
      .filter(p => isPublicProperty(p) && p.id !== property.id && p.type === property.type)
      .slice(0, 6);
  }, [properties, property]);

  if (!property || !canViewProperty(property, currentUser?.id)) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{t('property_not_found')}</Text>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.backLink}>{t('back')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const normalizeDigits = (value: string) => {
    const digits = value.replace(/\D/g, '');
    if (digits.startsWith('00')) return digits.slice(2);
    if (digits.startsWith('228')) return digits;
    return digits.length === 8 ? `228${digits}` : digits;
  };
  const buildTelUrl = (value: string) => {
    const digits = normalizeDigits(value);
    return digits ? `tel:+${digits}` : '';
  };

  const openExternal = async (primary: string, fallback?: string, errorText?: string) => {
    try {
      const canOpen = await Linking.canOpenURL(primary);
      if (canOpen) {
        await Linking.openURL(primary);
        return;
      }
      if (fallback) {
        const canFallback = await Linking.canOpenURL(fallback);
        if (canFallback) {
          await Linking.openURL(fallback);
          return;
        }
      }
      Alert.alert(t('error'), errorText || t('property_link_unavailable'));
    } catch {
      Alert.alert(t('error'), errorText || t('property_link_unavailable'));
    }
  };

  const handleContactAgent = () => {
    if (!agentPhone) {
      Alert.alert(t('contact'), t('property_phone_unavailable'));
      return;
    }
    const telUrl = buildTelUrl(agentPhone);
    if (!telUrl) {
      Alert.alert(t('contact'), t('property_phone_unavailable'));
      return;
    }
    openExternal(telUrl);
    trackContact(property.id);
  };

  const handleWhatsApp = () => {
    if (!agentPhone) {
      Alert.alert('WhatsApp', t('property_phone_unavailable'));
      return;
    }
    const phone = normalizeDigits(agentPhone);
    if (!phone) {
      Alert.alert('WhatsApp', t('property_phone_unavailable'));
      return;
    }
    openExternal(
      `whatsapp://send?phone=${phone}`,
      `https://wa.me/${phone}`,
      t('property_whatsapp_unavailable')
    );
    trackContact(property.id);
  };

  const handleShare = async () => {
    try {
      const locationLabel = [property.neighborhood, property.location].filter(Boolean).join(', ');
      const shareUrl = `${Platform.OS === 'web' && typeof window !== 'undefined'
        ? window.location.origin
        : getOfficialWebsiteUrl()}/property/${encodeURIComponent(property.id)}`;
      const result = await shareContent({
        title: property.title,
        message: `${property.title} - ${formatPriceTagValue(property.price, property.currency)} - ${locationLabel}\n${shareUrl}`,
        url: shareUrl,
      });
      if (result !== 'cancelled') {
        if (result === 'copied') Alert.alert(t('success'), t('share_copied'));
        trackShare(property.id);
      }
    } catch (error) {
      logger.error('Unable to share property.', error);
      Alert.alert(
        t('error'),
        error instanceof Error ? error.message : t('property_link_unavailable')
      );
    }
  };

  const handleGoBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      InteractionManager.runAfterInteractions(() =>
        navigation.navigate('MainTabs', { screen: 'Home' })
      );
    }
  };

  const isValidImage = (value?: string | null) =>
    typeof value === 'string' && value.trim().length > 0 && value !== 'null';

  const images = (property.images || []).filter(isValidImage);
  const displayImages = images.length > 0 ? images : [''];
  const createdTime = new Date(property.createdAt).getTime();
  const isNew = Number.isFinite(createdTime) && now - createdTime < 7 * 24 * 60 * 60 * 1000;
  const isVerified = (property.listingStatus ?? 'approved') === 'approved';
  const isOwner = Boolean(currentUser?.id && property.ownerId === currentUser.id);

  const handleCompleteTransaction = (completionType: 'sold' | 'rented') => {
    const statusLabel = completionType === 'sold' ? t('status_sold') : t('status_rented');
    Alert.alert(
      t('property_confirmation'),
      t('property_mark_status_confirm').replace('{{status}}', statusLabel),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: t('confirm'),
          style: 'destructive',
          onPress: async () => {
            try {
              await completeProperty(property.id, completionType);
              Alert.alert(
                t('property_status_updated'),
                t('property_marked_status').replace('{{status}}', statusLabel)
              );
            } catch (e) {
              const message = e instanceof Error ? e.message : t('publish_unknown_error');
              Alert.alert(t('error'), message);
            }
          },
        },
      ]
    );
  };

  const handleMarkAvailable = () => {
    Alert.alert(t('property_confirmation'), t('property_restore_confirm'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('confirm'),
        onPress: async () => {
          try {
            await updatePropertyStatus(property.id, 'available');
            Alert.alert(t('property_status_updated'), t('property_restored'));
          } catch (e) {
            const message = e instanceof Error ? e.message : t('publish_unknown_error');
            Alert.alert(t('error'), message);
          }
        },
      },
    ]);
  };
  const resolveSwipeIndex = (offsetX: number, itemWidth: number) => {
    if (itemWidth <= 0 || displayImages.length <= 1) return 0;
    return Math.max(0, Math.min(displayImages.length - 1, Math.round(offsetX / itemWidth)));
  };

  const openViewerAt = (index: number) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const safeIndex = Math.max(0, Math.min(displayImages.length - 1, index));
    activeImageIndexRef.current = safeIndex;
    setActiveImageIndex(safeIndex);
    setViewerIndex(safeIndex);
    scrollMainGallery(safeIndex, false);
    setViewerOpen(true);
  };

  const scrollMainGallery = (index: number, animated: boolean) => {
    const shouldAnimate = animated && Platform.OS !== 'web';
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    imageScrollRef.current?.scrollTo({ x: index * galleryWidth, y: 0, animated: shouldAnimate });
    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, shouldAnimate ? 420 : Platform.OS === 'web' ? 250 : 150);
  };

  const closeViewer = () => {
    const lockedIndex = activeImageIndexRef.current;
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    setViewerOpen(false);
    setActiveImageIndex(lockedIndex);
    setViewerIndex(lockedIndex);
    requestAnimationFrame(() => {
      scrollMainGallery(lockedIndex, false);
    });
  };

  const handleViewerIndexChange = (nextIndex: number) => {
    const safeIndex = Math.max(0, Math.min(displayImages.length - 1, nextIndex));
    activeImageIndexRef.current = safeIndex;
    setViewerIndex(safeIndex);
    setActiveImageIndex(safeIndex);
    scrollMainGallery(safeIndex, false);
  };

  return (
    <View
      style={[
        styles.container,
        Platform.OS === 'web' && { height: viewportHeight, maxHeight: viewportHeight, overflow: 'hidden' },
      ]}
    >
      <StatusBar barStyle="light-content" />

      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={styles.mainScrollContent}
        showsVerticalScrollIndicator={false}
      >
      {/* Header Image */}
      <View
        style={[
          styles.imageContainer,
          isLargeViewport && styles.imageContainerDesktop,
          { width: galleryWidth, height: galleryHeight },
        ]}
      >
        <ScrollView
          ref={imageScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          decelerationRate="fast"
          snapToInterval={galleryWidth}
          snapToAlignment="start"
          style={styles.galleryScroll}
          contentContainerStyle={styles.galleryScrollContent}
          onScroll={event => {
            if (programmaticScrollRef.current || viewerOpen) return;
            const index = resolveSwipeIndex(event.nativeEvent.contentOffset.x, galleryWidth);
            activeImageIndexRef.current = index;
            setActiveImageIndex(index);
            setViewerIndex(index);
          }}
          onMomentumScrollEnd={event => {
            if (programmaticScrollRef.current || viewerOpen) return;
            const index = resolveSwipeIndex(event.nativeEvent.contentOffset.x, galleryWidth);
            activeImageIndexRef.current = index;
            setActiveImageIndex(index);
            setViewerIndex(index);
          }}
          scrollEventThrottle={16}
          >
            {displayImages.map((uri, index) => (
              <Pressable
                key={`${uri}-${index}`}
                style={{ width: galleryWidth, height: galleryHeight }}
                onPress={() => openViewerAt(index)}
                accessibilityRole="imagebutton"
                accessibilityLabel={`${property.title}, ${index + 1}/${displayImages.length}`}
                accessibilityState={{ selected: index === activeImageIndex }}
                testID={`detail-image-slide-${index}`}
              >
                <PropertyImage
                  uri={uri}
                  style={[styles.image, { width: galleryWidth, height: galleryHeight }]}
                  resizeMode={isLargeViewport ? 'contain' : 'cover'}
                />
              </Pressable>
            ))}
          </ScrollView>
        <View
          style={[styles.imageOverlay, { paddingTop: Math.max(insets.top + 12, 16) }]}
          pointerEvents="box-none"
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleGoBack}
            accessibilityRole="button"
            accessibilityLabel={t('back')}
          >
            <Ionicons name="arrow-back" size={24} color={themeColors.onSurface} />
          </TouchableOpacity>

          <View style={styles.overlayRightActions} pointerEvents="box-none">
            <View style={[styles.typeBadge, { backgroundColor: PROPERTY_TYPE_COLORS[property.type] }]}>
              <Text style={styles.typeText} numberOfLines={1}>{tType(property.type)}</Text>
            </View>

            <TouchableOpacity
              style={[styles.favoriteButton, favorite && styles.favoriteButtonActive]}
              accessibilityRole="button"
              accessibilityLabel={favorite ? t('a11y_remove_favorite') : t('a11y_add_favorite')}
              onPress={() => {
                void toggleFavorite(property.id).catch(error => {
                  Alert.alert(t('error'), error instanceof Error ? error.message : t('error'));
                });
              }}
            >
              <Ionicons name={favorite ? 'heart' : 'heart-outline'} size={20} color={favorite ? themeColors.danger : themeColors.onSurface} />
            </TouchableOpacity>
          </View>
        </View>
        {displayImages.length > 1 && (
          <View
            style={[styles.imageDots, isLargeViewport && styles.imageDotsDesktop]}
            pointerEvents="none"
            testID="detail-image-dots"
          >
            {displayImages.map((_, index) => (
              <View
                key={`dot-${index}`}
                style={[styles.imageDot, index === activeImageIndex && styles.imageDotActive]}
                testID={`detail-image-dot-${index}`}
              />
            ))}
          </View>
        )}
        {(isLargeViewport || Platform.OS === 'web') && displayImages.length > 1 && (
          <>
            <TouchableOpacity
              style={[
                styles.galleryNavButton,
                styles.galleryNavPrev,
                activeImageIndex === 0 && styles.galleryNavDisabled,
              ]}
              onPress={() => {
                const prevIndex = Math.max(0, activeImageIndex - 1);
                activeImageIndexRef.current = prevIndex;
                setActiveImageIndex(prevIndex);
                setViewerIndex(prevIndex);
                scrollMainGallery(prevIndex, true);
              }}
              disabled={activeImageIndex === 0}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_prev_photo')}
            >
              <Ionicons name="chevron-back" size={22} color={themeColors.white} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.galleryNavButton,
                styles.galleryNavNext,
                activeImageIndex >= displayImages.length - 1 && styles.galleryNavDisabled,
              ]}
              onPress={() => {
                const nextIndex = Math.min(displayImages.length - 1, activeImageIndex + 1);
                activeImageIndexRef.current = nextIndex;
                setActiveImageIndex(nextIndex);
                setViewerIndex(nextIndex);
                scrollMainGallery(nextIndex, true);
              }}
              disabled={activeImageIndex >= displayImages.length - 1}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_next_photo')}
            >
              <Ionicons name="chevron-forward" size={22} color={themeColors.white} />
            </TouchableOpacity>
          </>
        )}
        <View
          style={[styles.imageCounter, isLargeViewport && styles.imageCounterDesktop]}
          pointerEvents="none"
          accessible
          accessibilityRole="text"
          accessibilityLabel={`${activeImageIndex + 1}/${displayImages.length}`}
          testID="detail-image-counter"
        >
          <Text style={styles.imageCounterText} numberOfLines={1}>{activeImageIndex + 1}/{displayImages.length}</Text>
        </View>
      </View>

      <View style={[styles.content, isLargeViewport && styles.contentDesktop]}>
        <View style={styles.contentInner}>
        {displayImages.length > 1 && (
          <View style={styles.thumbsRow} testID="detail-thumbs-row">
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {displayImages.map((uri, index) => (
                <TouchableOpacity
                  key={`thumb-${uri}-${index}`}
                  style={[
                    styles.thumbWrapper,
                    index === activeImageIndex && styles.thumbWrapperActive,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${property.title}, ${index + 1}/${displayImages.length}`}
                  accessibilityState={{ selected: index === activeImageIndex }}
                  testID={`detail-thumb-${index}`}
                  onPress={() => {
                    activeImageIndexRef.current = index;
                    setActiveImageIndex(index);
                    setViewerIndex(index);
                    scrollMainGallery(index, true);
                  }}
                >
                  <PropertyImage
                    uri={uri}
                    style={styles.thumbImage}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        <View style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View style={styles.detailInfo}>
              <Text style={styles.detailTitle}>{property.title}</Text>
              <View style={styles.locationRow}>
                <Ionicons name="location" size={14} color={themeColors.onSurfaceSoft} />
                <Text style={styles.location}>
                  {[property.neighborhood, property.location].filter(Boolean).join(', ') || t('property_location_unknown')}
                </Text>
              </View>
              <Text style={styles.locationPrivacyNote}>
                {t('property_location_privacy')}
              </Text>
            </View>
            <PriceTag
              price={property.price}
              currency={property.currency}
              size="lg"
              style={styles.detailPrice}
            />
          </View>

          <View style={styles.badgeRow}>
            {property.featured && (
              <View style={[styles.tagBadge, styles.tagFeatured]}>
                <Ionicons name="star" size={12} color={themeColors.gold} />
                <Text style={styles.tagText}>{t('card_badge_top')}</Text>
              </View>
            )}
            {isVerified && (
              <View style={[styles.tagBadge, styles.tagVerified]}>
                <Ionicons name="checkmark-circle" size={12} color={themeColors.primary} />
                <Text style={styles.tagText}>{t('card_badge_verified')}</Text>
              </View>
            )}
            {isNew && (
              <View style={[styles.tagBadge, styles.tagNew]}>
                <Ionicons name="sparkles" size={12} color={themeColors.gold} />
                <Text style={styles.tagText}>{t('card_badge_new')}</Text>
              </View>
            )}
            <View style={[
              styles.tagBadge,
              property.status === 'available' ? styles.tagAvailable : styles.tagOccupied,
            ]}>
              <Text style={styles.tagText}>{tStatus(property.status)}</Text>
            </View>
          </View>

          {(property.bedrooms !== undefined || property.bathrooms !== undefined || property.area !== undefined) && (
            <View style={styles.detailStats}>
              {property.bedrooms !== undefined && (
                <View style={styles.detailStat}>
                  <Ionicons name="bed" size={16} color={themeColors.primary} />
                  <Text style={styles.detailStatText}>{property.bedrooms} {t('property_bedrooms')}</Text>
                </View>
              )}
              {property.bathrooms !== undefined && (
                <View style={styles.detailStat}>
                  <Ionicons name="water" size={16} color={themeColors.primary} />
                  <Text style={styles.detailStatText}>{property.bathrooms} {t('property_bathrooms')}</Text>
                </View>
              )}
              {property.area !== undefined && (
                <View style={styles.detailStat}>
                  <Ionicons name="resize" size={16} color={themeColors.primary} />
                  <Text style={styles.detailStatText}>{property.area} m2</Text>
                </View>
              )}
            </View>
          )}

          <View style={styles.detailActions}>
            <TouchableOpacity style={styles.primaryCta} onPress={handleContactAgent}>
              <Text style={styles.primaryCtaText}>{t('property_check_availability')}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {isOwner && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('property_manage_listing')}</Text>
            <Text style={styles.ownerHint}>
              {t('property_owner_hint')}
            </Text>
            <View style={styles.ownerActions}>
              {property.status === 'available' && (
                <>
                  <TouchableOpacity style={styles.ownerActionPrimary} onPress={() => handleCompleteTransaction('sold')}>
                    <Ionicons name="cash" size={16} color={themeColors.white} />
                    <Text style={styles.ownerActionTextPrimary}>{t('property_mark_sold')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.ownerActionPrimary} onPress={() => handleCompleteTransaction('rented')}>
                    <Ionicons name="home" size={16} color={themeColors.white} />
                    <Text style={styles.ownerActionTextPrimary}>{t('property_mark_rented')}</Text>
                  </TouchableOpacity>
                </>
              )}
              {property.status === 'occupied' && (
                <TouchableOpacity style={styles.ownerActionGhost} onPress={handleMarkAvailable}>
                  <Ionicons name="refresh" size={16} color={themeColors.primary} />
                  <Text style={styles.ownerActionTextGhost}>{t('property_restore_available')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {stats && (
          <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('stats')}</Text>
          <View style={styles.statLine}>
            <Text style={styles.statLineLabel}>{t('views')}</Text>
            <Text style={styles.statLineValue}>{stats.views}</Text>
          </View>
          <View style={styles.statLine}>
            <Text style={styles.statLineLabel}>{t('contacts')}</Text>
            <Text style={styles.statLineValue}>{stats.contacts}</Text>
          </View>
          <View style={styles.statLine}>
            <Text style={styles.statLineLabel}>{t('shares')}</Text>
            <Text style={styles.statLineValue}>{stats.shares}</Text>
          </View>
          <View style={styles.statLine}>
            <Text style={styles.statLineLabel}>{t('likes')}</Text>
            <Text style={styles.statLineValue}>{stats.likes}</Text>
          </View>
        </View>
      )}

      {/* Description */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('description')}</Text>
        <Text style={styles.description}>{property.description}</Text>
      </View>

        {/* Amenities */}
        {property.amenities.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('amenities')}</Text>
            <View style={styles.amenities}>
              {property.amenities.map((amenity, index) => (
                <View key={index} style={styles.amenityChip}>
                  <Ionicons name="checkmark-circle" size={16} color={themeColors.primary} />
                  <Text style={styles.amenityText}>{amenity}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Contact Agency */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('contact')}</Text>
          <Text style={styles.contactNote}>{t('property_contact_hint')}</Text>
          <View style={[styles.contactButtons, isSmallMobile && styles.contactButtonsCompact]}>
            <TouchableOpacity
              style={[
                styles.contactButton,
                styles.contactButtonPrimary,
                isSmallMobile && styles.contactButtonCompact,
              ]}
              accessibilityRole="button"
              onPress={handleContactAgent}
            >
              <Ionicons name="call" size={isSmallMobile ? 16 : 18} color={themeColors.white} />
              <Text
                style={[
                  styles.contactButtonText,
                  styles.contactButtonTextOnPrimary,
                  isSmallMobile && styles.contactButtonTextCompact,
                ]}
                numberOfLines={1}
              >
                {isSmallMobile ? t('call') : t('call_agency')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.contactButton,
                styles.contactButtonAccent,
                isSmallMobile && styles.contactButtonCompact,
              ]}
              accessibilityRole="button"
              onPress={handleWhatsApp}
            >
              <Ionicons name="logo-whatsapp" size={isSmallMobile ? 16 : 18} color={themeColors.white} />
              <Text
                style={[
                  styles.contactButtonText,
                  styles.contactButtonTextOnPrimary,
                  isSmallMobile && styles.contactButtonTextCompact,
                ]}
                numberOfLines={1}
              >
                WhatsApp
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.contactButton,
                styles.contactButtonGhost,
                isSmallMobile && styles.contactButtonCompact,
              ]}
              accessibilityRole="button"
              onPress={handleShare}
            >
              <Ionicons name="share-social" size={isSmallMobile ? 16 : 18} color={themeColors.primary} />
              <Text
                style={[
                  styles.contactButtonText,
                  isSmallMobile && styles.contactButtonTextCompact,
                ]}
                numberOfLines={1}
              >
                {t('share')}
              </Text>
            </TouchableOpacity>
          </View>

        </View>

        {similarProperties.length > 0 && (
          <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('similar')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {similarProperties.map(item => {
                  const cover = (item.images || []).find(isValidImage);
                  return (
                  <View key={item.id} style={styles.similarCard}>
                    <TouchableOpacity onPress={() => InteractionManager.runAfterInteractions(() => navigation.push('PropertyDetail', { propertyId: item.id }))}>
                      <PropertyImage
                        uri={cover}
                        style={styles.similarImage}
                      />
                      <Text style={styles.similarTitle}>{item.title}</Text>
                      <PriceTag price={item.price} currency={item.currency} size="sm" />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        )}

        {showInlineSmartGuide && (
          <View style={styles.smartGuideInlineRow} testID="detail-smart-guide-inline">
            <SmartGuideFloatingButton onPress={openSmartGuide} />
          </View>
        )}

        </View>
        <View style={[styles.bottomPadding, { height: showInlineSmartGuide ? 24 : 20 }]} />
      </View>
      </ScrollView>

      <View
        style={[
          styles.bottomActions,
          { paddingBottom: Math.max(insets.bottom, 12) + 8 },
        ]}
      >
        <View style={[styles.bottomActionsInner, isCompactMobile && styles.bottomActionsInnerCompact]}>
          <TouchableOpacity
            style={[styles.contactQuick, isCompactMobile && styles.quickButtonCompact]}
            accessibilityRole="button"
            onPress={handleContactAgent}
          >
            <Ionicons name="call" size={17} color={themeColors.primary} />
            <Text style={[styles.contactQuickText, isCompactMobile && styles.quickButtonTextCompact]} numberOfLines={1}>{t('call')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.whatsappQuick, isCompactMobile && styles.quickButtonCompact]}
            accessibilityRole="button"
            onPress={handleWhatsApp}
          >
            <Ionicons name="logo-whatsapp" size={17} color={themeColors.white} />
            <Text style={[styles.whatsappQuickText, isCompactMobile && styles.quickButtonTextCompact]} numberOfLines={1}>WhatsApp</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.shareQuick, isCompactMobile && styles.quickButtonCompact]}
            accessibilityRole="button"
            onPress={handleShare}
          >
            <Ionicons name="share-social" size={17} color={themeColors.primary} />
            <Text style={[styles.shareText, isCompactMobile && styles.quickButtonTextCompact]} numberOfLines={1}>{t('share')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FullscreenImageViewer
        visible={viewerOpen}
        images={displayImages}
        initialIndex={viewerIndex}
        onIndexChange={handleViewerIndexChange}
        onClose={closeViewer}
        closeLabel={t('close')}
        prevLabel={t('a11y_prev_photo')}
        nextLabel={t('a11y_next_photo')}
        modalTestID="detail-viewer-modal"
        closeTestID="detail-viewer-close"
        counterTestID="detail-viewer-counter"
        prevTestID="detail-viewer-prev"
        nextTestID="detail-viewer-next"
      />

    </View>
  );
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.background,
  },
  mainScroll: {
    flex: 1,
    minHeight: 0,
  },
  mainScrollContent: {
    flexGrow: 1,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 18,
    color: COLORS.onSurfaceMuted,
  },
  backLink: {
    fontSize: 16,
    color: COLORS.primary,
    marginTop: 12,
  },
  imageContainer: {
    height: 300,
    alignSelf: 'center',
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: COLORS.onSurface,
  },
  imageContainerDesktop: {
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  galleryScroll: {
    width: '100%',
    height: '100%',
  },
  galleryScrollContent: {
    height: '100%',
  },
  image: {
    width,
    height: 300,
  },
  imageDots: {
    position: 'absolute',
    bottom: 38,
    left: 0,
    right: 0,
    paddingHorizontal: 64,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    gap: 6,
  },
  imageDotsDesktop: {
    bottom: 18,
  },
  imageCounter: {
    position: 'absolute',
    right: 14,
    bottom: 34,
    zIndex: 10,
    minWidth: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: COLORS.overlayNavy72,
  },
  imageCounterDesktop: {
    bottom: 14,
  },
  imageCounterText: { color: COLORS.white, fontSize: 13, fontWeight: '700', flexShrink: 0 },
  galleryNavButton: {
    position: 'absolute',
    top: '50%',
    marginTop: -20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.scrimStrong,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.overlayWhite35,
  },
  galleryNavPrev: {
    left: 14,
  },
  galleryNavNext: {
    right: 14,
  },
  galleryNavDisabled: {
    opacity: 0.35,
  },
  imageDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.overlayWhite50,
  },
  imageDotActive: {
    backgroundColor: COLORS.surface,
    width: 18,
  },
  thumbsRow: {
    paddingTop: 12,
    paddingBottom: 4,
    paddingHorizontal: 16,
  },
  thumbWrapper: {
    width: 72,
    height: 56,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
    marginRight: 10,
    overflow: 'hidden',
  },
  thumbWrapperActive: {
    borderColor: COLORS.primary,
  },
  thumbImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  imageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 5,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    padding: 16,
  },
  overlayRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 1,
    gap: 8,
  },
  favoriteButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.overlayWhite95,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  favoriteButtonActive: {
    backgroundColor: COLORS.surface,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.overlayWhite95,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  typeBadge: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    flexShrink: 1,
  },
  typeText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '600',
  },
  content: {
    backgroundColor: COLORS.background,
    marginTop: -22,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 12,
  },
  contentDesktop: {
    marginTop: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingTop: 16,
  },
  contentInner: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  smartGuideInlineRow: {
    marginHorizontal: 16,
    marginTop: 16,
    alignItems: 'flex-end',
  },
  detailCard: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOpacity: 0.06,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: 12,
  },
  detailInfo: {
    flex: 1,
    minWidth: 160,
  },
  detailPrice: {
    flexShrink: 0,
  },
  detailTitle: {
    ...typography.title,
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.onSurface,
    marginBottom: 6,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 12,
  },
  location: {
    fontSize: 14,
    color: COLORS.onSurfaceMuted,
  },
  locationPrivacyNote: {
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.onSurfaceMuted,
    marginTop: -8,
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
    marginBottom: 10,
  },
  tagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  tagFeatured: {
    backgroundColor: COLORS.primaryContainer,
    borderColor: COLORS.primaryContainer,
  },
  tagVerified: {
    backgroundColor: COLORS.primaryContainer,
    borderColor: COLORS.borderStrong,
  },
  tagNew: {
    backgroundColor: COLORS.warningContainer,
    borderColor: COLORS.onWarningContainer,
  },
  tagAvailable: {
    backgroundColor: COLORS.successContainer,
    borderColor: COLORS.onSuccessContainer,
  },
  tagOccupied: {
    backgroundColor: COLORS.dangerContainer,
    borderColor: COLORS.onDangerContainer,
  },
  tagText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  detailStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  detailStatText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  detailActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  primaryCta: {
    flex: 1,
    backgroundColor: COLORS.primaryDark,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryCtaText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.white,
  },
  section: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
    marginBottom: 12,
  },
  ownerHint: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
    marginBottom: 12,
    lineHeight: 18,
  },
  ownerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  ownerActionPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primaryDark,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  ownerActionTextPrimary: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.white,
  },
  ownerActionGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: COLORS.primaryContainer,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
  },
  ownerActionTextGhost: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statLineLabel: {
    fontSize: 13,
    color: COLORS.onSurfaceMuted,
  },
  statLineValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.onSurface,
  },
  description: {
    fontSize: 14,
    color: COLORS.onSurfaceMuted,
    lineHeight: 22,
  },
  amenities: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  amenityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.background,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  amenityText: {
    fontSize: 13,
    color: COLORS.primary,
  },
  similarCard: {
    width: 160,
    marginRight: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    padding: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  similarImage: {
    width: '100%',
    height: 100,
    borderRadius: 12,
    marginBottom: 6,
  },
  similarTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  saleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.danger,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  saleBannerText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.white,
  },
  contactNote: {
    fontSize: 13,
    color: COLORS.onSurfaceMuted,
    marginBottom: 12,
  },
  contactButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  contactButtonsCompact: {
    flexWrap: 'nowrap',
    gap: 6,
  },
  contactButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 8,
    backgroundColor: COLORS.infoContainer,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
  },
  contactButtonCompact: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingHorizontal: 8,
    gap: 4,
  },
  contactButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
  },
  contactButtonTextCompact: {
    fontSize: 12,
  },
  contactButtonPrimary: {
    backgroundColor: COLORS.primaryDark,
  },
  contactButtonAccent: {
    backgroundColor: COLORS.accent,
  },
  contactButtonGhost: {
    backgroundColor: COLORS.infoContainer,
  },
  contactButtonTextOnPrimary: {
    color: COLORS.white,
  },
  ownerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    padding: 16,
    borderRadius: 12,
  },
  ownerAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerInitials: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.white,
  },
  ownerInfo: {
    marginLeft: 12,
  },
  ownerName: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.onSurface,
  },
  ownerPhone: {
    fontSize: 14,
    color: COLORS.onSurfaceMuted,
    marginTop: 4,
  },
  bottomPadding: {
    height: 20,
  },
  bottomActions: {
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 8,
  },
  bottomActionsInner: {
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    paddingHorizontal: 16,
    gap: 10,
  },
  bottomActionsInnerCompact: {
    paddingHorizontal: 12,
    gap: 6,
  },
  quickButtonCompact: {
    paddingHorizontal: 6,
    paddingVertical: 11,
    gap: 4,
  },
  quickButtonTextCompact: {
    fontSize: 12,
    flexShrink: 1,
  },
  shareButton: {
    flex: 1,
    minWidth: 120,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.infoContainer,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  shareText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  reportButton: {
    flex: 1,
    minWidth: 120,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.dangerContainer,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 6,
  },
  reportText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.danger,
  },
  contactQuick: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.infoContainer,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: 12,
    gap: 6,
  },
  contactQuickText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primary,
  },
  whatsappQuick: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.accent,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: 12,
    gap: 6,
  },
  whatsappQuickText: { fontSize: 13, fontWeight: '700', color: COLORS.white },
  shareQuick: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.infoContainer,
    paddingHorizontal: 10,
    paddingVertical: 13,
    borderRadius: 12,
    gap: 6,
  },
  backQuick: {
    flex: 1,
    minWidth: 120,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 6,
  },
  backQuickText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.white,
  },
  messageButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.infoContainer,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  actionDisabled: {
    opacity: 0.5,
  },
  messageText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.primary,
  },
  callButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
  },
  callButtonDisabled: {
    opacity: 0.5,
  },
  callText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.white,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: COLORS.scrim40,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.onSurface,
    marginBottom: 12,
  },
  modalLabel: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
    fontWeight: '600',
    marginBottom: 6,
  },
  reasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
  },
  reasonChipActive: {
    backgroundColor: COLORS.primary,
  },
  reasonChipText: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
    fontWeight: '600',
  },
  reasonChipTextActive: {
    color: COLORS.white,
  },
  reportInput: {
    minHeight: 80,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: 10,
    padding: 10,
    textAlignVertical: 'top',
    marginBottom: 12,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancel: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.surfaceAlt,
  },
  modalCancelText: {
    fontSize: 12,
    color: COLORS.onSurfaceMuted,
    fontWeight: '600',
  },
  modalSubmit: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
  },
  modalSubmitText: {
    fontSize: 12,
    color: COLORS.white,
    fontWeight: '700',
  },
});

export default PropertyDetailScreen;
