import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  it('applies sensible defaults when minimal variables are provided', () => {
    const env = validateEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.API_PORT).toBe(4000);
    expect(env.API_PREFIX).toBe('api/v1');
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('normalizes leading and trailing slashes in API_PREFIX', () => {
    const env = validateEnv({ API_PREFIX: '/api/v1/' });
    expect(env.API_PREFIX).toBe('api/v1');
  });

  it('disables Swagger by default in production unless explicitly enabled', () => {
    const prodRequired = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/optica',
      JWT_ACCESS_SECRET: 'production-access-secret-value-1234',
      JWT_REFRESH_SECRET: 'production-refresh-secret-value-1234',
    };

    const prodDefault = validateEnv(prodRequired);
    expect(prodDefault.SWAGGER_ENABLED).toBe(false);

    const prodExplicit = validateEnv({
      ...prodRequired,
      SWAGGER_ENABLED: 'true',
    });
    expect(prodExplicit.SWAGGER_ENABLED).toBe(true);
  });

  it('requires DATABASE_URL and JWT secrets in production', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL is required in production/,
    );
  });

  it('throws on invalid port numbers', () => {
    expect(() => validateEnv({ API_PORT: '99999' })).toThrow(
      /Invalid environment configuration/,
    );
  });

  it('rejects COOKIE_SAME_SITE=none without COOKIE_SECURE=true', () => {
    expect(() =>
      validateEnv({ COOKIE_SAME_SITE: 'none', COOKIE_SECURE: 'false' }),
    ).toThrow(/COOKIE_SAME_SITE=none requires COOKIE_SECURE=true/);
  });
});
