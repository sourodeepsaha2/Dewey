import { randomUUID } from 'crypto';
import { RetrievalService } from '../retrieval/retrieval.service';
import {
  LLMProvider,
  createDefaultLLMProvider,
  SessionStore,
  getSessionStore,
  Citation,
  ChatMessage,
  LLMMessage,
  LLMTokenUsage,
  EmbeddingProvider,
  getEmbeddingProvider,
  SemanticCache,
  getSemanticCache,
  UsageService,
  getUsageService,
  logger,
  HARDENED_SYSTEM_PROMPT,
  buildDelimitedContext,
  checkOutputSafety,
  MAX_CONTEXT_SIZE_CHARS,
  chatCitationEventSchema,
  getMetricsService,
  traceLLMCall,
} from '@dewey/shared';
import { ChatInput } from './chat.schemas';

export interface ChatStreamEvent {
  event: 'token' | 'citation' | 'done';
  data: unknown;
}

export class ChatService {
  constructor(
    private readonly retrievalService: RetrievalService = new RetrievalService(),
    private readonly llmProvider: LLMProvider = createDefaultLLMProvider(),
    private readonly sessionStore: SessionStore = getSessionStore(),
    private readonly embeddingProvider: EmbeddingProvider = getEmbeddingProvider(),
    private readonly semanticCache: SemanticCache = getSemanticCache(),
    private readonly usageService: UsageService = getUsageService(),
  ) {}

  async *executeChat(
    orgId: string,
    request: ChatInput,
    options?: { signal?: AbortSignal; userId?: string; apiKeyId?: string },
  ): AsyncGenerator<ChatStreamEvent, void, unknown> {
    const sessionId = request.sessionId ?? randomUUID();

    // 1. Enforce monthly token quota before calling AI models
    await this.usageService.checkMonthlyQuota(orgId);

    // 2. Fetch conversation history from session store (Redis with TTL)
    const history = await this.sessionStore.getSession(orgId, sessionId);

    // 3. Generate query embedding for semantic cache lookup and retrieval
    const [queryEmbedding] = await this.embeddingProvider.embedBatch([request.message]);
    const embeddingTokens = Math.max(1, Math.ceil(request.message.length / 4));

    // Record embedding usage
    await this.usageService.recordUsage({
      orgId,
      userId: options?.userId,
      apiKeyId: options?.apiKeyId,
      eventType: 'embedding',
      model: this.embeddingProvider.name,
      promptTokens: embeddingTokens,
      completionTokens: 0,
    });

    // 4. Check tenant-scoped semantic cache in Redis
    if (queryEmbedding && queryEmbedding.length > 0) {
      const cached = await this.semanticCache.findMatch(orgId, queryEmbedding);
      if (cached) {
        logger.info({ orgId, sessionId, score: cached.score }, 'Semantic cache hit');
        getMetricsService().recordCacheAccess(true, orgId);

        // Stream cached tokens
        const words = cached.response.split(/(\s+)/);
        for (const word of words) {
          if (word) {
            yield {
              event: 'token',
              data: { token: word },
            };
          }
        }

        // Final citation event
        yield {
          event: 'citation',
          data: {
            sessionId,
            citations: cached.citations,
            cacheHit: true,
            score: cached.score,
          },
        };

        yield {
          event: 'done',
          data: '[DONE]',
        };

        // Record semantic cache hit in usage_events
        await this.usageService.recordUsage({
          orgId,
          userId: options?.userId,
          apiKeyId: options?.apiKeyId,
          eventType: 'semantic_cache',
          model: 'semantic-cache',
          promptTokens: embeddingTokens,
          completionTokens: 0,
          cacheHit: true,
        });

        // Persist turns to session
        await this.sessionStore
          .addMessages(orgId, sessionId, [
            { role: 'user', content: request.message, timestamp: new Date().toISOString() },
            {
              role: 'assistant',
              content: cached.response,
              citations: cached.citations,
              timestamp: new Date().toISOString(),
            },
          ])
          .catch(() => {});

        return;
      }
    }

    // 5. Cache miss: perform hybrid retrieval inside tenant context
    getMetricsService().recordCacheAccess(false, orgId);
    const chunks = await this.retrievalService.search(orgId, {
      queryText: request.message,
      topK: request.topK,
      rrfK: request.rrfK,
      filter: request.filter,
      rerankerType: request.reranker,
    });

    // 6. Assemble verified citations
    const citations: Citation[] = chunks.map((chunk, idx) => ({
      sourceNumber: idx + 1,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      page: chunk.pageNumber,
      chunkId: chunk.id,
    }));

    // 7. Construct strongly delimited context with max context size enforcement
    const { contextText } = buildDelimitedContext(
      chunks.map((c, idx) => ({
        id: c.id,
        documentTitle: c.documentTitle,
        pageNumber: c.pageNumber,
        content: `[Source ${idx + 1}] Document: "${c.documentTitle}" | Page: ${c.pageNumber ?? 'N/A'}\n${c.content}`,
      })),
      MAX_CONTEXT_SIZE_CHARS,
    );

    const promptMessages: LLMMessage[] = [
      { role: 'system', content: HARDENED_SYSTEM_PROMPT },
      ...history.slice(-10).map(h => ({
        role: h.role as 'user' | 'assistant',
        content: h.content,
      })),
      {
        role: 'user',
        content: `${contextText}\n\nQuestion: ${request.message}`,
      },
    ];

    // 8. Stream LLM tokens with real-time output safety check
    let fullResponse = '';
    let finalUsage: LLMTokenUsage | undefined;
    let safetyViolationBlocked = false;
    const startLlm = process.hrtime();

    try {
      const stream = await traceLLMCall(
        {
          provider: this.llmProvider.name,
          model: 'gpt-4o',
          streaming: true,
          orgId,
        },
        async span => {
          span.setAttribute(
            'llm.prompt_length',
            promptMessages.map(m => m.content).join('').length,
          );
          return this.llmProvider.generateStream({
            messages: promptMessages,
            temperature: 0.1,
            signal: options?.signal,
          });
        },
      );

      for await (const chunk of stream) {
        if (options?.signal?.aborted) {
          throw new Error('Request aborted');
        }

        if (chunk.text) {
          fullResponse += chunk.text;

          // Real-time output check: refuses if model reveals system prompt or canaries
          const outputSafety = checkOutputSafety(fullResponse);
          if (!outputSafety.isSafe) {
            logger.warn(
              { orgId, sessionId, reason: outputSafety.reason },
              'Output safety violation detected: system prompt disclosure refused',
            );
            safetyViolationBlocked = true;
            fullResponse = outputSafety.safeResponse;
            yield {
              event: 'token',
              data: { token: outputSafety.safeResponse },
            };
            break;
          }

          yield {
            event: 'token',
            data: { token: chunk.text },
          };
        }

        if (chunk.usage) {
          finalUsage = chunk.usage;
        }
      }

      const diffLlm = process.hrtime(startLlm);
      getMetricsService().recordLlmCall(
        this.llmProvider.name,
        'gpt-4o',
        diffLlm[0] + diffLlm[1] / 1e9,
        false,
      );

      // 9. Structured output validation and citation emission
      const citationData = {
        sessionId,
        citations,
        usage: finalUsage,
        cacheHit: false,
      };

      // Validate structured citation payload
      chatCitationEventSchema.safeParse({
        sessionId,
        citations,
        cacheHit: false,
      });

      yield {
        event: 'citation',
        data: citationData,
      };

      // 10. Yield done event
      yield {
        event: 'done',
        data: '[DONE]',
      };

      // 11. Save into tenant semantic cache for future similar questions (only safe responses)
      if (queryEmbedding && queryEmbedding.length > 0 && fullResponse && !safetyViolationBlocked) {
        await this.semanticCache
          .set(orgId, request.message, queryEmbedding, fullResponse, citations)
          .catch(err => {
            logger.warn({ err, orgId }, 'Failed to save answer to semantic cache');
          });
      }

      // 12. Record chat LLM token usage in usage_events and Prometheus metrics
      const promptTokensCount =
        finalUsage?.promptTokens ??
        Math.max(1, Math.ceil(promptMessages.map(m => m.content).join('').length / 4));
      const completionTokensCount =
        finalUsage?.completionTokens ?? Math.max(1, Math.ceil(fullResponse.length / 4));

      getMetricsService().recordTokensUsed(
        'prompt',
        this.llmProvider.name,
        orgId,
        promptTokensCount,
      );
      getMetricsService().recordTokensUsed(
        'completion',
        this.llmProvider.name,
        orgId,
        completionTokensCount,
      );

      await this.usageService.recordUsage({
        orgId,
        userId: options?.userId,
        apiKeyId: options?.apiKeyId,
        eventType: 'chat',
        model: this.llmProvider.name,
        promptTokens: promptTokensCount,
        completionTokens: completionTokensCount,
        cacheHit: false,
      });

      // 13. Persist conversation turns to session store
      const userMessage: ChatMessage = {
        role: 'user',
        content: request.message,
        timestamp: new Date().toISOString(),
      };
      const assistantMessage: ChatMessage = {
        role: 'assistant',
        content: fullResponse,
        citations,
        timestamp: new Date().toISOString(),
      };

      await this.sessionStore
        .addMessages(orgId, sessionId, [userMessage, assistantMessage])
        .catch(err => {
          logger.warn({ err, sessionId }, 'Failed to persist chat messages to session store');
        });
    } catch (err) {
      const diffLlm = process.hrtime(startLlm);
      getMetricsService().recordLlmCall(
        this.llmProvider.name,
        'gpt-4o',
        diffLlm[0] + diffLlm[1] / 1e9,
        true,
        err instanceof Error ? err.name : 'UnknownError',
      );

      if (
        options?.signal?.aborted ||
        (err instanceof Error && (err.name === 'AbortError' || err.message.includes('aborted')))
      ) {
        logger.info({ sessionId }, 'Chat stream aborted by client');
        return;
      }
      throw err;
    }
  }
}
