import type { KeyValue, RequestAuth } from '../bridge/types';

/**
 * Request authorization (Postman's Authorization tab), pure. The page applies it when it builds the
 * request to send: Basic and Bearer become an `Authorization` header, an API key a header or a query
 * parameter. Other types (OAuth, Digest, AWS, …) are kept when saving but not sent from the IDE.
 */

export const INHERIT_AUTH: RequestAuth = { type: 'inherit', params: [] };

/** The types this editor can change and send, in the order of Postman's Auth Type list. */
export const AUTH_TYPES: { type: string; label: string }[] = [
  { type: 'inherit', label: 'Inherit auth from parent' },
  { type: 'noauth', label: 'No Auth' },
  { type: 'basic', label: 'Basic Auth' },
  { type: 'bearer', label: 'Bearer Token' },
  { type: 'apikey', label: 'API Key' },
];

/** Labels of the types that can only be edited in Postman. */
const OTHER_LABELS: Record<string, string> = {
  jwt: 'JWT Bearer',
  digest: 'Digest Auth',
  oauth1: 'OAuth 1.0',
  oauth2: 'OAuth 2.0',
  hawk: 'Hawk Authentication',
  awsv4: 'AWS Signature',
  ntlm: 'NTLM Authentication',
  akamai: 'Akamai EdgeGrid',
  asap: 'ASAP (Atlassian)',
  edgegrid: 'Akamai EdgeGrid',
};

export const isEditableAuth = (type: string) => AUTH_TYPES.some((t) => t.type === type);

export const authLabel = (type: string) =>
  AUTH_TYPES.find((t) => t.type === type)?.label ?? OTHER_LABELS[type] ?? type;

/** True for an auth that adds something to the request (not inherit and not No Auth). */
export const hasOwnAuth = (auth: RequestAuth) => auth.type !== 'inherit' && auth.type !== 'noauth';

export function authParam(auth: RequestAuth, key: string): string {
  return auth.params.find((p) => p.key === key)?.value ?? '';
}

/** `auth` with setting `key` set to `value` (added if missing; the other settings kept). */
export function withAuthParam(auth: RequestAuth, key: string, value: string): RequestAuth {
  const exists = auth.params.some((p) => p.key === key);
  const params = exists
    ? auth.params.map((p) => (p.key === key ? { ...p, value } : p))
    : [...auth.params, { key, value, enabled: true }];
  return { ...auth, params };
}

/** The auth that applies: the request's own, or for `inherit`, the parent's (null when there is none). */
export function effectiveAuth(own: RequestAuth, inherited: RequestAuth | null | undefined): RequestAuth | null {
  return own.type === 'inherit' ? inherited ?? null : own;
}

/** The settings that can hold `{{variables}}`, for the unresolved-variables note. */
export function authTexts(auth: RequestAuth | null): string[] {
  if (!auth || !isEditableAuth(auth.type)) return [];
  return auth.params.filter((p) => p.key !== 'in').map((p) => p.value);
}

function base64Utf8(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** `url` with one more query parameter, before any `#fragment`. */
export function appendQuery(url: string, key: string, value: string): string {
  const hash = url.indexOf('#');
  const base = hash >= 0 ? url.slice(0, hash) : url;
  const fragment = hash >= 0 ? url.slice(hash) : '';
  const sep = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?';
  return `${base}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}${fragment}`;
}

/**
 * Adds `auth` to an outgoing request's headers and URL. `resolve` substitutes variables. A header
 * the user set explicitly (same name, any case) wins over the one the auth would add.
 */
export function applyAuth(
  auth: RequestAuth | null,
  url: string,
  headers: KeyValue[],
  resolve: (text: string) => string,
): { url: string; headers: KeyValue[] } {
  if (!auth) return { url, headers };
  const p = (key: string) => resolve(authParam(auth, key));
  const addHeader = (key: string, value: string) =>
    headers.some((h) => h.key.trim().toLowerCase() === key.toLowerCase())
      ? headers
      : [...headers, { key, value, enabled: true }];

  switch (auth.type) {
    case 'basic':
      return { url, headers: addHeader('Authorization', `Basic ${base64Utf8(`${p('username')}:${p('password')}`)}`) };
    case 'bearer': {
      const token = p('token');
      return token ? { url, headers: addHeader('Authorization', `Bearer ${token}`) } : { url, headers };
    }
    case 'apikey': {
      const key = p('key');
      if (!key) return { url, headers };
      const value = p('value');
      return authParam(auth, 'in') === 'query'
        ? { url: appendQuery(url, key, value), headers }
        : { url, headers: addHeader(key, value) };
    }
    default:
      return { url, headers };
  }
}
