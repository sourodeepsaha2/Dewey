import { envSchema } from './env';

describe('Environment Configuration Schema', () => {
  it('parses valid environment variables with default values', () => {
    const parsed = envSchema.parse({
      NODE_ENV: 'test',
    });

    expect(parsed.NODE_ENV).toBe('test');
    expect(parsed.PORT).toBe(3000);
    expect(parsed.DB_USER).toBe('rag_app');
    expect(parsed.DB_ADMIN_USER).toBe('postgres');
    expect(parsed.REDIS_PORT).toBe(6379);
  });

  it('transforms string port numbers to integers', () => {
    const parsed = envSchema.parse({
      PORT: '8080',
      DB_PORT: '5433',
      REDIS_PORT: '6380',
    });

    expect(parsed.PORT).toBe(8080);
    expect(parsed.DB_PORT).toBe(5433);
    expect(parsed.REDIS_PORT).toBe(6380);
  });

  it('fails when invalid NODE_ENV or log level is provided', () => {
    expect(() =>
      envSchema.parse({
        NODE_ENV: 'staging',
      }),
    ).toThrow();

    expect(() =>
      envSchema.parse({
        LOG_LEVEL: 'verbose',
      }),
    ).toThrow();
  });
});
