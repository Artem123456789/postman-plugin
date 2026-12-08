import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bridge, BridgeError, type Transport } from './bridge';

function setup(timeoutMs?: number) {
  const sent: { id: number; method: string; params: unknown }[] = [];
  const transport: Transport = { post: (message) => sent.push(JSON.parse(message)) };
  const bridge = new Bridge(transport, timeoutMs);
  return { bridge, sent };
}

describe('Bridge', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends calls with increasing ids and resolves them by id', async () => {
    const { bridge, sent } = setup();

    const first = bridge.call('workspaces.list', {});
    const second = bridge.call('workspaces.create', { name: 'New' });

    expect(sent).toEqual([
      { id: 1, method: 'workspaces.list', params: {} },
      { id: 2, method: 'workspaces.create', params: { name: 'New' } },
    ]);

    // Answers may come out of order.
    bridge.receive(JSON.stringify({ id: 2, ok: true, result: { kind: 'workspace', id: 'w9', name: 'New', type: null, key: 'workspace:w9' } }));
    bridge.receive(JSON.stringify({ id: 1, ok: true, result: [] }));

    await expect(first).resolves.toEqual([]);
    await expect(second).resolves.toMatchObject({ id: 'w9' });
  });

  it('rejects with a BridgeError carrying the code and message', async () => {
    const { bridge } = setup();
    const call = bridge.call('auth.connect', { apiKey: 'bad' });

    bridge.receive(JSON.stringify({ id: 1, ok: false, error: { code: 'unauthorized', message: 'Key rejected' } }));

    const error = await call.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeError);
    expect(error).toMatchObject({ code: 'unauthorized', message: 'Key rejected' });
  });

  it('ignores replies to unknown ids and unreadable messages', async () => {
    const { bridge } = setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const call = bridge.call('auth.logout', {});

    bridge.receive(JSON.stringify({ id: 42, ok: true, result: 'nope' }));
    bridge.receive('not json');
    bridge.receive(JSON.stringify({ id: 1, ok: true, result: null }));

    await expect(call).resolves.toBeNull();
    warn.mockRestore();
  });

  it('delivers events to listeners until they unsubscribe', () => {
    const { bridge } = setup();
    const listener = vi.fn();
    const off = bridge.on('auth', listener);

    bridge.receive(JSON.stringify({ event: 'auth', payload: { loggedIn: false, reason: 'revoked' } }));
    off();
    bridge.receive(JSON.stringify({ event: 'auth', payload: { loggedIn: false, reason: null } }));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ loggedIn: false, reason: 'revoked' });
  });

  it('replays the last theme to late listeners, but not auth events', () => {
    const { bridge } = setup();
    const theme = { dark: true, vars: { '--ide-bg': '#000000' } };
    bridge.receive(JSON.stringify({ event: 'theme', payload: theme }));
    bridge.receive(JSON.stringify({ event: 'auth', payload: { loggedIn: false, reason: null } }));

    const onTheme = vi.fn();
    const onAuth = vi.fn();
    bridge.on('theme', onTheme);
    bridge.on('auth', onAuth);

    expect(onTheme).toHaveBeenCalledWith(theme);
    expect(onAuth).not.toHaveBeenCalled();
  });

  it('times out calls the IDE never answers', async () => {
    vi.useFakeTimers();
    const { bridge } = setup(1000);
    const call = bridge.call('workspaces.list', {});
    const result = call.catch((e: unknown) => e);

    vi.advanceTimersByTime(1001);

    expect(await result).toMatchObject({ code: 'internal' });
  });

  it('rejects when the transport throws', async () => {
    const bridge = new Bridge({ post: () => { throw new Error('gone'); } });

    await expect(bridge.call('auth.logout', {})).rejects.toMatchObject({ code: 'internal' });
  });
});
