import React from 'react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import {
  getTextContent,
  makeListingProperty,
  makeListingsContext,
  renderListingsTree,
  setListingsContext,
} from './listingsScreenTestUtils';
import ListingsScreen from '../ListingsScreen';

describe('ListingsScreen — états vides', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('distingue une liste personnelle vide et l’absence de favoris après un chargement réussi', () => {
    setListingsContext(makeListingsContext({ hydrated: true, syncLoading: false }));

    const tree = renderListingsTree(<ListingsScreen />);
    const text = getTextContent(tree.root);

    expect(tree.root.findByProps({ testID: 'my-listings-empty' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'favorites-empty' })).toBeTruthy();
    expect(text).toContain('no_listing');
    expect(text).toContain('profile_favorites_empty_title');
    expect(text).toContain('profile_favorites_empty_description');
  });

  it('montre l’état personnel vide sans masquer les annonces et favoris présents', () => {
    const property = makeListingProperty({ ownerId: 'another-owner' });
    setListingsContext(makeListingsContext({
      properties: [property],
      favorites: [property.id],
      getMyProperties: () => [],
      hydrated: true,
      syncLoading: false,
    }));

    const tree = renderListingsTree(<ListingsScreen />);

    expect(tree.root.findByProps({ testID: 'my-listings-empty' })).toBeTruthy();
    expect(tree.root.findAll(node => node.props.testID === 'favorites-empty')).toHaveLength(0);
    expect(getTextContent(tree.root)).toContain('Villa de test');
  });

  it('montre l’état sans favoris quand des annonces sont disponibles mais non enregistrées', () => {
    const property = makeListingProperty();
    setListingsContext(makeListingsContext({
      properties: [property],
      getMyProperties: () => [property],
      favorites: [],
      hydrated: true,
      syncLoading: false,
    }));

    const tree = renderListingsTree(<ListingsScreen />);

    expect(tree.root.findByProps({ testID: 'favorites-empty' })).toBeTruthy();
    expect(getTextContent(tree.root)).toContain('profile_favorites_empty_title');
  });
});
