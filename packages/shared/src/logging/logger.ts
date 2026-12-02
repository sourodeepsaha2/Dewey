import pino, { Logger, LoggerOptions } from 'pino';
import { getConfig } from '../config/env';
import { redactPII } from '../safety/piiRedactor';

export const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers["x-api-key"]',
  'headers.authorization',
  'headers["x-api-key"]',
  'password',
  '*.password',
  'secret',
  '*.secret',
  'token',
  '*.token',
  'apiKey',
  '*.apiKey',
  'api_key',
  '*.api_key',
  'content',
  '*.content',
  'documentContent',
  '*.documentContent',
  'document_content',
  '*.document_content',
  'text',
  '*.text',
  'embedding',
  '*.embedding',
  'embeddings',
  '*.embeddings',
  'vector',
  '*.vector',
  'ssn',
  '*.ssn',
  'creditCard',
  '*.creditCard',
  'cardNumber',
  '*.cardNumber',
  'phoneNumber',
  '*.phoneNumber',
  'taxId',
  '*.taxId',
];

export function createLogger(name = 'dewey'): Logger {
  const config = getConfig();

  const options: LoggerOptions = {
    name,
    level: config.LOG_LEVEL,
    redact: {
      paths: REDACTED_PATHS,
      censor: '[REDACTED]',
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: label => ({ level: label }),
      log: (object: Record<string, unknown>) => {
        if (typeof object.msg === 'string') {
          object.msg = redactPII(object.msg).redactedText;
        }
        return object;
      },
    },
    hooks: {
      logMethod(inputArgs, method) {
        // Redact PII from log message argument
        for (let i = 0; i < inputArgs.length; i++) {
          if (typeof inputArgs[i] === 'string') {
            inputArgs[i] = redactPII(inputArgs[i] as string).redactedText;
          }
        }
        return method.apply(this, inputArgs as Parameters<typeof method>);
      },
    },
  };

  if (config.NODE_ENV === 'development') {
    return pino({
      ...options,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    });
  }

  return pino(options);
}

export const logger = createLogger();
