import { BadRequestException } from '@nestjs/common';
import * as crypto from 'node:crypto';
import {
  decryptProviderCredentials,
  encryptProviderCredentials,
  hashWebhookSecret,
  verifyHmacSignature,
} from './notification-crypto.util';
import { computeNextRetryDelayMs } from './notification-dispatcher.service';
import {
  escapeHtml,
  extractTemplateVariables,
  renderSafeTemplate,
} from './notification-template.renderer';

describe('Notifications Core Pure Utilities', () => {
  it('renders templates safely and escapes HTML when enabled', () => {
    const res = renderSafeTemplate(
      'Hello {{customerName}}, order {{orderNumber}} is ready.',
      {
        customerName: '<script>alert(1)</script>',
        orderNumber: 'ORD-001',
      },
      { escapeValuesHtml: true },
    );
    expect(res.rendered).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(res.variablesUsed).toEqual(['customerName', 'orderNumber']);
  });

  it('rejects missing variables and unsafe template expressions', () => {
    expect(() => renderSafeTemplate('Hello {{customerName}}', {})).toThrow(
      BadRequestException,
    );

    expect(() => extractTemplateVariables('Hello {{process.exit(1)}}')).toThrow(
      BadRequestException,
    );

    expect(escapeHtml(`"a" & 'b'`)).toBe('&quot;a&quot; &amp; &#39;b&#39;');
  });

  it('encrypts and decrypts provider credentials with AES-256-GCM', () => {
    const secret = 'unit-test-secret';
    const encrypted = encryptProviderCredentials(
      { apiKey: 'rk_live_12345' },
      secret,
    );
    expect(encrypted).not.toContain('rk_live_12345');
    const decrypted = decryptProviderCredentials(encrypted, secret);
    expect(decrypted.apiKey).toBe('rk_live_12345');
  });

  it('verifies HMAC-SHA256 webhook signatures', () => {
    const secretHash = hashWebhookSecret('whsec_test');
    const payload = JSON.stringify({ eventId: 'evt_1' });
    const sig = crypto
      .createHmac('sha256', secretHash)
      .update(payload)
      .digest('hex');

    expect(verifyHmacSignature(payload, sig, secretHash)).toBe(true);
    expect(verifyHmacSignature(payload, 'invalid', secretHash)).toBe(false);
  });

  it('computes exponential backoff capped at 1 hour', () => {
    expect(computeNextRetryDelayMs(0)).toBe(60_000);
    expect(computeNextRetryDelayMs(1)).toBe(120_000);
    expect(computeNextRetryDelayMs(2)).toBe(240_000);
    expect(computeNextRetryDelayMs(10)).toBe(3_600_000);
  });
});
