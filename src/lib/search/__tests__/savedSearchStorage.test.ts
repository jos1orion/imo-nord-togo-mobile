import { describe, expect, it } from '@jest/globals';
import { parseSavedSearches, serializeSavedSearches } from '../savedSearchStorage';

describe('saved search persistence', () => {
  it('loads legacy saved searches with their original fields and safe filter defaults', () => {
    const legacy = JSON.stringify([{
      id: 'legacy-1',
      label: 'Kara',
      query: 'Kara',
      type: 'ALL',
      filters: {
        minPrice: null,
        maxPrice: null,
        minBedrooms: null,
        minBathrooms: null,
        minArea: null,
      },
      createdAt: '2025-05-01T00:00:00.000Z',
    }]);

    expect(parseSavedSearches(legacy)).toEqual([{
      id: 'legacy-1',
      label: 'Kara',
      query: 'Kara',
      type: 'ALL',
      filters: {
        minPrice: null,
        maxPrice: null,
        minBedrooms: null,
        minBathrooms: null,
        minArea: null,
        maxArea: null,
      },
      createdAt: '2025-05-01T00:00:00.000Z',
    }]);
  });

  it('round-trips the original phrase, interpreted filters, location, and creation date', () => {
    const search = {
      id: 'smart-1',
      label: 'Maison à Kara',
      query: 'Maison de 3 chambres à Kara',
      type: 'house' as const,
      filters: {
        minPrice: null,
        maxPrice: null,
        minBedrooms: 3,
        minBathrooms: null,
        minArea: null,
        maxArea: null,
      },
      createdAt: '2026-03-12T09:30:00.000Z',
      criteria: {
        residualQuery: '',
        city: 'Kara',
        neighborhood: null,
        isInterpreted: true,
        transactionIntent: null,
      },
    };

    expect(parseSavedSearches(serializeSavedSearches([search]))).toEqual([search]);
  });

  it('recovers safely from malformed persisted JSON', () => {
    const errors: unknown[] = [];
    expect(parseSavedSearches('{invalid', error => errors.push(error))).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});
