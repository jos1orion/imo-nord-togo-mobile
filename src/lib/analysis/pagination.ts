export const fetchAllPages = async <T,>(
  fetchPage: (from: number, to: number) => Promise<T[]>,
  pageSize: number,
  concurrency = 3,
): Promise<T[]> => {
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error('Page size must be a positive integer.');
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('Concurrency must be a positive integer.');

  const rows: T[] = [];
  const firstPage = await fetchPage(0, pageSize - 1);
  rows.push(...firstPage);
  if (firstPage.length < pageSize) return rows;
  let batchStart = pageSize;
  while (true) {
    const starts = Array.from({ length: concurrency }, (_, index) => batchStart + index * pageSize);
    const pages = await Promise.all(starts.map(from => fetchPage(from, from + pageSize - 1)));
    for (const page of pages) {
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
    batchStart += pageSize * concurrency;
  }
};

export const mapWithConcurrency = async <T, R>(
  items: T[],
  concurrency: number,
  mapItem: (item: T) => Promise<R>,
): Promise<R[]> => {
  if (!Number.isInteger(concurrency) || concurrency < 1) throw new Error('Concurrency must be a positive integer.');
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      results[index] = await mapItem(items[index]);
    }
  }));
  return results;
};
