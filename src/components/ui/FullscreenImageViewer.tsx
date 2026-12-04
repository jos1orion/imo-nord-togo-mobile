import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { COLORS, type ThemePalette } from '../../theme/colors';
import { useThemeColors, useThemedStyles } from '../../theme/useThemedStyles';
import PropertyImage from './PropertyImage';

export type FullscreenImageViewerProps = {
  visible: boolean;
  images: string[];
  initialIndex: number;
  onIndexChange?: (index: number) => void;
  onClose: () => void;
  closeLabel: string;
  prevLabel?: string;
  nextLabel?: string;
  modalTestID?: string;
  closeTestID?: string;
  counterTestID?: string;
  prevTestID?: string;
  nextTestID?: string;
};

const FALLBACK_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const FALLBACK_INSETS_CONTEXT = React.createContext(FALLBACK_INSETS);

const clampIndex = (index: number, count: number): number => {
  if (count <= 1) return 0;
  return Math.max(0, Math.min(count - 1, index));
};

const FullscreenImageViewer: React.FC<FullscreenImageViewerProps> = ({
  visible,
  images,
  initialIndex,
  onIndexChange,
  onClose,
  closeLabel,
  prevLabel = 'Photo précédente',
  nextLabel = 'Photo suivante',
  modalTestID,
  closeTestID,
  counterTestID,
  prevTestID,
  nextTestID,
}) => {
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const insets = React.useContext(SafeAreaInsetsContext ?? FALLBACK_INSETS_CONTEXT) ?? FALLBACK_INSETS;
  const themeColors = useThemeColors() as ThemePalette;
  const styles = useThemedStyles(baseStyles);
  const safeImages = images.length > 0 ? images : [''];
  const slideWidth = Math.max(1, viewportWidth);
  const slideHeight = Math.max(1, viewportHeight);

  const topSafeOffset = Math.max(insets.top, 12);
  const bottomSafeOffset = Math.max(insets.bottom, 12);
  const topBarHeight = topSafeOffset + 56;
  const bottomBarHeight = bottomSafeOffset + 52;
  const horizontalGutter = slideWidth >= 768 && safeImages.length > 1 ? 76 : 12;
  const imageWidth = Math.max(180, slideWidth - horizontalGutter * 2);
  const imageHeight = Math.max(180, slideHeight - topBarHeight - bottomBarHeight);

  const [currentIndex, setCurrentIndex] = useState(() =>
    clampIndex(initialIndex, safeImages.length)
  );
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setCurrentIndex(clampIndex(initialIndex, safeImages.length));
    }
  }
  const listRef = useRef<ScrollView>(null);
  const programmaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const webScrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const needsInitialScrollRef = useRef(visible);
  const currentIndexRef = useRef(clampIndex(initialIndex, safeImages.length));
  const visibleRef = useRef(visible);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const clearTimers = useCallback(() => {
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    if (webScrollTimerRef.current) {
      clearTimeout(webScrollTimerRef.current);
      webScrollTimerRef.current = null;
    }
  }, []);

  const scrollToSlide = useCallback(
    (index: number, animated: boolean) => {
      listRef.current?.scrollTo({
        x: index * slideWidth,
        y: 0,
        animated,
      });
    },
    [slideWidth]
  );

  const commitIndex = useCallback(
    (nextIndex: number) => {
      if (!visibleRef.current || programmaticScrollRef.current) return;
      const clamped = clampIndex(nextIndex, safeImages.length);
      if (clamped !== currentIndexRef.current) {
        currentIndexRef.current = clamped;
        setCurrentIndex(clamped);
        onIndexChange?.(clamped);
      }
    },
    [onIndexChange, safeImages.length]
  );

  const goToIndex = useCallback(
    (targetIndex: number) => {
      const clamped = clampIndex(targetIndex, safeImages.length);
      clearTimers();
      programmaticScrollRef.current = true;
      currentIndexRef.current = clamped;
      setCurrentIndex(clamped);
      onIndexChange?.(clamped);
      scrollToSlide(clamped, Platform.OS !== 'web');
      programmaticTimerRef.current = setTimeout(() => {
        programmaticScrollRef.current = false;
      }, Platform.OS === 'web' ? 120 : 240);
    },
    [clearTimers, onIndexChange, safeImages.length, scrollToSlide]
  );

  const handleClose = useCallback(() => {
    visibleRef.current = false;
    programmaticScrollRef.current = true;
    clearTimers();
    onClose();
  }, [clearTimers, onClose]);

  useEffect(() => {
    visibleRef.current = visible;
    if (!visible) {
      needsInitialScrollRef.current = false;
      clearTimers();
      return;
    }

    const targetIndex = clampIndex(initialIndex, safeImages.length);
    currentIndexRef.current = targetIndex;
    needsInitialScrollRef.current = true;
    clearTimers();
    programmaticScrollRef.current = true;

    const frameId = requestAnimationFrame(() => {
      scrollToSlide(targetIndex, false);
      programmaticTimerRef.current = setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 200);
    });

    return () => {
      cancelAnimationFrame(frameId);
      clearTimers();
    };
  }, [visible, initialIndex, safeImages.length, slideWidth, scrollToSlide, clearTimers]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      } else if (event.key === 'ArrowLeft' && safeImages.length > 1) {
        event.preventDefault();
        goToIndex(currentIndexRef.current - 1);
      } else if (event.key === 'ArrowRight' && safeImages.length > 1) {
        event.preventDefault();
        goToIndex(currentIndexRef.current + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, handleClose, goToIndex, safeImages.length]);

  if (!visible) return null;

  const canGoPrev = currentIndex > 0;
  const canGoNext = currentIndex < safeImages.length - 1;
  const isWeb = Platform.OS === 'web';
  const activeUri = safeImages[clampIndex(currentIndex, safeImages.length)];

  return (
    <Modal
      visible
      transparent={isWeb}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <View
        style={[
          styles.backdrop,
          isWeb
            ? styles.webBackdrop
            : { width: slideWidth, height: slideHeight, maxHeight: slideHeight },
        ]}
        testID={modalTestID}
      >
        <TouchableOpacity
          style={[styles.closeButton, { top: topSafeOffset + 8 }]}
          onPress={handleClose}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          testID={closeTestID}
        >
          <Ionicons name="close" size={24} color={themeColors.white} />
        </TouchableOpacity>

        {isWeb ? (
          <View
            style={[
              styles.slide,
              styles.webStage,
              {
                paddingTop: topBarHeight,
                paddingBottom: bottomBarHeight + (safeImages.length > 1 ? 22 : 0),
                paddingHorizontal: horizontalGutter,
              },
            ]}
          >
            <PropertyImage
              uri={activeUri}
              style={{ width: imageWidth, height: imageHeight }}
              resizeMode="contain"
            />
          </View>
        ) : (
          <ScrollView
            ref={listRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            style={[styles.list, { width: slideWidth, height: slideHeight }]}
            contentContainerStyle={[
              styles.listContent,
              { height: slideHeight },
            ]}
            onLayout={() => {
              if (!needsInitialScrollRef.current || !visibleRef.current) return;
              needsInitialScrollRef.current = false;
              const targetIndex = clampIndex(currentIndexRef.current, safeImages.length);
              programmaticScrollRef.current = true;
              scrollToSlide(targetIndex, false);
              if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
              programmaticTimerRef.current = setTimeout(() => {
                programmaticScrollRef.current = false;
              }, 200);
            }}
            onMomentumScrollEnd={event => {
              if (programmaticScrollRef.current || !visibleRef.current) return;
              const nextIndex = clampIndex(
                Math.round(event.nativeEvent.contentOffset.x / slideWidth),
                safeImages.length
              );
              commitIndex(nextIndex);
            }}
            onScroll={undefined}
            scrollEventThrottle={16}
          >
            {safeImages.map((uri, index) => (
              <View
                key={`fullscreen-viewer-${index}-${uri}`}
                style={[
                  styles.slide,
                  {
                    width: slideWidth,
                    height: slideHeight,
                    paddingTop: topBarHeight,
                    paddingBottom: bottomBarHeight,
                    paddingHorizontal: horizontalGutter,
                  },
                ]}
              >
                <PropertyImage
                  uri={uri}
                  style={{ width: imageWidth, height: imageHeight }}
                  resizeMode="contain"
                />
              </View>
            ))}
          </ScrollView>
        )}

        {safeImages.length > 1 && (
          <>
            <TouchableOpacity
              style={[
                styles.navButton,
                styles.navPrev,
                !canGoPrev && styles.navButtonDisabled,
              ]}
              onPress={() => goToIndex(currentIndex - 1)}
              disabled={!canGoPrev}
              accessibilityRole="button"
              accessibilityLabel={prevLabel}
              accessibilityState={{ disabled: !canGoPrev }}
              testID={prevTestID}
            >
              <Ionicons name="chevron-back" size={26} color={themeColors.white} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.navButton,
                styles.navNext,
                !canGoNext && styles.navButtonDisabled,
              ]}
              onPress={() => goToIndex(currentIndex + 1)}
              disabled={!canGoNext}
              accessibilityRole="button"
              accessibilityLabel={nextLabel}
              accessibilityState={{ disabled: !canGoNext }}
              testID={nextTestID}
            >
              <Ionicons name="chevron-forward" size={26} color={themeColors.white} />
            </TouchableOpacity>

            {isWeb && safeImages.length <= 12 && (
              <View style={[styles.dotsWrap, { bottom: bottomSafeOffset + 48 }]}>
                {safeImages.map((_, index) => (
                  <TouchableOpacity
                    key={`viewer-dot-${index}`}
                    onPress={() => goToIndex(index)}
                    accessibilityRole="button"
                    accessibilityLabel={`${index + 1}/${safeImages.length}`}
                    style={[styles.dot, index === currentIndex && styles.dotActive]}
                  />
                ))}
              </View>
            )}
          </>
        )}

        <View
          style={[styles.counterWrap, { bottom: bottomSafeOffset + 12 }]}
          pointerEvents="none"
        >
          <Text style={styles.counterText} numberOfLines={1} testID={counterTestID}>
            {currentIndex + 1}/{safeImages.length}
          </Text>
        </View>
      </View>
    </Modal>
  );
};

const baseStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: COLORS.onSurface,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  webBackdrop: {
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.onSurface,
  },
  webStage: {
    width: '100%',
    height: '100%',
  },
  list: {
    flex: 1,
  },
  listContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  slide: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    right: 18,
    zIndex: 35,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: COLORS.scrimStrong,
    borderWidth: 1,
    borderColor: COLORS.overlayWhite35,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navButton: {
    position: 'absolute',
    top: '50%',
    marginTop: -24,
    zIndex: 35,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.scrimStrong,
    borderWidth: 1,
    borderColor: COLORS.overlayWhite35,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navPrev: {
    left: 16,
  },
  navNext: {
    right: 16,
  },
  navButtonDisabled: {
    opacity: 0.35,
  },
  dotsWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 35,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.scrim50,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.overlayWhite50,
  },
  dotActive: {
    width: 18,
    backgroundColor: COLORS.white,
  },
  counterWrap: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 35,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: COLORS.scrimStrong,
  },
  counterText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
});

export default FullscreenImageViewer;
