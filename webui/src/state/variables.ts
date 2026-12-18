import type { FormField, KeyValue, OutgoingRequest, RequestAuth, RequestDetails } from '../bridge/types';
import { applyAuth, authTexts, effectiveAuth } from './auth';

/**
 * Postman-style `{{variable}}` substitution, done on the page before a request is sent (Kotlin gets
 * the resolved request). Scopes are searched in order: the active environment, then the collection
 * variables. Names starting with `$` are dynamic variables, generated on each use.
 */

/** Variable values by name. Build one per source with `scopeOf`. */
export type Scope = ReadonlyMap<string, string>;

/** The enabled rows as a scope; for a repeated key the last row wins. */
export function scopeOf(rows: readonly KeyValue[]): Scope {
  const scope = new Map<string, string>();
  for (const row of rows) if (row.enabled && row.key) scope.set(row.key, row.value);
  return scope;
}

function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** The supported dynamic variables. */
export const DYNAMIC_VARIABLES: Record<string, () => string> = {
  $guid: uuid,
  $randomUUID: uuid,
  $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)),
};

const VARIABLE = /\{\{([^{}]+?)\}\}/g;

/** How many times a resolved value is itself resolved (`{{a}}` → `{{b}}` → value). */
const MAX_PASSES = 5;

/**
 * `text` with every known variable replaced. Unknown ones are left as typed and their names are
 * added to `unresolved`.
 */
export function resolve(
  text: string,
  scopes: readonly Scope[],
  unresolved?: Set<string>,
  dynamic: Record<string, () => string> = DYNAMIC_VARIABLES,
): string {
  let result = text;
  for (let pass = 0; pass < MAX_PASSES && result.includes('{{'); pass++) {
    let replaced = false;
    result = result.replace(VARIABLE, (match, name: string) => {
      for (const scope of scopes) {
        const value = scope.get(name);
        if (value !== undefined) {
          replaced = true;
          return value;
        }
      }
      const generate = name.startsWith('$') ? dynamic[name] : undefined;
      if (generate) {
        replaced = true;
        return generate();
      }
      return match;
    });
    if (!replaced) break;
  }
  if (unresolved) for (const match of result.matchAll(VARIABLE)) unresolved.add(match[1]);
  return result;
}

/** The names of the variables in `text` that no scope (or dynamic variable) can resolve. */
export function unresolvedIn(texts: readonly string[], scopes: readonly Scope[]): string[] {
  const names = new Set<string>();
  const noop: Record<string, () => string> = Object.fromEntries(Object.keys(DYNAMIC_VARIABLES).map((k) => [k, () => '']));
  for (const text of texts) resolve(text, scopes, names, noop);
  return [...names];
}

/** The texts of a request that can hold variables (enabled rows only); `inheritedAuth` is used for `inherit`. */
export function variableTexts(details: RequestDetails, inheritedAuth?: RequestAuth | null): string[] {
  const texts = [details.url, ...authTexts(effectiveAuth(details.auth, inheritedAuth))];
  for (const h of details.headers) if (h.enabled) texts.push(h.key, h.value);
  const { body } = details;
  if (body.mode === 'raw') texts.push(body.raw);
  const fields: KeyValue[] = body.mode === 'urlencoded' ? body.urlencoded : body.mode === 'formdata' ? body.formdata : [];
  for (const f of fields) if (f.enabled) texts.push(f.key, f.value);
  return texts;
}

/**
 * The request to send: disabled rows dropped, the authorization applied (`inheritedAuth` for an
 * `inherit` request) and variables resolved.
 */
export function buildOutgoing(
  details: RequestDetails,
  scopes: readonly Scope[],
  inheritedAuth?: RequestAuth | null,
): { request: OutgoingRequest; unresolved: string[] } {
  const unresolved = new Set<string>();
  const r = (text: string) => resolve(text, scopes, unresolved);
  const resolveRow = <T extends KeyValue>(row: T): T => ({ ...row, key: r(row.key), value: r(row.value) });

  const { body } = details;
  let fields: FormField[] = [];
  if (body.mode === 'urlencoded') {
    fields = body.urlencoded.filter((f) => f.enabled && f.key).map((f) => ({ ...resolveRow(f), type: 'text' }));
  } else if (body.mode === 'formdata') {
    fields = body.formdata.filter((f) => f.enabled && f.key).map((f) => (f.type === 'file' ? f : resolveRow(f)));
  }

  const { url, headers } = applyAuth(
    effectiveAuth(details.auth, inheritedAuth),
    r(details.url.trim()),
    details.headers.filter((h) => h.enabled && h.key.trim()).map(resolveRow),
    r,
  );

  const request: OutgoingRequest = {
    method: details.method.trim().toUpperCase() || 'GET',
    url,
    headers,
    body: {
      mode: body.mode,
      raw: body.mode === 'raw' ? r(body.raw) : '',
      language: body.language,
      fields,
    },
  };
  return { request, unresolved: [...unresolved] };
}
