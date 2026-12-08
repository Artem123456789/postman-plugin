import type { KeyValue } from '../bridge/types';

/**
 * Query parameters of a request URL, for the Params table. The split is purely textual: nothing
 * is encoded or decoded, so Postman variables such as `{{host}}` and `?q={{term}}` survive as typed.
 */

interface UrlParts {
  base: string;
  query: string | null;
  fragment: string;
}

function split(url: string): UrlParts {
  const hash = url.indexOf('#');
  const fragment = hash >= 0 ? url.slice(hash) : '';
  const rest = hash >= 0 ? url.slice(0, hash) : url;
  const question = rest.indexOf('?');
  if (question < 0) return { base: rest, query: null, fragment };
  return { base: rest.slice(0, question), query: rest.slice(question + 1), fragment };
}

/** The query parameters of `url`, in order (all enabled). A parameter without `=` gets an empty value. */
export function parseQuery(url: string): KeyValue[] {
  const { query } = split(url);
  if (!query) return [];
  return query
    .split('&')
    .filter((part) => part.length > 0)
    .map((part) => {
      const eq = part.indexOf('=');
      return eq < 0
        ? { key: part, value: '', enabled: true }
        : { key: part.slice(0, eq), value: part.slice(eq + 1), enabled: true };
    });
}

/**
 * `url` with its query replaced by the enabled `params`. Disabled entries, and entries with neither
 * key nor value, are left out.
 */
export function withQuery(url: string, params: KeyValue[]): string {
  const { base, fragment } = split(url);
  const query = params
    .filter((p) => p.enabled && (p.key !== '' || p.value !== ''))
    .map((p) => (p.value === '' ? p.key : `${p.key}=${p.value}`))
    .join('&');
  return `${base}${query ? `?${query}` : ''}${fragment}`;
}

/**
 * The Params rows after the URL changed: the enabled rows come from `url`, and the disabled rows of
 * `previous` (which a URL cannot hold) stay where they were among them.
 */
export function syncParamsFromUrl(url: string, previous: KeyValue[]): KeyValue[] {
  const fromUrl = parseQuery(url);
  const result: KeyValue[] = [];
  let next = 0;
  for (const row of previous) {
    if (!row.enabled) result.push(row);
    else if (next < fromUrl.length) result.push(fromUrl[next++]);
  }
  return [...result, ...fromUrl.slice(next)];
}
