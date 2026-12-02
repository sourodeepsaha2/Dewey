import { Request, Response, NextFunction } from 'express';
import { ChatService } from './chat.service';
import { chatRequestSchema } from './chat.schemas';
import { AppError, logger } from '@dewey/shared';

export class ChatController {
  constructor(private readonly chatService: ChatService = new ChatService()) {}

  streamChat = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const parseResult = chatRequestSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw AppError.validation(
          'Invalid request payload',
          parseResult.error.flatten().fieldErrors,
        );
      }

      const tenant = req.tenant;
      if (!tenant || !tenant.orgId) {
        throw AppError.unauthorized('Authentication context required');
      }

      // If orgId parameter is provided in route, ensure it matches authenticated tenant
      if (req.params.orgId && req.params.orgId !== tenant.orgId) {
        throw AppError.forbidden('Authenticated credentials do not match route organization');
      }

      const orgId = tenant.orgId;
      const abortController = new AbortController();

      // Client disconnect aborts upstream LLM call
      res.on('close', () => {
        if (!res.writableEnded) {
          logger.info({ orgId, reqId: req.id }, 'Client disconnected from chat stream');
          abortController.abort();
        }
      });

      // Set standard SSE streaming headers
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const eventStream = this.chatService.executeChat(orgId, parseResult.data, {
        signal: abortController.signal,
        userId: tenant.userId,
        apiKeyId: tenant.keyId,
      });

      for await (const event of eventStream) {
        if (abortController.signal.aborted) {
          break;
        }

        const dataStr = typeof event.data === 'string' ? event.data : JSON.stringify(event.data);

        res.write(`event: ${event.event}\ndata: ${dataStr}\n\n`);
      }

      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      if (!res.headersSent) {
        next(err);
      } else {
        logger.error({ err, reqId: req.id }, 'Error during active chat stream');
        res.write(
          `event: error\ndata: ${JSON.stringify({ error: err instanceof Error ? err.message : 'Stream error' })}\n\n`,
        );
        res.end();
      }
    }
  };
}
