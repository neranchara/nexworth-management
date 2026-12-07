import { describe, it, expect } from 'vitest';
import {
  maskSensitiveData,
  maskEmail,
  maskAccountNumber,
  maskIdentifier,
  REDACTED_VALUE,
} from '../utils/maskSensitiveData';

describe('NEX-94 — maskSensitiveData (PII & Secret Masking)', () => {
  it('fully redacts credentials, tokens, secrets, and pairing codes regardless of casing/separators', () => {
    const raw = {
      passwordHash: '$2b$10$abcdefghijklmnopqrstuv',
      password: 'PlainPassword123!',
      token: 'abcdef0123456789reset',
      reset_token: 'reset-xyz-999',
      accessToken: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      refreshToken: 'refresh-secret-token',
      invite_token: 'invite-hex-token',
      jwtSecret: 'super-secret-jwt',
      api_key: 'AIzaSyFakeApiKey',
      privateKey: '-----BEGIN PRIVATE KEY-----',
      authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9',
      pairingCode: 'PAIR-884210',
      COOKIE: 'sid=top-secret',
    };

    const masked = maskSensitiveData(raw);

    for (const key of Object.keys(raw)) {
      expect(masked[key]).toBe(REDACTED_VALUE);
    }
  });

  it('partially masks emails, account numbers, and messaging/phone identifiers while preserving placeholders', () => {
    expect(maskEmail('neranchara@nexworth.cc')).toBe('ne***@nexworth.cc');
    expect(maskEmail('a@b.com')).toBe('a***@b.com');
    expect(maskEmail('ab@b.com')).toBe('a***@b.com');

    expect(maskAccountNumber('1234567890')).toBe('****7890');
    expect(maskAccountNumber('123-4-56789-0')).toBe('****89-0');
    expect(maskAccountNumber('-')).toBe('-');
    expect(maskAccountNumber('123')).toBe('****');

    expect(maskIdentifier('U1234567890abcdef')).toBe('U12***ef');
    expect(maskIdentifier('123456')).toBe('***56');
    expect(maskIdentifier('-')).toBe('-');

    const masked = maskSensitiveData({
      email: 'neranchara@nexworth.cc',
      accountNumber: '1234567890',
      lineUserId: 'U1234567890abcdef',
      phoneNumber: '0812345678',
    });

    expect(masked).toEqual({
      email: 'ne***@nexworth.cc',
      accountNumber: '****7890',
      lineUserId: 'U12***ef',
      phoneNumber: '081***78',
    });
  });

  it('preserves non-sensitive business fields including systemKey and key, and keeps null values as null', () => {
    const raw = {
      id: 'acc-1',
      organizationId: 'org-1',
      name: 'กสิกร Cashflow',
      amount: 50000.25,
      type: 'CASHFLOW',
      status: 'ACTIVE',
      isActive: true,
      systemKey: 'TRANSFER_IN',
      key: 'ACCOUNT_TYPES',
      pairingCode: null,
      lineUserId: null,
      accountNumber: '-',
    };

    const masked = maskSensitiveData(raw);
    expect(masked).toEqual(raw);
  });

  it('recursively masks nested objects and arrays without mutating the original object', () => {
    const createdAt = new Date('2026-12-07T05:00:00.000Z');
    const original = {
      id: 'usr-1',
      email: 'owner@nexworth.cc',
      passwordHash: '$2b$10$originalHashValue',
      createdAt,
      nested: {
        token: 'nested-token-123',
        accounts: [
          { name: 'KBank', accountNumber: '0987654321' },
          { name: 'SCB', accountNumber: '-' },
        ],
      },
    };

    const masked = maskSensitiveData(original);

    // Masked copy hides secrets/PII & serializes Date cleanly
    expect(masked.email).toBe('ow***@nexworth.cc');
    expect(masked.passwordHash).toBe(REDACTED_VALUE);
    expect(masked.createdAt).toBe('2026-12-07T05:00:00.000Z');
    expect(masked.nested.token).toBe(REDACTED_VALUE);
    expect(masked.nested.accounts[0].accountNumber).toBe('****4321');
    expect(masked.nested.accounts[1].accountNumber).toBe('-');

    // Original object MUST NOT be mutated!
    expect(original.email).toBe('owner@nexworth.cc');
    expect(original.passwordHash).toBe('$2b$10$originalHashValue');
    expect(original.createdAt).toBe(createdAt);
    expect(original.nested.token).toBe('nested-token-123');
    expect(original.nested.accounts[0].accountNumber).toBe('0987654321');
  });

  it('handles circular references, BigInt, and undefined safely without throwing', () => {
    const cyclic: any = {
      name: 'Cyclic',
      secret: 'top-secret',
      big: BigInt('9007199254740993'),
      undef: undefined,
    };
    cyclic.self = cyclic;

    const masked = maskSensitiveData(cyclic);
    expect(masked.name).toBe('Cyclic');
    expect(masked.secret).toBe(REDACTED_VALUE);
    expect(masked.big).toBe('9007199254740993');
    expect(masked.self).toBe('[Circular]');
    expect('undef' in masked).toBe(false);
  });
});
