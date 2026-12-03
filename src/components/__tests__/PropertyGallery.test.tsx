import React from 'react';
import { Dimensions, ScrollView, StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Property } from '../../types';

const mockUseApp = jest.fn();
const mockUseRoute = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
}));

jest.mock('@expo/vector-icons', () => {
  const ReactActual = require('react');
  return {
    Ionicons: (props: Record<string, unknown>) => ReactActual.createElement('Ionicons', props),
  };
});

jest.mock('react-native-reanimated', () => {
  const ReactActual = require('react');
  const AnimatedView = (props: Record<string, unknown>) =>
    ReactActual.createElement('View', props, props.children);
  return {
    __esModule: true,
    default: {
      View: AnimatedView,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    withSpring: (value: number) => value,
    withSequence: (...values: number[]) => values[values.length - 1] ?? 1,
    FadeInDown: { duration: () => ({}) },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: () => true,
  }),
  useRoute: () => mockUseRoute(),
}));

jest.mock('../../lib/expoHapticsSafe', () => ({
  safeImpactLight: jest.fn(),
}));

jest.mock('../../context/AppContext', () => ({
  useApp: () => mockUseApp(),
}));

jest.mock('../../theme/useThemedStyles', () => ({
  useThemedStyles: (styles: unknown) => styles,
  useThemeColors: () => new Proxy({}, { get: () => '#222222' }),
}));

import PropertyCard from '../PropertyCard';
import { formatPriceTagValue } from '../ui';
import PropertyDetailScreen from '../../screens/PropertyDetailScreen';

const makeProperty = (images: string[]): Property => ({
  id: 'prop-gallery-1',
  title: 'Villa Prestige',
  type: 'house',
  status: 'available',
  price: 25000000,
  location: 'Kara',
  city: 'Kara',
  neighborhood: 'Plateau',
  description: 'Belle villa',
  amenities: [],
  images,
  createdAt: '2026-11-01T10:00:00.000Z',
  publishedAt: '2026-11-01T10:00:00.000Z',
  listingStatus: 'approved',
  ownerId: 'agent-1',
  clientId: 'client-1',
  featured: false,
  updatedAt: '2026-11-01T10:00:00.000Z',
});

const createAppContextValue = (properties: Property[]) => ({
  properties,
  clients: [],
  users: [],
  toggleFavorite: jest.fn(() => Promise.resolve()),
  isFavorite: jest.fn(() => false),
  trackPropertyView: jest.fn(),
  trackContact: jest.fn(),
  trackShare: jest.fn(),
  propertyStats: { 'prop-gallery-1': { views: 10, contacts: 1, shares: 0, likes: 3 } },
  t: (key: string) => key,
  tType: (type: string) => type,
  tStatus: (status: string) => status,
  language: 'fr',
  theme: 'light',
  currentUser: null,
  updatePropertyStatus: jest.fn(() => Promise.resolve()),
  completeProperty: jest.fn(() => Promise.resolve()),
});

const mountedTrees: ReactTestRenderer[] = [];

const renderTree = (element: React.ReactElement): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(element);
  });
  if (!tree) {
    throw new Error('Failed to render component tree');
  }
  mountedTrees.push(tree);
  return tree;
};

afterEach(() => {
  while (mountedTrees.length > 0) {
    const tree = mountedTrees.pop()!;
    act(() => {
      tree.unmount();
    });
  }
});

const findOptional = (root: ReactTestInstance, testID: string): ReactTestInstance | null => {
  const matches = root.findAll(node => node.props?.testID === testID);
  return matches.length > 0 ? matches[0] : null;
};

const getTextContent = (node: ReactTestInstance): string => {
  if (typeof node.children?.[0] === 'string' || typeof node.children?.[0] === 'number') {
    return node.children.map(child => String(child)).join('');
  }
  return node.findAllByType('Text' as never).map(t => t.children.join('')).join('');
};

const findImageSources = (root: ReactTestInstance): string[] =>
  root
    .findAll(node => typeof node.props?.source?.uri === 'string')
    .map(node => node.props.source.uri as string);

describe('PropertyCard gallery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(global, 'requestAnimationFrame').mockReturnValue(0);
    mockUseApp.mockReturnValue(createAppContextValue([]));
  });

  it('displays counter, dots, thumbnails and opens fullscreen viewer at selected photo', () => {
    const property = makeProperty([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
      'https://example.com/3.jpg',
    ]);
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={340} />
    );

    expect(findImageSources(tree.root)).toEqual(expect.arrayContaining(property.images));

    const counter = findOptional(tree.root, 'property-card-image-counter');
    expect(counter).not.toBeNull();
    expect(getTextContent(counter!)).toBe('1/3');

    const dots = findOptional(tree.root, 'property-card-image-dots');
    expect(dots).not.toBeNull();
    expect([0, 1, 2].every(index => findOptional(tree.root, `property-card-image-dot-${index}`))).toBe(true);
    expect(findOptional(tree.root, 'property-card-thumbs')).not.toBeNull();

    const thumb2 = findOptional(tree.root, 'property-card-thumb-1');
    expect(thumb2).not.toBeNull();
    act(() => {
      thumb2!.props.onPress();
    });

    const viewerCounter = findOptional(tree.root, 'property-card-viewer-counter');
    expect(viewerCounter).not.toBeNull();
    expect(getTextContent(viewerCounter!)).toBe('2/3');
    expect(findOptional(tree.root, 'property-card-thumb-1')?.props.accessibilityState).toEqual({ selected: true });
  });

  it('hides multi-photo counter, dots and thumbnails when there is only one photo', () => {
    const property = makeProperty(['https://example.com/only.jpg']);
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={340} />
    );

    expect(findOptional(tree.root, 'property-card-image-counter')).toBeNull();
    expect(findOptional(tree.root, 'property-card-image-dots')).toBeNull();
    expect(findOptional(tree.root, 'property-card-thumbs')).toBeNull();
  });

  it('handles empty images array gracefully without counter or thumbnails', () => {
    const property = makeProperty([]);
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={340} />
    );

    expect(findOptional(tree.root, 'property-card-image-counter')).toBeNull();
    expect(findOptional(tree.root, 'property-card-thumbs')).toBeNull();
  });

  it('does not duplicate verified badge on approved property card and navigates fullscreen viewer with prev/next', () => {
    const property = makeProperty([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
    ]);
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={162} />
    );

    const verifiedNodes = tree.root.findAllByType(Text).filter(
      node => getTextContent(node) === 'card_badge_verified'
    );
    expect(verifiedNodes).toHaveLength(1);

    act(() => {
      findOptional(tree.root, 'property-card-image-slide-0')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'property-card-viewer-counter')!)).toBe('1/2');
    act(() => {
      findOptional(tree.root, 'property-card-viewer-next')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'property-card-viewer-counter')!)).toBe('2/2');
    expect(getTextContent(findOptional(tree.root, 'property-card-image-counter')!)).toBe('2/2');

    // Close viewer and confirm active image remains 2/2
    const closeBtn = tree.root.findByProps({ accessibilityLabel: 'close' });
    act(() => {
      closeBtn.props.onPress();
    });
    expect(findOptional(tree.root, 'property-card-viewer-counter')).toBeNull();
    expect(getTextContent(findOptional(tree.root, 'property-card-image-counter')!)).toBe('2/2');
  });

  it('stacks price row, compacts badges, and isolates dots from counter on 360px grid cards', () => {
    const property: Property = {
      ...makeProperty([
        'https://example.com/1.jpg',
        'https://example.com/2.jpg',
        'https://example.com/3.jpg',
      ]),
      type: 'apartment',
      price: 350_000,
    };
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={162} />
    );

    const dots = findOptional(tree.root, 'property-card-image-dots');
    expect(dots).not.toBeNull();
    const dotsStyle = StyleSheet.flatten(dots!.props.style);
    expect(dotsStyle.right).toBe(54);

    const priceRow = findOptional(tree.root, 'property-card-price-row');
    expect(priceRow).not.toBeNull();
    const priceRowStyle = StyleSheet.flatten(priceRow!.props.style);
    expect(priceRowStyle.flexDirection).toBe('column');
  });

  it('prevents dot overflow into counter on 360px cards with many photos and uses horizontal ScrollView in viewer', () => {
    const property: Property = {
      ...makeProperty([
        'https://example.com/1.jpg',
        'https://example.com/2.jpg',
        'https://example.com/3.jpg',
        'https://example.com/4.jpg',
        'https://example.com/5.jpg',
        'https://example.com/6.jpg',
        'https://example.com/7.jpg',
        'https://example.com/8.jpg',
      ]),
      featured: true,
      listingStatus: 'approved',
    };
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={162} />
    );

    const dots = findOptional(tree.root, 'property-card-image-dots')!;
    const dotsStyle = StyleSheet.flatten(dots.props.style);
    expect(dotsStyle.overflow).toBe('hidden');
    expect(dotsStyle.gap).toBe(3);

    const dot1 = findOptional(tree.root, 'property-card-image-dot-1')!;
    expect(StyleSheet.flatten(dot1.props.style).width).toBe(5);

    const verifiedNodes = tree.root.findAllByType(Text).filter(
      node => getTextContent(node) === 'card_badge_verified'
    );
    expect(verifiedNodes).toHaveLength(1);

    // Open viewer and verify it uses a horizontal ScrollView (not nested FlatList) with explicit row layout
    act(() => {
      findOptional(tree.root, 'property-card-image-slide-0')!.props.onPress();
    });
    const viewerCounter = findOptional(tree.root, 'property-card-viewer-counter');
    expect(getTextContent(viewerCounter!)).toBe('1/8');

    const viewerScrolls = tree.root.findAllByType(ScrollView).filter(
      s => s.props.horizontal === true && s.props.pagingEnabled === true && s.props.decelerationRate === 'fast'
    );
    const viewerScroll = viewerScrolls.find(s => StyleSheet.flatten(s.props.contentContainerStyle)?.flexDirection === 'row');
    expect(viewerScroll).toBeDefined();
  });

  it('preserves active image after advancing in viewer and closing on web without reverting', () => {
    const property = makeProperty([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
      'https://example.com/3.jpg',
    ]);
    const tree = renderTree(
      <PropertyCard property={property} onPress={jest.fn()} cardWidth={340} />
    );

    act(() => {
      findOptional(tree.root, 'property-card-thumb-1')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'property-card-viewer-counter')!)).toBe('2/3');

    act(() => {
      findOptional(tree.root, 'property-card-viewer-next')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'property-card-viewer-counter')!)).toBe('3/3');
    expect(getTextContent(findOptional(tree.root, 'property-card-image-counter')!)).toBe('3/3');

    const closeBtn = tree.root.findByProps({ accessibilityLabel: 'close' });
    act(() => {
      closeBtn.props.onPress();
    });
    expect(findOptional(tree.root, 'property-card-viewer-counter')).toBeNull();
    expect(getTextContent(findOptional(tree.root, 'property-card-image-counter')!)).toBe('3/3');
    expect(findOptional(tree.root, 'property-card-thumb-2')?.props.accessibilityState).toEqual({ selected: true });
  });
});

describe('PropertyDetailScreen gallery', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(global, 'requestAnimationFrame').mockReturnValue(0);
    mockUseRoute.mockReturnValue({ params: { propertyId: 'prop-gallery-1' } });
  });

  it('displays counter, dots, thumbnails, selects a thumbnail and opens viewer on active photo', () => {
    const property = makeProperty([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
      'https://example.com/3.jpg',
    ]);
    mockUseApp.mockReturnValue(createAppContextValue([property]));

    const tree = renderTree(<PropertyDetailScreen />);

    expect(findImageSources(tree.root)).toEqual(expect.arrayContaining(property.images));

    const counter = findOptional(tree.root, 'detail-image-counter');
    expect(counter).not.toBeNull();
    expect(getTextContent(counter!)).toBe('1/3');
    const dots = findOptional(tree.root, 'detail-image-dots');
    expect(dots).not.toBeNull();
    expect([0, 1, 2].every(index => findOptional(tree.root, `detail-image-dot-${index}`))).toBe(true);
    expect(findOptional(tree.root, 'detail-thumbs-row')).not.toBeNull();

    const thumb3 = findOptional(tree.root, 'detail-thumb-2');
    expect(thumb3).not.toBeNull();
    act(() => {
      thumb3!.props.onPress();
    });

    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('3/3');
    expect(findOptional(tree.root, 'detail-thumb-2')?.props.accessibilityState).toEqual({ selected: true });

    const slide3 = findOptional(tree.root, 'detail-image-slide-2');
    expect(slide3).not.toBeNull();
    act(() => {
      slide3!.props.onPress();
    });

    expect(findOptional(tree.root, 'detail-viewer-modal')).not.toBeNull();
    expect(getTextContent(findOptional(tree.root, 'detail-viewer-counter')!)).toBe('3/3');

    const prevButton = findOptional(tree.root, 'detail-viewer-prev');
    expect(prevButton).not.toBeNull();
    act(() => {
      prevButton!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'detail-viewer-counter')!)).toBe('2/3');
    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('2/3');

    const closeButton = findOptional(tree.root, 'detail-viewer-close');
    expect(closeButton).not.toBeNull();
    act(() => {
      closeButton!.props.onPress();
    });
    expect(findOptional(tree.root, 'detail-viewer-modal')).toBeNull();
    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('2/3');
  });

  it('uses explicit numeric dimensions in fullscreen viewer and places favorite button outside absolute overlap', () => {
    const property = {
      ...makeProperty([
        'https://example.com/1.jpg',
        'https://example.com/2.jpg',
      ]),
      currency: 'XOF',
    };
    mockUseApp.mockReturnValue(createAppContextValue([property]));

    const tree = renderTree(<PropertyDetailScreen />);
    const favBtn = tree.root.findByProps({ accessibilityLabel: 'a11y_add_favorite' });
    expect(favBtn.props.style[0]?.position).not.toBe('absolute');
    const expectedPrice = formatPriceTagValue(25_000_000, 'XOF');
    expect(tree.root.findAll(node => node.children?.includes?.(expectedPrice) || false).length).toBeGreaterThan(0);

    act(() => {
      findOptional(tree.root, 'detail-image-slide-0')!.props.onPress();
    });

    const viewerImages = findOptional(tree.root, 'detail-viewer-modal')!.findAll(
      node => typeof node.props?.source?.uri === 'string'
    );
    expect(viewerImages.length).toBeGreaterThan(0);
    viewerImages.forEach(img => {
      expect(typeof img.props.style?.width).toBe('number');
      expect(typeof img.props.style?.height).toBe('number');
      expect(img.props.style.height).toBeGreaterThan(0);
    });
  });

  it('hides dots and thumbnails with a single photo and keeps 1/1 counter', () => {
    const property = makeProperty(['https://example.com/single.jpg']);
    mockUseApp.mockReturnValue(createAppContextValue([property]));

    const tree = renderTree(<PropertyDetailScreen />);

    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('1/1');
    expect(findOptional(tree.root, 'detail-image-dots')).toBeNull();
    expect(findOptional(tree.root, 'detail-thumbs-row')).toBeNull();
  });

  it('handles empty images array gracefully in detail view', () => {
    const property = makeProperty([]);
    mockUseApp.mockReturnValue(createAppContextValue([property]));

    const tree = renderTree(<PropertyDetailScreen />);

    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('1/1');
    expect(findOptional(tree.root, 'detail-image-dots')).toBeNull();
    expect(findOptional(tree.root, 'detail-thumbs-row')).toBeNull();
  });

  it('bounds fullscreen modal height to viewport and prevents desktop gallery cropping', () => {
    const previousWindow = Dimensions.get('window');
    act(() => {
      Dimensions.set({ window: { width: 1366, height: 768, scale: 1, fontScale: 1 } });
    });
    try {
      const property = makeProperty([
        'https://example.com/1.jpg',
        'https://example.com/2.jpg',
      ]);
      mockUseApp.mockReturnValue(createAppContextValue([property]));

      const tree = renderTree(<PropertyDetailScreen />);
      const slide0 = findOptional(tree.root, 'detail-image-slide-0')!;
      const detailImg = slide0.findByType('Image' as never);
      expect(detailImg.props.resizeMode).toBe('contain');

      // Counter sits inside desktop gallery without negative overlap
      const counterStyle = StyleSheet.flatten(findOptional(tree.root, 'detail-image-counter')!.props.style);
      expect(counterStyle.bottom).toBe(14);

      // Inline Smart Guide is deferred to desktop gutter at >= 1360px
      expect(findOptional(tree.root, 'detail-smart-guide-inline')).toBeNull();

      act(() => {
        slide0.props.onPress();
      });

      const modalBackdrop = findOptional(tree.root, 'detail-viewer-modal')!;
      const modalStyle = StyleSheet.flatten(modalBackdrop.props.style);
      expect(modalStyle.height).toBe(768);
      expect(modalStyle.maxHeight).toBe(768);
      expect(modalStyle.overflow).toBe('hidden');
    } finally {
      act(() => {
        Dimensions.set({ window: previousWindow });
      });
    }
  });

  it('uses single-row compact contact actions and inline Smart Guide on 360px mobile', () => {
    const previousWindow = Dimensions.get('window');
    act(() => {
      Dimensions.set({ window: { width: 360, height: 800, scale: 2, fontScale: 1 } });
    });
    try {
      const property = makeProperty([
        'https://example.com/1.jpg',
        'https://example.com/2.jpg',
      ]);
      mockUseApp.mockReturnValue(createAppContextValue([property]));

      const tree = renderTree(<PropertyDetailScreen />);
      const slide0 = findOptional(tree.root, 'detail-image-slide-0')!;
      const detailImg = slide0.findByType('Image' as never);
      expect(detailImg.props.resizeMode).toBe('cover');

      const counterStyle = StyleSheet.flatten(findOptional(tree.root, 'detail-image-counter')!.props.style);
      expect(counterStyle.bottom).toBe(34);

      // Inline Smart Guide appears inside scroll flow on mobile
      expect(findOptional(tree.root, 'detail-smart-guide-inline')).not.toBeNull();

      // Contact card uses compact single-row action label ("call" instead of "call_agency")
      const contactCallText = tree.root.findAllByType(Text).filter(
        node => getTextContent(node) === 'call'
      );
      expect(contactCallText.length).toBeGreaterThanOrEqual(2);
    } finally {
      act(() => {
        Dimensions.set({ window: previousWindow });
      });
    }
  });

  it('ignores spurious background scroll events right after closing fullscreen viewer so active slide stays synchronized', () => {
    const property = makeProperty([
      'https://example.com/1.jpg',
      'https://example.com/2.jpg',
      'https://example.com/3.jpg',
    ]);
    mockUseApp.mockReturnValue(createAppContextValue([property]));

    const tree = renderTree(<PropertyDetailScreen />);

    act(() => {
      findOptional(tree.root, 'detail-thumb-1')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('2/3');

    act(() => {
      findOptional(tree.root, 'detail-image-slide-1')!.props.onPress();
    });
    act(() => {
      findOptional(tree.root, 'detail-viewer-next')!.props.onPress();
    });
    expect(getTextContent(findOptional(tree.root, 'detail-viewer-counter')!)).toBe('3/3');

    act(() => {
      findOptional(tree.root, 'detail-viewer-close')!.props.onPress();
    });

    // Simulate browser ModalFocusTrap scroll-into-view on old slide immediately after closing
    const galleryScroll = tree.root.findAllByType(ScrollView).find(
      s => s.props.horizontal === true && s.props.pagingEnabled === true && s.props.snapToAlignment === 'start'
    );
    expect(galleryScroll).toBeDefined();
    act(() => {
      galleryScroll!.props.onScroll?.({
        nativeEvent: { contentOffset: { x: 0 } },
      });
    });

    expect(getTextContent(findOptional(tree.root, 'detail-image-counter')!)).toBe('3/3');
    expect(findOptional(tree.root, 'detail-thumb-2')?.props.accessibilityState).toEqual({ selected: true });
  });
});
