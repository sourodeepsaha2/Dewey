import { SessionStore, ChatMessage } from './types';
import { getRedisClient } from '../redis/client';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export class RedisSessionStore implements SessionStore {
  private memoryStore: Map<string, { messages: ChatMessage[]; expiresAt: number }> = new Map();

  private getKey(orgId: string, sessionId: string): string {
    return `dewey:session:${orgId}:${sessionId}`;
  }

  async getSession(orgId: string, sessionId: string): Promise<ChatMessage[]> {
    const key = this.getKey(orgId, sessionId);
    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      const raw = await redis.get(key);
      if (raw) {
        return JSON.parse(raw) as ChatMessage[];
      }
    } catch (err) {
      logger.warn({ err, key }, 'Redis getSession failed, checking memory fallback');
      const item = this.memoryStore.get(key);
      if (item && item.expiresAt > Date.now()) {
        return item.messages;
      }
      if (item && item.expiresAt <= Date.now()) {
        this.memoryStore.delete(key);
      }
    }

    // Check memory store if not found or redis failed
    const item = this.memoryStore.get(key);
    if (item && item.expiresAt > Date.now()) {
      return item.messages;
    }
    return [];
  }

  async addMessages(
    orgId: string,
    sessionId: string,
    newMessages: ChatMessage[],
    ttlSeconds?: number,
  ): Promise<void> {
    const key = this.getKey(orgId, sessionId);
    const ttl = ttlSeconds ?? getConfig().SESSION_TTL_SECONDS;
    const currentMessages = await this.getSession(orgId, sessionId);
    const updatedMessages = [...currentMessages, ...newMessages];

    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      await redis.set(key, JSON.stringify(updatedMessages), 'EX', ttl);
    } catch (err) {
      logger.warn({ err, key }, 'Redis setSession failed, using memory fallback');
    }

    // Always update memory fallback as well
    this.memoryStore.set(key, {
      messages: updatedMessages,
      expiresAt: Date.now() + ttl * 1000,
    });
  }

  async clearSession(orgId: string, sessionId: string): Promise<void> {
    const key = this.getKey(orgId, sessionId);
    this.memoryStore.delete(key);
    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      await redis.del(key);
    } catch (err) {
      logger.warn({ err, key }, 'Redis clearSession failed');
    }
  }

  clearMemory(): void {
    this.memoryStore.clear();
  }
}

let defaultSessionStore: RedisSessionStore | null = null;

export function getSessionStore(): RedisSessionStore {
  if (!defaultSessionStore) {
    defaultSessionStore = new RedisSessionStore();
  }
  return defaultSessionStore;
}
