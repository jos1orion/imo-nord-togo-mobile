import { describe, expect, it } from '@jest/globals';
import {
  buildListingPreview,
  correctListingText,
  generateListingTitles,
  improveListingDescription,
  suggestListingKeywords,
  validateListingInput,
} from '../smartListingAssistant';

describe('smartListingAssistant', () => {
  it('generates titles only from facts supplied by the agent', () => {
    expect(generateListingTitles({ type: 'house', city: 'Kara', bedrooms: 3 })).toEqual([
      'Maison — 3 ch. — Kara',
    ]);
    expect(generateListingTitles({})).toEqual([]);
  });

  it('corrects spacing and punctuation without creating new claims', () => {
    expect(correctListingText('  Maison   à Kara , proche du marché.  ')).toBe('Maison à Kara, proche du marché.');
    expect(improveListingDescription({ description: 'Maison   avec cour .' })).toBe('Maison avec cour.');
    expect(improveListingDescription({})).toBe('');
  });

  it('extracts keywords only from provided content and property features', () => {
    expect(suggestListingKeywords({ city: 'Kara', description: 'Maison avec jardin', amenities: ['Eau courante'] }))
      .toEqual(expect.arrayContaining(['kara', 'maison', 'jardin', 'eau', 'courante']));
    expect(suggestListingKeywords({})).toEqual([]);
  });

  it('reports missing fields and contradictions without filling them in', () => {
    expect(validateListingInput({ type: 'land', city: 'Lomé', price: 0, bedrooms: 2, images: [] })).toMatchObject({
      hasIssues: true,
      missingFields: expect.arrayContaining(['Prix', 'Description', 'Photos']),
      contradictions: ['Vérifiez les chambres/salles de bain indiquées pour un terrain.'],
    });
  });

  it('builds a preview from current user content without changing it', () => {
    expect(buildListingPreview({ title: 'Titre', description: 'Texte', city: 'Kara', amenities: ['Cour'], images: ['one'] }))
      .toEqual({ title: 'Titre', description: 'Texte', price: undefined, city: 'Kara', images: ['one'], features: ['Cour'] });
  });
});
