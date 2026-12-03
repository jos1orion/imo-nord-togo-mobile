import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { jest } from '@jest/globals';
import type { Property } from '../../types';

const mockUseApp = jest.fn();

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
    default: { View: AnimatedView },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: () => ({}),
    withTiming: (value: number) => value,
    withSpring: (value: number) => value,
    withSequence: (...values: number[]) => values[values.length - 1] ?? 1,
    withRepeat: (value: number) => value,
    interpolate: (value: number) => value,
  };
});

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), push: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../../context/AppContext', () => ({
  useApp: () => mockUseApp(),
}));

jest.mock('../../lib/expoHapticsSafe', () => ({ safeImpactLight: jest.fn() }));

jest.mock('../../theme/useThemedStyles', () => ({
  useThemedStyles: (styles: unknown) => styles,
  useThemeColors: () => new Proxy({}, { get: () => '#243538' }),
}));

export type ListingsContextMock = {
  properties: Property[];
  favorites: string[];
  getMyProperties: () => Property[];
  neighborhoodAlerts: string[];
  toggleNeighborhoodAlert: (name: string) => void;
  updatePropertyStatus: (id: string, status: string) => Promise<void>;
  completeProperty: (id: string, type: string) => Promise<void>;
  currentUser: null | { id: string; role: string };
  hydrated: boolean;
  syncLoading: boolean;
  syncError: 'configuration' | 'request' | null;
  retrySync: () => void;
  requestAgentAccess: () => Promise<void>;
  propertyStats: Record<string, { likes: number }>;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (id: string) => Promise<void>;
  t: (key: string) => string;
  tType: (type: string) => string;
  language: string;
};

export const makeListingProperty = (overrides: Partial<Property> = {}): Property => ({
  id: 'property-listings-screen-1',
  title: 'Villa de test',
  description: 'Annonce utilisée dans les tests ListingsScreen',
  type: 'house',
  price: 1_000_000,
  location: 'Lomé',
  city: 'Lomé',
  neighborhood: 'Tokoin',
  images: ['https://example.com/villa.jpg'],
  status: 'available',
  listingStatus: 'approved',
  amenities: [],
  featured: false,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  clientId: 'client-1',
  ownerId: 'owner-1',
  publishedAt: '2020-01-01T00:00:00.000Z',
  ...overrides,
});

export const makeListingsContext = (
  overrides: Partial<ListingsContextMock> = {}
): ListingsContextMock => ({
  properties: [],
  favorites: [],
  getMyProperties: () => [],
  neighborhoodAlerts: [],
  toggleNeighborhoodAlert: jest.fn(),
  updatePropertyStatus: jest.fn(async () => undefined),
  completeProperty: jest.fn(async () => undefined),
  currentUser: null,
  hydrated: true,
  syncLoading: false,
  syncError: null,
  retrySync: jest.fn(),
  requestAgentAccess: jest.fn(async () => undefined),
  propertyStats: {},
  isFavorite: jest.fn(() => false),
  toggleFavorite: jest.fn(async () => undefined),
  t: (key: string) => key,
  tType: (type: string) => type,
  language: 'fr',
  ...overrides,
});

export const setListingsContext = (context: ListingsContextMock): void => {
  mockUseApp.mockReturnValue(context);
};

export const renderListingsTree = (element: React.ReactElement): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(element);
  });
  if (!tree) throw new Error('ListingsScreen ne s’est pas rendu');
  return tree;
};

export const getTextContent = (node: ReactTestInstance): string => node.children
  .map(child => typeof child === 'string' || typeof child === 'number'
    ? String(child)
    : getTextContent(child))
  .join('');
