import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '../api/postman';
import type { EnvironmentNode, KeyValue, Variable, WorkspaceNode } from '../bridge/types';
import { scopeOf, type Scope } from './variables';

/**
 * Environments for the request editors: which one is active in each workspace (remembered in
 * localStorage, like Postman remembers it per workspace), and cached loaders for environment
 * lists, environment variables and collection variables. `invalidate` drops the caches (Refresh,
 * or after an environment was edited) and bumps `version`, so the hooks below fetch again.
 */
export interface Environments {
  version: number;
  activeId: (workspaceId: string) => string | null;
  setActive: (workspaceId: string, environmentId: string | null) => void;
  /** Keys of the active environments, for marking them in the tree. */
  activeKeys: ReadonlySet<string>;
  list: (workspace: WorkspaceNode) => Promise<EnvironmentNode[]>;
  variables: (environment: EnvironmentNode) => Promise<Variable[]>;
  collectionVariables: (collectionId: string) => Promise<KeyValue[]>;
  /** The variable scopes for a request: the active environment, then the collection variables. */
  scopesFor: (workspace: WorkspaceNode | null, collectionId: string | null) => Promise<Scope[]>;
  invalidate: () => void;
}

const STORAGE_KEY = 'postmanagent.activeEnvironments';

function readActive(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeActive(active: Record<string, string>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(active));
  } catch {
    // Storage may be unavailable; the choice just isn't remembered.
  }
}

const EnvironmentsContext = createContext<Environments | null>(null);

/** Caches one promise per key; a failed one is forgotten so the next call retries. */
function cached<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let promise = cache.get(key);
  if (!promise) {
    promise = load();
    cache.set(key, promise);
    promise.catch(() => {
      if (cache.get(key) === promise) cache.delete(key);
    });
  }
  return promise;
}

export function EnvironmentsProvider({ children }: { children: ReactNode }) {
  const [active, setActiveMap] = useState<Record<string, string>>(readActive);
  const [version, setVersion] = useState(0);
  const lists = useRef(new Map<string, Promise<EnvironmentNode[]>>());
  const values = useRef(new Map<string, Promise<Variable[]>>());
  const collectionValues = useRef(new Map<string, Promise<KeyValue[]>>());

  const setActive = useCallback((workspaceId: string, environmentId: string | null) => {
    setActiveMap((current) => {
      const next = { ...current };
      if (environmentId) next[workspaceId] = environmentId;
      else delete next[workspaceId];
      writeActive(next);
      return next;
    });
  }, []);

  const value = useMemo<Environments>(() => {
    const list = (workspace: WorkspaceNode) => cached(lists.current, workspace.id, () => api.listEnvironments(workspace));
    const variables = (environment: EnvironmentNode) =>
      cached(values.current, environment.id, () => api.getEnvironment(environment).then((d) => d.values));
    const collectionVariables = (collectionId: string) =>
      cached(collectionValues.current, collectionId, () => api.collectionVariables(collectionId));

    return {
      version,
      activeId: (workspaceId) => active[workspaceId] ?? null,
      setActive,
      activeKeys: new Set(Object.values(active).map((id) => `environment:${id}`)),
      list,
      variables,
      collectionVariables,
      scopesFor: async (workspace, collectionId) => {
        const scopes: Scope[] = [];
        const activeId = workspace ? active[workspace.id] : undefined;
        if (workspace && activeId) {
          const environment = (await list(workspace)).find((e) => e.id === activeId);
          if (environment) scopes.push(scopeOf(await variables(environment)));
        }
        if (collectionId) {
          // Collection variables are a convenience: a failure to read them must not block sending.
          scopes.push(scopeOf(await collectionVariables(collectionId).catch(() => [])));
        }
        return scopes;
      },
      invalidate: () => {
        lists.current.clear();
        values.current.clear();
        collectionValues.current.clear();
        setVersion((v) => v + 1);
      },
    };
  }, [active, version, setActive]);

  return <EnvironmentsContext.Provider value={value}>{children}</EnvironmentsContext.Provider>;
}

export function useEnvironments(): Environments {
  const context = useContext(EnvironmentsContext);
  if (!context) throw new Error('useEnvironments needs an EnvironmentsProvider');
  return context;
}

/** The environments of `workspace` (null while loading or without a workspace). */
export function useEnvironmentList(workspace: WorkspaceNode | null): EnvironmentNode[] | null {
  const envs = useEnvironments();
  const [list, setList] = useState<EnvironmentNode[] | null>(null);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const workspaceId = workspace?.id;

  useEffect(() => {
    const current = workspaceRef.current;
    if (!current) {
      setList(null);
      return;
    }
    let cancelled = false;
    envs.list(current).then(
      (result) => !cancelled && setList(result),
      () => !cancelled && setList([]),
    );
    return () => {
      cancelled = true;
    };
    // envs.list changes with every provider update; refetch only when the data can have changed.
  }, [workspaceId, envs.version]);

  return list;
}

/** The variable scopes of a request (see `Environments.scopesFor`); null while loading. */
export function useScopes(workspace: WorkspaceNode | null, collectionId: string | null): Scope[] | null {
  const envs = useEnvironments();
  const [scopes, setScopes] = useState<Scope[] | null>(null);
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const activeId = workspace ? envs.activeId(workspace.id) : null;

  useEffect(() => {
    let cancelled = false;
    envs.scopesFor(workspaceRef.current, collectionId).then(
      (result) => !cancelled && setScopes(result),
      () => !cancelled && setScopes([]),
    );
    return () => {
      cancelled = true;
    };
  }, [workspace?.id, collectionId, activeId, envs.version]);

  return scopes;
}
