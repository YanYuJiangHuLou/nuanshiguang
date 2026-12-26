// Web Standards HMAC-SHA256 & PBKDF2 管理员会话工具（适配 Cloudflare Workers / Pages Functions）

export const ADMIN_COOKIE_NAME = 'meal_admin_token';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 天
const PBKDF2_ITERATIONS = 100000; // Cloudflare Workers workerd 上限
const SALT_BYTES = 16;
const HASH_BITS = 256;

const encoder = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export function getAuthSecret(env: { ADMIN_PASSCODE?: string; AUTH_SECRET?: string }): string {
  const secret = env.AUTH_SECRET?.trim();
  if (secret) return secret;
  return `warm-meal-planner::${env.ADMIN_PASSCODE ?? ''}`;
}

export async function signAdminToken(secret: string, version = '1'): Promise<string> {
  const payload = {
    role: 'admin',
    ver: version,
    exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
  };
  const payloadB64 = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sigBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadB64));
  const sigB64 = base64UrlEncode(new Uint8Array(sigBuf));
  return `${payloadB64}.${sigB64}`;
}

export async function verifyAdminToken(
  token: string | undefined,
  secret: string,
  expectedVersion = '1'
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;

  try {
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlDecode(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(payloadB64)
    );
    if (!valid) return false;

    const payloadJson = new TextDecoder().decode(base64UrlDecode(payloadB64));
    const payload = JSON.parse(payloadJson) as { role?: string; ver?: string; exp?: number };
    if (payload.role !== 'admin') return false;
    if ((payload.ver ?? '1') !== expectedVersion) return false;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function hashPasscode(passcode: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(SALT_BYTES)));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passcode),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    HASH_BITS
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${base64UrlEncode(salt)}$${base64UrlEncode(new Uint8Array(derived))}`;
}

export async function verifyPasscodeHash(passcode: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }
  try {
    const salt = base64UrlDecode(parts[2]);
    const expectedHash = base64UrlDecode(parts[3]);
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(passcode),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derived = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        keyMaterial,
        expectedHash.length * 8
      )
    );
    if (derived.length !== expectedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < derived.length; i++) {
      diff |= derived[i] ^ expectedHash[i];
    }
    return diff === 0;
  } catch {
    return false;
  }
}

export function generateTokenVersion(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return base64UrlEncode(bytes);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) {
    diff |= aBytes[i] ^ bBytes[i];
  }
  return diff === 0;
}

export function buildAdminCookieHeader(token: string, requestUrl: string): string {
  const isHttps = requestUrl.startsWith('https://');
  const secureFlag = isHttps ? '; Secure' : '';
  return `${ADMIN_COOKIE_NAME}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TOKEN_TTL_SECONDS}${secureFlag}`;
}

export function buildClearAdminCookieHeader(requestUrl: string): string {
  const isHttps = requestUrl.startsWith('https://');
  const secureFlag = isHttps ? '; Secure' : '';
  return `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`;
}

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return part.slice(idx + 1).trim();
    }
  }
  return undefined;
}
