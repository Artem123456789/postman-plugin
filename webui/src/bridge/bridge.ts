import type { ErrorCode, Events, IncomingMessage, MethodName, Methods } from './types';

/** A failed bridge call. `message` is already user-facing (written by Kotlin). */
export class BridgeError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = 'BridgeError';
    this.code = code;
  }
}

/** Sends one JSON message to the backend. */
export interface Transport {
  post(message: string): void;
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** Events whose last payload is replayed to new listeners (the theme arrives before React mounts). */
const STICKY_EVENTS: ReadonlySet<keyof Events> = new Set(['theme']);

/**
 * Request/response correlation and event fan-out over a [Transport].
 * Kotlin answers each `{id, method, params}` with `{id, ok, result | error}` and pushes `{event, payload}`.
 */
export class Bridge {
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners = new Map<keyof Events, Set<(payload: unknown) => void>>();
  private readonly lastPayload = new Map<keyof Events, unknown>();

  constructor(
    private readonly transport: Transport,
    private readonly timeoutMs = 120_000,
  ) {}

  /** `options.timeoutMs` overrides the default timeout (e.g. for sending a slow request). */
  call<M extends MethodName>(
    method: M,
    params: Methods[M]['params'],
    options: { timeoutMs?: number } = {},
  ): Promise<Methods[M]['result']> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new BridgeError('internal', `The IDE did not answer "${method}" in time.`));
      }, options.timeoutMs ?? this.timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      try {
        this.transport.post(JSON.stringify({ id, method, params }));
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new BridgeError('internal', `Could not reach the IDE: ${String(e)}`));
      }
    });
  }

  on<E extends keyof Events>(event: E, listener: (payload: Events[E]) => void): () => void {
    const set = this.listeners.get(event) ?? new Set();
    this.listeners.set(event, set);
    const wrapped = listener as (payload: unknown) => void;
    set.add(wrapped);
    if (STICKY_EVENTS.has(event) && this.lastPayload.has(event)) wrapped(this.lastPayload.get(event));
    return () => {
      set.delete(wrapped);
    };
  }

  /** Handles one raw message from Kotlin. */
  receive(raw: string): void {
    let message: IncomingMessage;
    try {
      message = JSON.parse(raw) as IncomingMessage;
    } catch {
      console.warn('PostmanAgent: unreadable bridge message', raw);
      return;
    }

    if ('event' in message) {
      if (STICKY_EVENTS.has(message.event)) this.lastPayload.set(message.event, message.payload);
      this.listeners.get(message.event)?.forEach((listener) => listener(message.payload));
      return;
    }

    if (message.id === undefined) {
      console.warn('PostmanAgent: bridge error without id', message);
      return;
    }
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    clearTimeout(pending.timer);
    if (message.ok) {
      pending.resolve(message.result);
    } else {
      pending.reject(new BridgeError(message.error.code, message.error.message));
    }
  }
}

declare global {
  interface Window {
    /** Injected by Kotlin (ui/web/PostmanWebPanel.kt) once the page has loaded. */
    postmanBridge?: Transport;
    /** Called by Kotlin with each response or event. */
    __postmanBridgeReceive?: (raw: string) => void;
  }
}

function waitForTransport(timeoutMs: number): Promise<Transport | null> {
  if (window.postmanBridge) return Promise.resolve(window.postmanBridge);
  return new Promise((resolve) => {
    const onReady = () => {
      clearTimeout(timer);
      resolve(window.postmanBridge ?? null);
    };
    const timer = setTimeout(() => {
      window.removeEventListener('postmanbridgeready', onReady);
      resolve(window.postmanBridge ?? null);
    }, timeoutMs);
    window.addEventListener('postmanbridgeready', onReady, { once: true });
  });
}

/**
 * Connects to the IDE. In `npm run dev` outside the IDE, falls back to an in-memory mock backend
 * so the UI can be developed in a normal browser.
 */
export async function connectBridge(): Promise<Bridge> {
  const transport = await waitForTransport(import.meta.env.DEV ? 1500 : 20_000);
  if (transport) {
    const bridge = new Bridge(transport);
    window.__postmanBridgeReceive = (raw) => bridge.receive(raw);
    return bridge;
  }
  if (import.meta.env.DEV) {
    const { createMockBackend } = await import('./mockBackend');
    let bridge: Bridge | null = null;
    const backend = createMockBackend((raw) => bridge?.receive(raw));
    bridge = new Bridge(backend);
    console.info('PostmanAgent: no IDE bridge, using the mock backend');
    return bridge;
  }
  throw new Error('The connection to the IDE could not be established. Try reopening the tool window.');
}
