import { describe, expect, it } from '@jest/globals';
import { fetchAllPages, mapWithConcurrency } from '../pagination';

describe('fetchAllPages', () => {
  it('loads ordered pages with bounded concurrency and returns all rows', async () => {
    let active = 0;
    let maximumActive = 0;
    const result = await fetchAllPages(async (from, to) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active -= 1;
      return Array.from({ length: Math.max(0, Math.min(5 - from, to - from + 1)) }, (_, index) => from + index);
    }, 2, 3);

    expect(result).toEqual([0, 1, 2, 3, 4]);
    expect(maximumActive).toBeLessThanOrEqual(3);
  });

  it('rejects invalid page and concurrency sizes', async () => {
    await expect(fetchAllPages(async () => [], 0)).rejects.toThrow('Page size');
    await expect(fetchAllPages(async () => [], 1, 0)).rejects.toThrow('Concurrency');
  });

  it('maps batches with a fixed worker limit while preserving result order', async () => {
    let active = 0;
    let maximumActive = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async value => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await Promise.resolve();
      active -= 1;
      return value * 2;
    });
    expect(result).toEqual([2, 4, 6, 8, 10]);
    expect(maximumActive).toBeLessThanOrEqual(2);
  });
});
