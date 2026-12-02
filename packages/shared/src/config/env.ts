import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

// Load .env from workspace or repository root
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z
    .string()
    .default('3000')
    .transform(val => parseInt(val, 10)),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // PostgreSQL Application User (Non-owner role: rag_app)
  DB_HOST: z.string().default('localhost'),
  DB_PORT: z
    .string()
    .default('5432')
    .transform(val => parseInt(val, 10)),
  DB_NAME: z.string().default('dewey'),
  DB_USER: z.string().default('rag_app'),
  DB_PASSWORD: z.string().default('rag_app_password'),
  DATABASE_URL: z.string().optional(),

  // PostgreSQL Admin User (Owner for migrations)
  DB_ADMIN_USER: z.string().default('postgres'),
  DB_ADMIN_PASSWORD: z.string().default('postgres'),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z
    .string()
    .default('6379')
    .transform(val => parseInt(val, 10)),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_URL: z.string().optional(),

  // S3 / MinIO Object Storage
  S3_ENDPOINT: z.string().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().default('minioadmin'),
  S3_SECRET_ACCESS_KEY: z.string().default('minioadmin'),
  S3_BUCKET: z.string().default('dewey-documents'),
  S3_FORCE_PATH_STYLE: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform(val => (typeof val === 'string' ? val.toLowerCase() === 'true' : val)),

  // Embeddings & LLM
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-4o'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-3-5-sonnet-20241022'),

  // Retrieval & RRF
  RRF_K: z
    .string()
    .default('60')
    .transform(val => parseInt(val, 10)),
  RETRIEVAL_TOP_K: z
    .string()
    .default('10')
    .transform(val => parseInt(val, 10)),

  // Conversation Session (Redis TTL)
  SESSION_TTL_SECONDS: z
    .string()
    .default('86400')
    .transform(val => parseInt(val, 10)),

  // Circuit Breaker & Resilience
  CIRCUIT_BREAKER_FAILURE_THRESHOLD: z
    .string()
    .default('3')
    .transform(val => parseInt(val, 10)),
  CIRCUIT_BREAKER_COOLDOWN_MS: z
    .string()
    .default('5000')
    .transform(val => parseInt(val, 10)),

  // Semantic Cache
  SEMANTIC_CACHE_THRESHOLD: z
    .string()
    .default('0.92')
    .transform(val => parseFloat(val)),
  SEMANTIC_CACHE_TTL_SECONDS: z
    .string()
    .default('86400')
    .transform(val => parseInt(val, 10)),

  // Stripe Billing (Test Mode)
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Security
  API_KEY_SALT: z.string().default('dewey_local_salt_at_least_16_chars'),
  JWT_SECRET: z.string().default('dewey_super_secret_jwt_key_at_least_32_characters_long'),

  // Observability: OpenTelemetry, Prometheus & Sentry
  OTEL_SERVICE_NAME: z.string().default('dewey'),
  OTEL_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform(val => (typeof val === 'string' ? val.toLowerCase() === 'true' : val)),
  PROMETHEUS_METRICS_ENABLED: z
    .union([z.boolean(), z.string()])
    .default(true)
    .transform(val => (typeof val === 'string' ? val.toLowerCase() === 'true' : val)),
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),

  // Resilience & Graceful Shutdown
  SHUTDOWN_TIMEOUT_MS: z
    .string()
    .default('10000')
    .transform(val => parseInt(val, 10)),
});

export type EnvConfig = z.infer<typeof envSchema>;

let cachedConfig: EnvConfig | null = null;

export function loadConfig(overrides: Partial<Record<string, string | undefined>> = {}): EnvConfig {
  const source = {
    ...process.env,
    ...overrides,
  };

  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const errorDetails = parsed.error.issues
      .map(issue => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Environment validation failed:\n${errorDetails}`);
  }

  cachedConfig = parsed.data;
  return cachedConfig;
}

export function getConfig(): EnvConfig {
  if (!cachedConfig) {
    return loadConfig();
  }
  return cachedConfig;
}
