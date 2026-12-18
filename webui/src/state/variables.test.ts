import { describe, expect, it } from 'vitest';
import type { KeyValue, RequestDetails } from '../bridge/types';
import { buildOutgoing, resolve, scopeOf, unresolvedIn } from './variables';

const kv = (key: string, value: string, enabled = true): KeyValue => ({ key, value, enabled });
const scope = (entries: Record<string, string>) => new Map(Object.entries(entries));

describe('resolve', () => {
  it('replaces known variables, earlier scopes first', () => {
    const env = scope({ baseUrl: 'http://env' });
    const collection = scope({ baseUrl: 'http://collection', id: '7' });
    expect(resolve('{{baseUrl}}/users/{{id}}', [env, collection])).toBe('http://env/users/7');
  });

  it('leaves unknown variables and reports them', () => {
    const unresolved = new Set<string>();
    expect(resolve('{{a}}-{{b}}', [scope({ a: '1' })], unresolved)).toBe('1-{{b}}');
    expect([...unresolved]).toEqual(['b']);
  });

  it('resolves nested variables but stops at cycles', () => {
    expect(resolve('{{url}}', [scope({ url: '{{host}}/x', host: 'h' })])).toBe('h/x');
    expect(resolve('{{a}}', [scope({ a: '{{a}}' })])).toBe('{{a}}');
  });

  it('generates dynamic variables', () => {
    const fixed = { $timestamp: () => '123' };
    expect(resolve('t={{$timestamp}}', [], undefined, fixed)).toBe('t=123');
    expect(resolve('{{$guid}}', [])).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('scopeOf', () => {
  it('ignores disabled rows and empty keys', () => {
    expect([...scopeOf([kv('a', '1'), kv('b', '2', false), kv('', 'x'), kv('a', '3')])]).toEqual([['a', '3']]);
  });
});

describe('buildOutgoing', () => {
  const details = (body: Partial<RequestDetails['body']> = {}): RequestDetails => ({
    name: 'x',
    method: 'post',
    url: ' {{baseUrl}}/orders?x={{x}} ',
    params: [kv('x', '{{x}}'), kv('off', '1', false)],
    headers: [kv('Authorization', 'Bearer {{token}}'), kv('X-Off', '1', false), kv(' ', 'empty key')],
    body: { mode: 'none', raw: '', language: 'text', urlencoded: [], formdata: [], ...body },
    auth: { type: 'inherit', params: [] },
  });
  const scopes = [scope({ baseUrl: 'http://h', token: 't', x: '1' })];

  it('drops disabled rows and resolves url and headers', () => {
    const { request, unresolved } = buildOutgoing(details(), scopes);
    expect(request.method).toBe('POST');
    expect(request.url).toBe('http://h/orders?x=1');
    expect(request.headers).toEqual([kv('Authorization', 'Bearer t')]);
    expect(unresolved).toEqual([]);
  });

  it('applies the own auth, or the inherited one for inherit', () => {
    const noHeaders = { ...details(), headers: [] };
    const bearer = buildOutgoing({ ...noHeaders, auth: { type: 'bearer', params: [kv('token', '{{token}}')] } }, scopes);
    expect(bearer.request.headers).toEqual([kv('Authorization', 'Bearer t')]);

    const inherited = buildOutgoing(noHeaders, scopes, { type: 'apikey', params: [kv('key', 'k'), kv('value', '{{x}}'), kv('in', 'query')] });
    expect(inherited.request.url).toBe('http://h/orders?x=1&k=1');

    const none = buildOutgoing({ ...noHeaders, auth: { type: 'noauth', params: [] } }, scopes, { type: 'bearer', params: [kv('token', 'p')] });
    expect(none.request.headers).toEqual([]);
  });

  it('keeps an explicit Authorization header over the auth', () => {
    const { request } = buildOutgoing({ ...details(), auth: { type: 'bearer', params: [kv('token', 'other')] } }, scopes);
    expect(request.headers).toEqual([kv('Authorization', 'Bearer t')]);
  });

  it('sends the body of the current mode only', () => {
    const raw = buildOutgoing(details({ mode: 'raw', raw: '{"t":"{{token}}"}', language: 'json', urlencoded: [kv('a', '1')] }), scopes);
    expect(raw.request.body).toEqual({ mode: 'raw', raw: '{"t":"t"}', language: 'json', fields: [] });

    const form = buildOutgoing(
      details({
        mode: 'formdata',
        formdata: [
          { ...kv('a', '{{x}}'), type: 'text' },
          { ...kv('f', ''), type: 'file', src: '/a.png' },
          { ...kv('off', '1', false), type: 'text' },
        ],
      }),
      scopes,
    );
    expect(form.request.body.fields).toEqual([{ ...kv('a', '1'), type: 'text' }, { ...kv('f', ''), type: 'file', src: '/a.png' }]);
  });

  it('reports unresolved variables', () => {
    expect(buildOutgoing(details(), []).unresolved.sort()).toEqual(['baseUrl', 'token', 'x']);
  });
});

describe('unresolvedIn', () => {
  it('does not count dynamic variables', () => {
    expect(unresolvedIn(['{{$guid}} {{missing}}'], [])).toEqual(['missing']);
  });
});
