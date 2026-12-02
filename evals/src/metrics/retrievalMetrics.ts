/**
 * Retrieval Metrics for Dewey RAG platform
 * Implements Recall@k, Mean Reciprocal Rank (MRR), and Hit Rate@k.
 */

export interface QueryRetrievalMetrics {
  recallAt1: number;
  recallAt3: number;
  recallAt5: number;
  mrr: number;
  hitRateAt5: number;
}

export interface AggregateRetrievalMetrics {
  recallAt1: number;
  recallAt3: number;
  recallAt5: number;
  mrr: number;
  hitRateAt5: number;
}

/**
 * Computes Recall@k: fraction of expected relevant documents found in top-k retrieved results.
 */
export function computeRecallAtK(
  retrievedDocIds: string[],
  expectedDocIds: string[],
  k: number,
): number {
  if (expectedDocIds.length === 0) return 1.0;
  const topKRetrieved = new Set(retrievedDocIds.slice(0, k));
  const hits = expectedDocIds.filter(id => topKRetrieved.has(id)).length;
  return hits / expectedDocIds.length;
}

/**
 * Computes Reciprocal Rank (RR): 1 / rank of first relevant document found in top-k, or 0.
 */
export function computeReciprocalRank(
  retrievedDocIds: string[],
  expectedDocIds: string[],
  k = 5,
): number {
  const expectedSet = new Set(expectedDocIds);
  const searchSlice = retrievedDocIds.slice(0, k);

  for (let rank = 1; rank <= searchSlice.length; rank++) {
    const docId = searchSlice[rank - 1]!;
    if (expectedSet.has(docId)) {
      return 1.0 / rank;
    }
  }

  return 0.0;
}

/**
 * Computes Hit Rate@k: 1 if at least one expected document is in top-k, else 0.
 */
export function computeHitRate(retrievedDocIds: string[], expectedDocIds: string[], k = 5): number {
  const expectedSet = new Set(expectedDocIds);
  const searchSlice = retrievedDocIds.slice(0, k);
  return searchSlice.some(id => expectedSet.has(id)) ? 1.0 : 0.0;
}

/**
 * Calculates per-query retrieval metrics across standard thresholds (k=1, 3, 5).
 */
export function evaluateQueryRetrieval(
  retrievedDocIds: string[],
  expectedDocIds: string[],
): QueryRetrievalMetrics {
  return {
    recallAt1: computeRecallAtK(retrievedDocIds, expectedDocIds, 1),
    recallAt3: computeRecallAtK(retrievedDocIds, expectedDocIds, 3),
    recallAt5: computeRecallAtK(retrievedDocIds, expectedDocIds, 5),
    mrr: computeReciprocalRank(retrievedDocIds, expectedDocIds, 5),
    hitRateAt5: computeHitRate(retrievedDocIds, expectedDocIds, 5),
  };
}

/**
 * Averages metrics across multiple queries.
 */
export function aggregateRetrievalMetrics(
  queriesMetrics: QueryRetrievalMetrics[],
): AggregateRetrievalMetrics {
  if (queriesMetrics.length === 0) {
    return { recallAt1: 0, recallAt3: 0, recallAt5: 0, mrr: 0, hitRateAt5: 0 };
  }

  const n = queriesMetrics.length;
  const sum = queriesMetrics.reduce(
    (acc, m) => ({
      recallAt1: acc.recallAt1 + m.recallAt1,
      recallAt3: acc.recallAt3 + m.recallAt3,
      recallAt5: acc.recallAt5 + m.recallAt5,
      mrr: acc.mrr + m.mrr,
      hitRateAt5: acc.hitRateAt5 + m.hitRateAt5,
    }),
    { recallAt1: 0, recallAt3: 0, recallAt5: 0, mrr: 0, hitRateAt5: 0 },
  );

  return {
    recallAt1: Math.round((sum.recallAt1 / n) * 1000) / 1000,
    recallAt3: Math.round((sum.recallAt3 / n) * 1000) / 1000,
    recallAt5: Math.round((sum.recallAt5 / n) * 1000) / 1000,
    mrr: Math.round((sum.mrr / n) * 1000) / 1000,
    hitRateAt5: Math.round((sum.hitRateAt5 / n) * 1000) / 1000,
  };
}
