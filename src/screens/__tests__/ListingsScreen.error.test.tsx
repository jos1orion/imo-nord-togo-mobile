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

describe('ListingsScreen — erreurs de synchronisation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('affiche une erreur distincte du vide et relance via retrySync', () => {
    const retrySync = jest.fn();
    let context = makeListingsContext({
      hydrated: true,
      syncLoading: false,
      syncError: 'request',
      retrySync,
    });
    setListingsContext(context);

    const tree = renderListingsTree(<ListingsScreen />);
    const errorState = tree.root.findByProps({ testID: 'listings-sync-error' });
    expect(getTextContent(errorState)).toContain('home_catalogue_error');
    expect(getTextContent(errorState)).toContain('sync_error');
    expect(getTextContent(errorState)).toContain('sync_retry');
    expect(tree.root.findAll(node => node.props.testID === 'my-listings-empty')).toHaveLength(0);
    expect(tree.root.findAll(node => node.props.testID === 'favorites-empty')).toHaveLength(0);

    const retryButton = errorState.findAll(
      node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function'
    )[0];
    expect(retryButton).toBeDefined();
    act(() => retryButton!.props.onPress());
    expect(retrySync).toHaveBeenCalledTimes(1);

    context = makeListingsContext({ hydrated: true, syncLoading: true, retrySync });
    setListingsContext(context);
    act(() => tree.update(<ListingsScreen />));
    expect(tree.root.findAll(node => node.props.testID === 'listings-sync-error')).toHaveLength(0);
    expect(tree.root.findByProps({ testID: 'my-listings-skeleton' })).toBeTruthy();
  });

  it('conserve les annonces en mémoire lorsqu’une actualisation échoue', () => {
    const property = makeListingProperty();
    setListingsContext(makeListingsContext({
      properties: [property],
      favorites: [property.id],
      getMyProperties: () => [property],
      hydrated: true,
      syncLoading: false,
      syncError: 'request',
    }));

    const tree = renderListingsTree(<ListingsScreen />);

    expect(tree.root.findByProps({ testID: 'listings-sync-error' })).toBeTruthy();
    expect(getTextContent(tree.root)).toContain('Villa de test');
    expect(tree.root.findAll(node => node.props.testID === 'my-listings-empty')).toHaveLength(0);
    expect(tree.root.findAll(node => node.props.testID === 'favorites-empty')).toHaveLength(0);
  });
});
