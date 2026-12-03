import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet, Text } from 'react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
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
  };
});

jest.mock('../../context/AppContext', () => ({
  useApp: () => mockUseApp(),
}));

jest.mock('../../lib/expoHapticsSafe', () => ({
  safeImpactLight: jest.fn(),
}));

jest.mock('../../theme/useThemedStyles', () => ({
  useThemedStyles: (styles: unknown) => styles,
  useThemeColors: () => ({
    primary: '#062C65',
    primaryDark: '#041E49',
    surface: '#FFFFFF',
    surfaceAlt: '#EDF3F3',
    surfaceMuted: '#F3F7F7',
    onSurface: '#243538',
    onSurfaceMuted: '#64777A',
    border: '#DFE8E8',
    borderStrong: '#CAD8D9',
    success: '#15803D',
    successContainer: '#DCFCE7',
    warning: '#B45309',
    warningContainer: '#FEF3C7',
    danger: '#B91C1C',
    dangerContainer: '#FEE2E2',
    premiumGold: '#D4A853',
    premiumDarkBlue: '#0E2430',
    overlaySlate70: '#163A4AB3',
    gold: '#A97925',
    white: '#FFFFFF',
    black: '#000000',
  }),
}));

import Badge, { type BadgeVariant } from '../ui/Badge';
import PropertyCard from '../PropertyCard';

const renderTree = (element: React.ReactElement): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(element);
  });
  if (!tree) throw new Error('Le composant ne s’est pas rendu');
  return tree;
};

const getTextContent = (node: ReactTestInstance): string => node.children
  .map(child => typeof child === 'string' || typeof child === 'number'
    ? String(child)
    : getTextContent(child))
  .join('');

const makeProperty = (overrides: Partial<Property> = {}): Property => ({
  id: 'property-badge-1',
  title: 'Villa Prestige',
  description: 'Villa test',
  type: 'house',
  price: 1_000_000,
  location: 'Lomé',
  city: 'Lomé',
  images: ['https://example.com/villa.jpg'],
  status: 'available',
  listingStatus: 'pending',
  amenities: [],
  featured: false,
  createdAt: '2020-01-01T00:00:00.000Z',
  updatedAt: '2020-01-01T00:00:00.000Z',
  clientId: 'client-1',
  publishedAt: '2020-01-01T00:00:00.000Z',
  ...overrides,
});

const makeAppContext = () => ({
  properties: [],
  clients: [],
  users: [],
  toggleFavorite: jest.fn(async (_id: string) => undefined),
  isFavorite: jest.fn((_id: string) => false),
  propertyStats: {},
  t: (key: string) => key,
  tType: (type: string) => type,
  language: 'fr',
  theme: 'light',
  currentUser: null,
});

describe('Badge', () => {
  const variants: Array<[BadgeVariant, string, string]> = [
    ['primary', '#062C65', '#FFFFFF'],
    ['secondary', '#FFFFFF', '#243538'],
    ['success', '#DCFCE7', '#15803D'],
    ['warning', '#FEF3C7', '#B45309'],
    ['danger', '#FEE2E2', '#B91C1C'],
    ['neutral', '#F3F7F7', '#243538'],
    ['premium', '#D4A853', '#0E2430'],
    ['featured', '#163A4AB3', '#A97925'],
  ];

  it.each(variants)('rend la variante %s avec ses couleurs et un libellé accessible', (variant, background, foreground) => {
    const tree = renderTree(
      <Badge label="Badge de test" variant={variant} size="md" testID="badge" />
    );
    const badge = tree.root.findAll(node => node.props.testID === 'badge' && node.props.accessible === true)[0];
    expect(badge).toBeDefined();
    const badgeStyle = StyleSheet.flatten(badge.props.style);
    const textStyle = StyleSheet.flatten(tree.root.findByType(Text).props.style);

    expect(getTextContent(badge)).toBe('Badge de test');
    expect(badge.props.accessible).toBe(true);
    expect(badge.props.accessibilityRole).toBe('text');
    expect(badge.props.accessibilityLabel).toBe('Badge de test');
    expect(badgeStyle.backgroundColor).toBe(background);
    expect(textStyle.color).toBe(foreground);
  });
});

describe('PropertyCard badge eligibility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseApp.mockReturnValue(makeAppContext());
  });

  const renderCard = (property: Property) => renderTree(
    <PropertyCard property={property} onPress={jest.fn()} cardWidth={320} />
  );

  it('affiche le badge vérifié uniquement quand le statut réel est approuvé', () => {
    const approvedTree = renderCard(makeProperty({ listingStatus: 'approved' }));
    expect(approvedTree.root.findByProps({ testID: 'badge-verified' })).toBeTruthy();

    const pendingTree = renderCard(makeProperty());
    expect(pendingTree.root.findAll(node => node.props.testID === 'badge-verified')).toHaveLength(0);
  });

  it('affiche le badge mis en avant uniquement pour une annonce effectivement mise en avant', () => {
    const featuredTree = renderCard(makeProperty({ featured: true }));
    expect(featuredTree.root.findByProps({ testID: 'badge-featured' })).toBeTruthy();

    const regularTree = renderCard(makeProperty());
    expect(regularTree.root.findAll(node => node.props.testID === 'badge-featured')).toHaveLength(0);
  });

  it('conserve le badge nouveau pour une annonce récente non approuvée', () => {
    const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const tree = renderCard(makeProperty({ publishedAt: recentDate }));

    expect(tree.root.findByProps({ testID: 'badge-new' })).toBeTruthy();
    expect(tree.root.findAll(node => node.props.testID === 'badge-verified')).toHaveLength(0);
  });

  it('garde la priorité existante du badge vérifié lorsque les deux conditions sont vraies', () => {
    const tree = renderCard(makeProperty({ listingStatus: 'approved', featured: true }));

    expect(tree.root.findByProps({ testID: 'badge-verified' })).toBeTruthy();
    expect(tree.root.findAll(node => node.props.testID === 'badge-featured')).toHaveLength(0);
  });
});
