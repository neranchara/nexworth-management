/**
 * NEX-94 (NEX-SEC-01 / KAN-103): Sensitive Data & PII Masking Utility for Audit Logs
 *
 * Recursively deep-clones and masks credentials, tokens, secrets, and PII fields
 * BEFORE writing snapshots into AuditLog.oldValue / AuditLog.newValue.
 *
 * Guarantees:
 * - Never mutates original objects returned by Prisma queries/mutations.
 * - Safe against circular references, Date instances, BigInt, null/undefined, and nested arrays.
 * - Preserves non-sensitive business fields (id, name, amount, date, status, systemKey, etc.) for traceability.
 */

export const REDACTED_VALUE = '[REDACTED]';

const FULL_REDACT_EXACT_KEYS = new Set([
  'password',
  'passwordhash',
  'passcode',
  'pin',
  'pincode',
  'token',
  'resettoken',
  'accesstoken',
  'refreshtoken',
  'invitetoken',
  'sessiontoken',
  'idtoken',
  'csrftoken',
  'secret',
  'jwtsecret',
  'clientsecret',
  'apikey',
  'privatekey',
  'secretkey',
  'accesskey',
  'encryptionkey',
  'signingkey',
  'masterkey',
  'authorization',
  'authheader',
  'cookie',
  'setcookie',
  'pairingcode',
  'cvv',
  'cvc',
  'ssn',
  'citizenid',
  'nationalid',
  'taxid',
  'creditcard',
  'cardnumber',
]);

const IDENTIFIER_PARTIAL_KEYS = new Set([
  'lineuserid',
  'discorduserid',
  'phone',
  'phonenumber',
  'mobile',
  'mobilenumber',
]);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, '');
}

function isFullRedactKey(normalizedKey: string): boolean {
  if (FULL_REDACT_EXACT_KEYS.has(normalizedKey)) return true;
  return (
    normalizedKey.includes('password') ||
    normalizedKey.includes('secret') ||
    normalizedKey.includes('privatekey') ||
    normalizedKey.includes('apikey') ||
    normalizedKey.endsWith('token')
  );
}

function isEmailKey(normalizedKey: string): boolean {
  return normalizedKey === 'email' || normalizedKey.endsWith('email');
}

function isAccountNumberKey(normalizedKey: string): boolean {
  return normalizedKey === 'accountnumber' || normalizedKey.endsWith('accountnumber');
}

export function maskEmail(email: string): string {
  const trimmed = email.trim();
  if (!trimmed) return email;
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return maskIdentifier(trimmed);
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx);
  const visiblePrefix = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visiblePrefix}***${domain}`;
}

export function maskAccountNumber(accountNumber: string): string {
  const trimmed = accountNumber.trim();
  if (!trimmed || trimmed === '-') return accountNumber;
  if (trimmed.length <= 4) return '****';
  return `****${trimmed.slice(-4)}`;
}

export function maskIdentifier(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed === '-') return value;
  if (trimmed.length >= 8) {
    return `${trimmed.slice(0, 3)}***${trimmed.slice(-2)}`;
  }
  if (trimmed.length >= 4) {
    return `***${trimmed.slice(-2)}`;
  }
  return '****';
}

function maskValueByKey(key: string, value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;

  const norm = normalizeKey(key);

  if (isFullRedactKey(norm)) {
    return REDACTED_VALUE;
  }

  if (typeof value === 'string') {
    if (isEmailKey(norm)) return maskEmail(value);
    if (isAccountNumberKey(norm)) return maskAccountNumber(value);
    if (IDENTIFIER_PARTIAL_KEYS.has(norm)) return maskIdentifier(value);
    return value;
  }

  return maskNode(value, seen);
}

function maskNode(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (seen.has(value as object)) {
    return '[Circular]';
  }
  seen.add(value as object);

  if (Array.isArray(value)) {
    const out = value.map((item) => maskNode(item, seen));
    seen.delete(value as object);
    return out;
  }

  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined || typeof v === 'function') continue;
    out[k] = maskValueByKey(k, v, seen);
  }
  seen.delete(value as object);
  return out;
}

export function maskSensitiveData<T = unknown>(input: T): any {
  return maskNode(input, new WeakSet<object>());
}
