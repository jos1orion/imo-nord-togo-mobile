import { describe, expect, it } from '@jest/globals';
import { analyzeSmartTrust, type SmartTrustProperty } from '../smartTrust';

const property = (overrides: Partial<SmartTrustProperty> = {}): SmartTrustProperty => ({
  id: 'p1', ownerId: 'agent-1', title: 'Maison familiale', description: 'Belle maison avec jardin proche du centre ville.',
  type: 'house', price: 50000000, location: 'Kara', city: 'Kara', neighborhood: 'Centre', area: 120,
  bedrooms: 3, bathrooms: 2, images: ['https://images.example/one.jpg'], amenities: ['parking'],
  status: 'available', listingStatus: 'approved', createdAt: '2026-10-01', updatedAt: '2026-10-01', ...overrides,
});

describe('Smart Trust', () => {
  it('flags exact duplicate titles and descriptions with linked property ids', () => {
    const results = analyzeSmartTrust([property(), property({ id: 'p2' })]);
    expect(results[0].signals.map(signal => signal.kind)).toEqual(expect.arrayContaining(['duplicate_title', 'copied_description', 'possible_duplicate']));
    expect(results[0].signals.find(signal => signal.kind === 'duplicate_title')).toMatchObject({ confidence: 'high', relatedPropertyIds: ['p2'] });
  });

  it('detects similar descriptions while avoiding unmatched properties in another city', () => {
    const results = analyzeSmartTrust([
      property({ description: 'Belle maison avec jardin proche du centre ville et des commerces.' }),
      property({ id: 'p2', description: 'Belle maison avec jardin proche du centre ville et commerces disponibles.' }),
      property({ id: 'p3', city: 'Lomé', location: 'Lomé', description: 'Belle maison avec jardin proche du centre ville et commerces disponibles.' }),
    ]);
    expect(results[0].signals.some(signal => signal.kind === 'similar_description')).toBe(true);
    expect(results[2].signals.filter(signal => signal.kind === 'similar_description')
      .some(signal => signal.relatedPropertyIds?.includes('p1'))).toBe(false);
  });

  it('reports structured/text contradictions and invalid values', () => {
    const result = analyzeSmartTrust([property({ description: 'Maison de 5 chambres, surface 200 m2.', bedrooms: 3, area: 120 })])[0];
    expect(result.signals.filter(signal => signal.kind === 'text_field_mismatch')).toHaveLength(2);
  });

  it('detects surface contradictions using both m2 and m² notation', () => {
    const results = analyzeSmartTrust([
      property({ description: 'Maison de 200 m2.', area: 120 }),
      property({ id: 'p2', title: 'Autre maison', description: 'Maison de 200 m².', area: 120 }),
    ]);
    expect(results[0].signals.some(signal => signal.kind === 'text_field_mismatch')).toBe(true);
    expect(results[1].signals.some(signal => signal.kind === 'text_field_mismatch')).toBe(true);
  });

  it('reports missing information without fabricating a price anomaly', () => {
    const result = analyzeSmartTrust([property({ title: '', description: '', price: null, images: [] })])[0];
    expect(result.signals.some(signal => signal.kind === 'missing_information')).toBe(true);
    expect(result.signals.some(signal => signal.kind === 'price_anomaly')).toBe(false);
    expect(result.risk).toBe('insufficient');
    expect(result.score).toBeNull();
  });

  it('only uses an explicit comparable-price assessment and explains its source', () => {
    const noContext = analyzeSmartTrust([property()])[0];
    expect(noContext.signals.some(signal => signal.kind === 'price_anomaly')).toBe(false);
    const assessed = analyzeSmartTrust([property()], { priceAssessments: { p1: { anomalous: true, direction: 'low', confidence: 'medium', referenceDescription: 'comparables documentés de même catégorie' } } })[0];
    expect(assessed.signals.find(signal => signal.kind === 'price_anomaly')).toMatchObject({ confidence: 'medium', data: expect.arrayContaining(['comparables documentés de même catégorie']) });
  });

  it('flags exact photo URL reuse only as a low-confidence review signal', () => {
    const results = analyzeSmartTrust([property(), property({ id: 'p2', title: 'Appartement différent', type: 'apartment' })]);
    expect(results[0].signals.find(signal => signal.kind === 'reused_photo_url')).toMatchObject({ confidence: 'low' });
  });

  it('keeps its score explainable and never treats data gaps as a clean score', () => {
    const [complete, incomplete] = analyzeSmartTrust([property(), property({ id: 'p2', type: null, city: '', location: '', price: null, images: ['https://images.example/two.jpg'] })]);
    expect(complete).toMatchObject({ score: 100, risk: 'consistent', dataSufficient: true });
    expect(incomplete).toMatchObject({ score: null, risk: 'insufficient', dataSufficient: false });
  });
});
