import { describe, expect, it } from 'vitest';
import type { KeyValue } from '../bridge/types';
import { parseQuery, syncParamsFromUrl, withQuery } from './urlQuery';

const kv = (key: string, value: string, enabled = true): KeyValue => ({ key, value, enabled });

describe('parseQuery', () => {
  it('returns nothing without a query', () => {
    expect(parseQuery('https://api.example.com/users')).toEqual([]);
    expect(parseQuery('https://api.example.com/users?')).toEqual([]);
    expect(parseQuery('')).toEqual([]);
  });

  it('splits keys and values in order', () => {
    expect(parseQuery('https://x/y?a=1&b=two&c')).toEqual([
      kv('a', '1'),
      kv('b', 'two'),
      kv('c', ''),
    ]);
  });

  it('keeps everything after the first = in the value and ignores the fragment', () => {
    expect(parseQuery('https://x?token=a=b&x=1#section')).toEqual([
      kv('token', 'a=b'),
      kv('x', '1'),
    ]);
  });

  it('does not decode or touch Postman variables', () => {
    expect(parseQuery('{{host}}/search?q={{term}}&page=%20')).toEqual([
      kv('q', '{{term}}'),
      kv('page', '%20'),
    ]);
  });
});

describe('withQuery', () => {
  it('round-trips a URL unchanged', () => {
    for (const url of ['https://x/y?a=1&b=two', '{{host}}/s?q={{term}}#top', 'https://x/y', 'https://x?flag']) {
      expect(withQuery(url, parseQuery(url))).toBe(url);
    }
  });

  it('replaces the query and keeps the fragment', () => {
    expect(withQuery('https://x/y?a=1#f', [kv('b', '2')])).toBe('https://x/y?b=2#f');
    expect(withQuery('https://x/y#f', [kv('b', '')])).toBe('https://x/y?b#f');
  });

  it('drops the ? when no parameters are left', () => {
    expect(withQuery('https://x/y?a=1', [])).toBe('https://x/y');
    expect(withQuery('https://x/y?a=1', [kv('', '')])).toBe('https://x/y');
  });

  it('keeps a value typed before its key', () => {
    expect(withQuery('https://x', [kv('', 'v')])).toBe('https://x?=v');
    expect(parseQuery('https://x?=v')).toEqual([kv('', 'v')]);
  });
});

describe('disabled params', () => {
  it('are left out of the URL', () => {
    expect(withQuery('https://x', [kv('a', '1'), kv('b', '2', false), kv('c', '3')])).toBe('https://x?a=1&c=3');
  });

  it('keep their place when the URL changes', () => {
    const previous = [kv('a', '1'), kv('b', '2', false), kv('c', '3')];
    expect(syncParamsFromUrl('https://x?a=9&c=3&d=4', previous)).toEqual([kv('a', '9'), kv('b', '2', false), kv('c', '3'), kv('d', '4')]);
    expect(syncParamsFromUrl('https://x', previous)).toEqual([kv('b', '2', false)]);
  });

  it('merge with the saved params on load', () => {
    expect(syncParamsFromUrl('https://x?a=1', [])).toEqual([kv('a', '1')]);
    expect(syncParamsFromUrl('https://x?a=1', [kv('off', '', false), kv('a', '1')])).toEqual([kv('off', '', false), kv('a', '1')]);
  });
});
