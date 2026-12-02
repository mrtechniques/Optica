import { PasswordService } from './password.service';

describe('PasswordService', () => {
  let service: PasswordService;

  beforeEach(() => {
    service = new PasswordService();
  });

  it('hashes and verifies a valid password using scrypt', async () => {
    const hash = await service.hashPassword('OpticaSecure#2026');
    expect(hash.startsWith('scrypt$')).toBe(true);
    await expect(
      service.verifyPassword('OpticaSecure#2026', hash),
    ).resolves.toBe(true);
    await expect(service.verifyPassword('WrongPassword', hash)).resolves.toBe(
      false,
    );
  });

  it('produces unique salts for identical passwords', async () => {
    const hashA = await service.hashPassword('SamePassword1!');
    const hashB = await service.hashPassword('SamePassword1!');
    expect(hashA).not.toBe(hashB);
  });

  it('hashes opaque tokens deterministically via SHA-256', () => {
    const token = service.generateOpaqueToken(24);
    expect(token.length).toBeGreaterThan(20);
    expect(service.hashToken(token)).toBe(service.hashToken(token));
    expect(service.hashToken(token)).not.toBe(token);
  });
});
