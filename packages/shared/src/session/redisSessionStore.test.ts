import { RedisSessionStore } from './redisSessionStore';
import { ChatMessage } from './types';
import { closeRedis } from '../redis/client';

describe('RedisSessionStore', () => {
  let store: RedisSessionStore;
  const orgId = '11111111-2222-3333-4444-555555555555';
  const sessionId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

  beforeEach(async () => {
    store = new RedisSessionStore();
    store.clearMemory();
    await store.clearSession(orgId, sessionId).catch(() => {});
  });

  afterAll(async () => {
    await closeRedis().catch(() => {});
  });

  it('returns empty array for non-existent session', async () => {
    const messages = await store.getSession(orgId, sessionId);
    expect(messages).toEqual([]);
  });

  it('appends and retrieves messages for a session', async () => {
    const msg1: ChatMessage = { role: 'user', content: 'What is Dewey?' };
    const msg2: ChatMessage = {
      role: 'assistant',
      content: 'Dewey is a RAG platform [1].',
      citations: [
        {
          sourceNumber: 1,
          documentId: 'doc-1',
          documentTitle: 'Overview',
          page: 1,
          chunkId: 'chunk-1',
        },
      ],
    };

    await store.addMessages(orgId, sessionId, [msg1]);
    let current = await store.getSession(orgId, sessionId);
    expect(current).toHaveLength(1);
    expect(current[0]?.content).toBe('What is Dewey?');

    await store.addMessages(orgId, sessionId, [msg2]);
    current = await store.getSession(orgId, sessionId);
    expect(current).toHaveLength(2);
    expect(current[1]?.content).toBe('Dewey is a RAG platform [1].');
    expect(current[1]?.citations?.[0]?.documentTitle).toBe('Overview');
  });

  it('clears session messages', async () => {
    await store.addMessages(orgId, sessionId, [{ role: 'user', content: 'Hello' }]);
    expect(await store.getSession(orgId, sessionId)).toHaveLength(1);

    await store.clearSession(orgId, sessionId);
    expect(await store.getSession(orgId, sessionId)).toHaveLength(0);
  });
});
