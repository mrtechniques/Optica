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
    const prodDefault = validateEnv({ NODE_ENV: 'production' });
    expect(prodDefault.SWAGGER_ENABLED).toBe(false);

    const prodExplicit = validateEnv({
      NODE_ENV: 'production',
      SWAGGER_ENABLED: 'true',
    });
    expect(prodExplicit.SWAGGER_ENABLED).toBe(true);
  });

  it('throws on invalid port numbers', () => {
    expect(() => validateEnv({ API_PORT: '99999' })).toThrow(
      /Invalid environment configuration/,
    );
  });
});
