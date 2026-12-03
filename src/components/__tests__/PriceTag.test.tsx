import React from 'react';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';
import { formatPrice } from '../../utils/format';

jest.mock('../../theme/useThemedStyles', () => ({
  useThemeColors: () => new Proxy({}, { get: () => '#062C65' }),
}));

import PriceTag from '../ui/PriceTag';

const renderPriceTag = (props: React.ComponentProps<typeof PriceTag>): ReactTestRenderer => {
  let tree: ReactTestRenderer | undefined;
  act(() => {
    tree = create(<PriceTag testID="price-tag" {...props} />);
  });
  if (!tree) throw new Error('Le composant PriceTag ne s’est pas rendu');
  return tree;
};

const getNodeText = (node: ReactTestInstance): string => node.children
  .map(child => typeof child === 'string' || typeof child === 'number'
    ? String(child)
    : getNodeText(child))
  .join('');

const getPriceText = (tree: ReactTestRenderer): string =>
  getNodeText(tree.root.findByProps({ testID: 'price-tag' }));

const withoutDefaultCurrency = (price: number): string =>
  formatPrice(price).replace(/ FCFA$/, '');

describe('PriceTag', () => {
  it('formate un prix numérique avec le formateur existant sans inventer de devise', () => {
    const tree = renderPriceTag({ price: 25_000_000 });

    expect(getPriceText(tree)).toBe(withoutDefaultCurrency(25_000_000));
  });

  it('accepte un prix sous forme de chaîne numérique', () => {
    const tree = renderPriceTag({ price: '25000000' });

    expect(getPriceText(tree)).toBe(withoutDefaultCurrency(25_000_000));
  });

  it('affiche la devise explicitement fournie', () => {
    const tree = renderPriceTag({ price: 25_000_000, currency: 'EUR' });

    expect(getPriceText(tree)).toBe(`${withoutDefaultCurrency(25_000_000)} EUR`);
  });

  it('n’ajoute pas de devise quand elle est absente', () => {
    const tree = renderPriceTag({ price: 125_000 });

    expect(getPriceText(tree)).toBe(withoutDefaultCurrency(125_000));
    expect(getPriceText(tree)).not.toContain('FCFA');
  });

  it('affiche correctement un prix nul', () => {
    const tree = renderPriceTag({ price: 0, currency: 'XOF' });

    expect(getPriceText(tree)).toBe('0 XOF');
  });

  it.each([undefined, null, '', '   ', 'prix inconnu', Number.NaN, Number.POSITIVE_INFINITY])(
    'affiche un substitut accessible pour un prix absent ou invalide (%s)',
    price => {
      const tree = renderPriceTag({ price });

      expect(getPriceText(tree)).toBe('—');
      expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Prix indisponible').length)
        .toBeGreaterThan(0);
    }
  );

  it('conserve le regroupement et l’arrondi de formatPrice', () => {
    const tree = renderPriceTag({ price: '12345.6', currency: 'FCFA' });

    expect(getPriceText(tree)).toBe(formatPrice(12345.6));
  });
});
