import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { StyleSheet } from 'react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Property } from '../../types';

let favoriteState = false;
const mockUseApp = jest.fn();
const mockToggleFavorite = jest.fn(async (_id: string): Promise<void> => undefined);
const mockIsFavorite = jest.fn((_id: string) => favoriteState);
const mockSafeImpactLight = jest.fn();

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
  safeImpactLight: () => mockSafeImpactLight(),
}));

jest.mock('../../theme/useThemedStyles', () => ({
  useThemedStyles: (styles: unknown) => styles,
  useThemeColors: () => new Proxy({}, { get: () => '#243538' }),
}));

import PropertyCard from '../PropertyCard';

const property: Property = {
  id: 'property-favorite-1',
  title: 'Villa Prestige',
  description: 'Villa à louer',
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
};

const renderCard = (): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(<PropertyCard property={property} onPress={jest.fn()} cardWidth={320} />);
  });
  if (!tree) throw new Error('PropertyCard ne s’est pas rendu');
  return tree;
};

const updateCard = (tree: ReactTestRenderer): void => {
  act(() => {
    tree.update(<PropertyCard property={property} onPress={jest.fn()} cardWidth={320} />);
  });
};

describe('favori dans PropertyCard', () => {
  beforeEach(() => {
    favoriteState = false;
    jest.clearAllMocks();
    mockToggleFavorite.mockImplementation(async (_id: string) => {
      favoriteState = !favoriteState;
    });
    mockUseApp.mockReturnValue({
      toggleFavorite: mockToggleFavorite,
      isFavorite: mockIsFavorite,
      propertyStats: {},
      t: (key: string) => key,
      tType: (type: string) => type,
      language: 'fr',
    });
  });

  it('affiche un bouton accessible avec une zone tactile agrandie', () => {
    const tree = renderCard();
    const button = tree.root.findByProps({ testID: 'favorite-button' });
    const style = StyleSheet.flatten(button.props.style);

    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('a11y_add_favorite');
    expect(button.props.accessibilityState).toEqual({ selected: false });
    expect(style.width).toBe(48);
    expect(style.height).toBe(48);
  });

  it('appelle toggleFavorite avec l’identifiant de l’annonce et reflète ajout et retrait', () => {
    const tree = renderCard();
    const stopPropagation = jest.fn();
    let button = tree.root.findByProps({ testID: 'favorite-button' });

    act(() => {
      button.props.onPress({ stopPropagation });
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(mockToggleFavorite).toHaveBeenNthCalledWith(1, property.id);
    expect(mockSafeImpactLight).toHaveBeenCalledTimes(1);

    updateCard(tree);
    button = tree.root.findByProps({ testID: 'favorite-button' });
    expect(button.props.accessibilityLabel).toBe('a11y_remove_favorite');
    expect(button.props.accessibilityState).toEqual({ selected: true });
    expect(tree.root.findAll(node => node.props.name === 'heart').length).toBeGreaterThan(0);

    act(() => {
      button.props.onPress({ stopPropagation });
    });
    expect(mockToggleFavorite).toHaveBeenNthCalledWith(2, property.id);

    updateCard(tree);
    button = tree.root.findByProps({ testID: 'favorite-button' });
    expect(button.props.accessibilityLabel).toBe('a11y_add_favorite');
    expect(button.props.accessibilityState).toEqual({ selected: false });
    expect(tree.root.findAll(node => node.props.name === 'heart-outline').length).toBeGreaterThan(0);
  });
});
