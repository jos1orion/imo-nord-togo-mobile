import React from 'react';
import { act, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  getTextContent,
  makeListingProperty,
  makeListingsContext,
  renderListingsTree,
  setListingsContext,
} from './listingsScreenTestUtils';
import ListingsScreen from '../ListingsScreen';

const findOptional = (tree: ReactTestRenderer, testID: string) =>
  tree.root.findAll(node => node.props.testID === testID)[0] ?? null;

describe('ListingsScreen — chargement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('montre les Skeletons initiaux sans état vide tant que le catalogue charge', () => {
    setListingsContext(makeListingsContext({ hydrated: false, syncLoading: true }));

    const tree = renderListingsTree(<ListingsScreen />);

    expect(findOptional(tree, 'my-listings-skeleton')).not.toBeNull();
    expect(findOptional(tree, 'favorites-skeleton')).not.toBeNull();
    expect(findOptional(tree, 'neighborhood-alerts-skeleton')).not.toBeNull();
    expect(findOptional(tree, 'my-listings-empty')).toBeNull();
    expect(findOptional(tree, 'favorites-empty')).toBeNull();
    expect(getTextContent(tree.root)).not.toContain('no_listing');
    expect(getTextContent(tree.root)).not.toContain('no_favorite');
  });

  it('retire les Skeletons quand le chargement est terminé et que le catalogue est réellement vide', () => {
    let context = makeListingsContext({ hydrated: false, syncLoading: true });
    setListingsContext(context);
    const tree = renderListingsTree(<ListingsScreen />);
    expect(findOptional(tree, 'my-listings-skeleton')).not.toBeNull();

    context = makeListingsContext({ hydrated: true, syncLoading: false });
    setListingsContext(context);
    act(() => tree.update(<ListingsScreen />));

    expect(findOptional(tree, 'my-listings-skeleton')).toBeNull();
    expect(findOptional(tree, 'favorites-skeleton')).toBeNull();
    expect(findOptional(tree, 'my-listings-empty')).not.toBeNull();
    expect(findOptional(tree, 'favorites-empty')).not.toBeNull();
  });

  it('conserve les annonces déjà disponibles pendant une actualisation', () => {
    const property = makeListingProperty();
    setListingsContext(makeListingsContext({
      properties: [property],
      favorites: [property.id],
      getMyProperties: () => [property],
      hydrated: true,
      syncLoading: true,
    }));

    const tree = renderListingsTree(<ListingsScreen />);

    expect(findOptional(tree, 'listings-refresh-indicator')).not.toBeNull();
    expect(findOptional(tree, 'my-listings-skeleton')).toBeNull();
    expect(findOptional(tree, 'favorites-skeleton')).toBeNull();
    expect(getTextContent(tree.root)).toContain('Villa de test');
  });
});
