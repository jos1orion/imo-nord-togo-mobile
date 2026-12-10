export const MASTER_SESSION_COOKIE_NAME = 'render_admin_session';
export const MASTER_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

const encoder = new TextEncoder();

function getMasterSecret(): string {
  const raw = process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || '';
  return raw.trim().replace(/^["']|["']$/g, '');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return toHex(new Uint8Array(signature));
}

export async function createMasterSessionToken(): Promise<string | null> {
  const secret = getMasterSecret();
  if (!secret) return null;

  const expiresAt = Date.now() + MASTER_SESSION_MAX_AGE_SECONDS * 1000;
  const nonceBytes = new Uint8Array(16);
  crypto.getRandomValues(nonceBytes);
  const payload = `${expiresAt}.${toHex(nonceBytes)}`;
  const signature = await signPayload(payload, secret);
  return `${payload}.${signature}`;
}

export async function verifyMasterSessionToken(token: string | undefined | null): Promise<boolean> {
  if (!token) return false;
  const secret = getMasterSecret();
  if (!secret) return false;

  const parts = token.split('.');
  if (parts.length !== 3) return false;

  const [expiresAtStr, nonce, signature] = parts;
  if (!expiresAtStr || !nonce || !signature) return false;

  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;

  const expectedSignature = await signPayload(`${expiresAtStr}.${nonce}`, secret);
  return constantTimeEqual(signature, expectedSignature);
}

export function verifyMasterPasswordInput(inputPassword: string, masterPassword: string): boolean {
  if (!inputPassword || !masterPassword) return false;
  return constantTimeEqual(inputPassword, masterPassword);
}
