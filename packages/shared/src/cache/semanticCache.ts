import { Citation } from '../session/types';
import { getRedisClient } from '../redis/client';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export interface CachedAnswer {
  question: string;
  embedding: number[];
  response: string;
  citations: Citation[];
  timestamp: string;
}

export interface SemanticCacheHit {
  response: string;
  citations: Citation[];
  score: number;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    const valA = a[i] ?? 0;
    const valB = b[i] ?? 0;
    dotProduct += valA * valB;
    normA += valA * valA;
    normB += valB * valB;
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export class SemanticCache {
  private memoryStore: Map<string, CachedAnswer[]> = new Map();

  private getKey(orgId: string): string {
    return `dewey:semantic_cache:${orgId}`;
  }

  async findMatch(
    orgId: string,
    queryEmbedding: number[],
    customThreshold?: number,
  ): Promise<SemanticCacheHit | null> {
    const config = getConfig();
    const threshold = customThreshold ?? config.SEMANTIC_CACHE_THRESHOLD;
    const key = this.getKey(orgId);

    let entries: CachedAnswer[] = [];

    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      const raw = await redis.get(key);
      if (raw) {
        entries = JSON.parse(raw) as CachedAnswer[];
      }
    } catch (err) {
      logger.warn({ err, key }, 'Redis semantic cache lookup failed, checking memory fallback');
      entries = this.memoryStore.get(key) ?? [];
    }

    if (entries.length === 0) {
      entries = this.memoryStore.get(key) ?? [];
    }

    if (entries.length === 0) return null;

    let bestScore = -1;
    let bestEntry: CachedAnswer | null = null;

    for (const entry of entries) {
      const sim = cosineSimilarity(queryEmbedding, entry.embedding);
      if (sim > bestScore) {
        bestScore = sim;
        bestEntry = entry;
      }
    }

    if (bestEntry && bestScore >= threshold) {
      return {
        response: bestEntry.response,
        citations: bestEntry.citations,
        score: Math.round(bestScore * 1000) / 1000,
      };
    }

    return null;
  }

  async set(
    orgId: string,
    question: string,
    embedding: number[],
    response: string,
    citations: Citation[],
    ttlSeconds?: number,
  ): Promise<void> {
    const key = this.getKey(orgId);
    const config = getConfig();
    const ttl = ttlSeconds ?? config.SEMANTIC_CACHE_TTL_SECONDS;

    const newEntry: CachedAnswer = {
      question,
      embedding,
      response,
      citations,
      timestamp: new Date().toISOString(),
    };

    let entries: CachedAnswer[] = [];
    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      const raw = await redis.get(key);
      if (raw) {
        entries = JSON.parse(raw) as CachedAnswer[];
      }
      // Retain last 200 cached answers per tenant
      entries = [newEntry, ...entries.slice(0, 199)];
      await redis.set(key, JSON.stringify(entries), 'EX', ttl);
    } catch (err) {
      logger.warn({ err, key }, 'Redis semantic cache store failed, updating memory fallback');
      const memEntries = this.memoryStore.get(key) ?? [];
      entries = [newEntry, ...memEntries.slice(0, 199)];
    }

    this.memoryStore.set(key, entries);
  }

  async clear(orgId: string): Promise<void> {
    const key = this.getKey(orgId);
    this.memoryStore.delete(key);
    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      await redis.del(key);
    } catch (err) {
      logger.warn({ err, key }, 'Redis semantic cache clear failed');
    }
  }

  clearMemory(): void {
    this.memoryStore.clear();
  }
}

let defaultSemanticCache: SemanticCache | null = null;

export function getSemanticCache(): SemanticCache {
  if (!defaultSemanticCache) {
    defaultSemanticCache = new SemanticCache();
  }
  return defaultSemanticCache;
}
