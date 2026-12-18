import { describe, expect, it } from 'vitest';
import type { KeyValue, RequestAuth } from '../bridge/types';
import { appendQuery, applyAuth, authLabel, authParam, authTexts, effectiveAuth, withAuthParam } from './auth';

const kv = (key: string, value: string): KeyValue => ({ key, value, enabled: true });
const auth = (type: string, params: Record<string, string> = {}): RequestAuth => ({
  type,
  params: Object.entries(params).map(([k, v]) => kv(k, v)),
});
const id = (text: string) => text;

describe('applyAuth', () => {
  it('encodes Basic credentials as UTF-8', () => {
    const { headers } = applyAuth(auth('basic', { username: 'ü', password: 'p:w' }), 'u', [], id);
    expect(headers).toEqual([kv('Authorization', 'Basic w7w6cDp3')]);
  });

  it('adds a Bearer token, but nothing for an empty one', () => {
    expect(applyAuth(auth('bearer', { token: 't' }), 'u', [], id).headers).toEqual([kv('Authorization', 'Bearer t')]);
    expect(applyAuth(auth('bearer', { token: '' }), 'u', [], id).headers).toEqual([]);
  });

  it('adds an API key as a header (default) or a query parameter', () => {
    expect(applyAuth(auth('apikey', { key: 'X-Key', value: 'v' }), 'u', [], id).headers).toEqual([kv('X-Key', 'v')]);
    expect(applyAuth(auth('apikey', { key: 'a b', value: '1&2', in: 'query' }), 'http://h/p#f', [], id).url)
      .toBe('http://h/p?a%20b=1%262#f');
  });

  it('resolves variables and lets explicit headers win', () => {
    const resolve = (text: string) => text.replace('{{t}}', 'T');
    const explicit = [kv('authorization', 'mine')];
    expect(applyAuth(auth('bearer', { token: '{{t}}' }), 'u', [], resolve).headers).toEqual([kv('Authorization', 'Bearer T')]);
    expect(applyAuth(auth('bearer', { token: 'x' }), 'u', explicit, id).headers).toBe(explicit);
  });

  it('sends nothing for types it cannot handle', () => {
    expect(applyAuth(auth('oauth2', { accessToken: 'a' }), 'u', [], id)).toEqual({ url: 'u', headers: [] });
    expect(applyAuth(null, 'u', [], id)).toEqual({ url: 'u', headers: [] });
  });
});

describe('helpers', () => {
  it('appends query parameters', () => {
    expect(appendQuery('http://h?a=1', 'b', '2')).toBe('http://h?a=1&b=2');
    expect(appendQuery('http://h?', 'b', '2')).toBe('http://h?b=2');
  });

  it('reads and sets settings', () => {
    const a = withAuthParam(auth('bearer'), 'token', 't');
    expect(authParam(a, 'token')).toBe('t');
    expect(authParam(withAuthParam(a, 'token', 'u'), 'token')).toBe('u');
    expect(authParam(a, 'missing')).toBe('');
  });

  it('picks the inherited auth only for inherit', () => {
    const parent = auth('bearer', { token: 'p' });
    expect(effectiveAuth(auth('inherit'), parent)).toBe(parent);
    expect(effectiveAuth(auth('inherit'), null)).toBeNull();
    expect(effectiveAuth(auth('noauth'), parent)?.type).toBe('noauth');
  });

  it('lists variable texts and labels', () => {
    expect(authTexts(auth('apikey', { key: '{{k}}', value: 'v', in: 'header' }))).toEqual(['{{k}}', 'v']);
    expect(authTexts(auth('oauth2', { accessToken: '{{a}}' }))).toEqual([]);
    expect(authLabel('oauth2')).toBe('OAuth 2.0');
    expect(authLabel('bearer')).toBe('Bearer Token');
  });
});
