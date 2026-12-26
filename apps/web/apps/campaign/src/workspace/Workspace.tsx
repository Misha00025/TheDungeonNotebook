import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPath, UNSAFE_NavigationContext, UNSAFE_RouteContext, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import type { To } from 'react-router-dom';
import { useAuth } from '@tdn/shared';
import type { AuthenticatedRequest } from '@tdn/shared';
import type { HubNavigationGuard } from '@tdn/shared';
import { createCampaignApi } from './api';
import { VisitHistoryProvider } from './VisitHistory';
import { useConfirmation } from './useConfirmation';
import { requestGuardedPageExit } from './CampaignPageExit';

type WorkspaceValue = { api: ReturnType<typeof createCampaignApi>; mountPath: string; path: (relative?: string) => string; navigate: ReturnType<typeof useNavigate>; sessionKey: string };
const Context = createContext<WorkspaceValue | null>(null);
export const WorkspaceProvider: React.FC<React.PropsWithChildren<{ mountPath?: string }>> = ({ children, mountPath }) => {
  const auth = useAuth();
  const routeContext = useContext(UNSAFE_RouteContext);
  const navigate = useNavigate();
  const sessionKey = String(auth.userId);
  const matchedRoute = routeContext.matches[routeContext.matches.length - 1];
  const matchedBase = matchedRoute?.pathnameBase ?? '/';
  const base = (mountPath ?? matchedBase).replace(/\/$/, '') || '/';
  const api = useMemo(() => createCampaignApi(auth.request as AuthenticatedRequest), [auth.request]);
  const path = useCallback((relative = '') => {
    const result = `${base === '/' ? '' : base}${relative.startsWith('/') ? relative : relative ? `/${relative}` : ''}`;
    return result.replace(/\/$/, '') || '/';
  }, [base]);
  const value = useMemo(() => ({ api, mountPath: base, path, navigate, sessionKey }), [api, base, path, navigate, sessionKey]);
  return <Context.Provider value={value}><VisitHistoryProvider key={sessionKey} sessionKey={sessionKey}>{children}</VisitHistoryProvider></Context.Provider>;
};
export const useWorkspace = () => {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkspace requires WorkspaceProvider');
  return value;
};

type NavigationCall = (this: unknown, to: To, state?: unknown, options?: unknown) => void;
type NavigatorLike = { push: NavigationCall; replace: NavigationCall };
type NavigationRequest = (target: string, resume: () => boolean, cancel: () => void, release: () => void) => void;
type NavigationGuard = {
  dirty: React.MutableRefObject<boolean>;
  currentPath: React.MutableRefObject<string>;
  confirmedPath: React.MutableRefObject<string | null>;
  bypassPath: React.MutableRefObject<string | null>;
  pendingTransition: React.MutableRefObject<boolean>;
  requestRef: React.MutableRefObject<NavigationRequest>;
};
type NavigatorPatch = {
  guards: Set<NavigationGuard>;
  originalPush: NavigationCall;
  originalReplace: NavigationCall;
  wrappedPush: NavigationCall;
  wrappedReplace: NavigationCall;
  pendingTransition: object | null;
};
const navigatorPatches = new WeakMap<object, NavigatorPatch>();
const toPath = (to: To) => typeof to === 'string' ? to : createPath(to);
const patchNavigator = (navigator: object, guard: NavigationGuard) => {
  let patch = navigatorPatches.get(navigator);
  if (!patch) {
    const mutable = navigator as unknown as NavigatorLike;
    const originalPush = mutable.push;
    const originalReplace = mutable.replace;
    const guards = new Set<NavigationGuard>();
    const state: NavigatorPatch = {
      guards,
      originalPush,
      originalReplace,
      wrappedPush: undefined as unknown as NavigationCall,
      wrappedReplace: undefined as unknown as NavigationCall,
      pendingTransition: null,
    };
    const dispatch = (original: NavigationCall, receiver: unknown, to: To, historyState?: unknown, options?: unknown) => {
      const target = toPath(to);
      const bypass = Array.from(guards).find(item => item.bypassPath.current === target);
      if (bypass) {
        bypass.bypassPath.current = null;
        original.call(receiver, to, historyState, options);
        return;
      }
      if (state.pendingTransition || Array.from(guards).some(item => item.pendingTransition.current)) return;
      const active = Array.from(guards).filter(item => item.dirty.current && item.currentPath.current !== target);
      if (!active.length) {
        original.call(receiver, to, historyState, options);
        return;
      }
      const transition = {};
      state.pendingTransition = transition;
      const resume = () => {
        if (state.pendingTransition !== transition) return false;
        state.pendingTransition = null;
        for (const item of guards) item.confirmedPath.current = target;
        original.call(receiver, to, historyState, options);
        return true;
      };
      const cancel = () => {
        if (state.pendingTransition === transition) state.pendingTransition = null;
      };
      try {
          active[0].requestRef.current(target, resume, cancel, cancel);
      } catch (error) {
        cancel();
        throw error;
      }
    };
    state.wrappedPush = function (this: unknown, to, historyState, options) {
      dispatch(originalPush, this, to, historyState, options);
    };
    state.wrappedReplace = function (this: unknown, to, historyState, options) {
      dispatch(originalReplace, this, to, historyState, options);
    };
    mutable.push = state.wrappedPush;
    mutable.replace = state.wrappedReplace;
    patch = state;
    navigatorPatches.set(navigator, patch);
  }
  patch.guards.add(guard);
  return () => {
    patch?.guards.delete(guard);
    if (patch && patch.guards.size === 0) {
      const mutable = navigator as unknown as NavigatorLike;
      if (mutable.push === patch.wrappedPush) mutable.push = patch.originalPush;
      if (mutable.replace === patch.wrappedReplace) mutable.replace = patch.originalReplace;
      navigatorPatches.delete(navigator);
    }
  };
};

type DirtyValue = {
  setDirty: (owner: string, dirty: boolean) => void;
  unregister: (owner: string) => void;
  setScopedDirty: (scope: string, owner: string, dirty: boolean) => void;
  unregisterScoped: (scope: string, owner: string) => void;
  isScopeDirty: (scope: string) => boolean;
  scopeRevision: Record<string, Record<string, boolean>>;
  isDirty: boolean;
  confirmedPath: React.MutableRefObject<string | null>;
  bypassPath: React.MutableRefObject<string | null>;
  accepted: Location;
};
const DirtyContext = createContext<DirtyValue | null>(null);
type DirtyScopeSegments = readonly string[];
const DirtyScopeContext = createContext<DirtyScopeSegments | undefined>(undefined);
const localDirtyScopeSegments = (scope: string | DirtyScopeSegments): DirtyScopeSegments =>
  typeof scope === 'string' ? ['@legacy', scope] : scope;
const resolveDirtyScope = (parent: DirtyScopeSegments | undefined, scope: string | DirtyScopeSegments): DirtyScopeSegments =>
  [...(parent ?? []), ...localDirtyScopeSegments(scope)];
const serializeDirtyScope = (scope: DirtyScopeSegments) => JSON.stringify(scope);
const parseDirtyScope = (scope: string): DirtyScopeSegments | undefined => {
  try {
    const parsed: unknown = JSON.parse(scope);
    return Array.isArray(parsed) && parsed.every(segment => typeof segment === 'string') ? parsed : undefined;
  } catch {
    return undefined;
  }
};
export const DirtyProvider: React.FC<React.PropsWithChildren<{ onNavigationGuardChange?: (guard: HubNavigationGuard | null) => void }>> = ({ children, onNavigationGuardChange }) => {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const confirmation = useConfirmation();
  const [owners, setOwners] = useState<Record<string, boolean>>({});
  const ownersRef = useRef(owners);
  ownersRef.current = owners;
  const [scopedOwners, setScopedOwners] = useState<Record<string, Record<string, boolean>>>({});
  const scopedOwnersRef = useRef(scopedOwners);
  scopedOwnersRef.current = scopedOwners;
  const dirtyRef = useRef(false);
  dirtyRef.current = Object.values(owners).some(Boolean);
  const confirmedPath = useRef<string | null>(null);
  const bypassPath = useRef<string | null>(null);
  const pendingTransition = useRef(false);
  const currentPath = useRef(createPath(location));
  currentPath.current = createPath(location);
  const locationRef = useRef(location);
  locationRef.current = location;
  const [accepted, setAccepted] = useState(location);
  const acceptedRef = useRef(accepted);
  acceptedRef.current = accepted;
  const hostCallbackRef = useRef<((guard: HubNavigationGuard | null) => void) | undefined>(onNavigationGuardChange);
  hostCallbackRef.current = onNavigationGuardChange;
  const localPopRef = useRef<{ key: string; token: object } | undefined>(undefined);
  const pendingRequestRef = useRef<{ token: object; originKey: string } | undefined>(undefined);
  const replacingPendingRef = useRef(false);
  const setDirty = useCallback((owner: string, dirty: boolean) => {
    const current = ownersRef.current;
    if (current[owner] === dirty) return;
    const next = { ...current, [owner]: dirty };
    ownersRef.current = next;
    dirtyRef.current = Object.values(next).some(Boolean);
    setOwners(next);
  }, []);
  const unregister = useCallback((owner: string) => {
    const current = ownersRef.current;
    if (!Object.prototype.hasOwnProperty.call(current, owner)) return;
    const next = Object.fromEntries(Object.entries(current).filter(([key]) => key !== owner));
    ownersRef.current = next;
    dirtyRef.current = Object.values(next).some(Boolean);
    setOwners(next);
  }, []);
  const scopedOwnerKey = (scope: string, owner: string) => `@scope:${scope}:${owner}`;
  const setScopedDirty = useCallback((scope: string, owner: string, dirty: boolean) => {
    const current = scopedOwnersRef.current;
    if (current[scope]?.[owner] === dirty) return;
    const nextScope = { ...(current[scope] ?? {}), [owner]: dirty };
    const next = { ...current, [scope]: nextScope };
    scopedOwnersRef.current = next;
    setScopedOwners(next);
    setDirty(scopedOwnerKey(scope, owner), dirty);
  }, [setDirty]);
  const unregisterScoped = useCallback((scope: string, owner: string) => {
    unregister(scopedOwnerKey(scope, owner));
    const current = scopedOwnersRef.current;
    if (!current[scope] || !Object.prototype.hasOwnProperty.call(current[scope], owner)) return;
    const nextScope = Object.fromEntries(Object.entries(current[scope]).filter(([key]) => key !== owner));
    const next = { ...current };
    if (Object.keys(nextScope).length) next[scope] = nextScope;
    else delete next[scope];
    scopedOwnersRef.current = next;
    setScopedOwners(next);
  }, [unregister]);
   const isScopeDirty = useCallback((scope: string) => {
     const prefix = parseDirtyScope(scope);
     if (!prefix) return false;
     return Object.entries(scopedOwnersRef.current).some(([candidateKey, scoped]) => {
       const candidate = parseDirtyScope(candidateKey);
       return Boolean(candidate
         && candidate.length >= prefix.length
         && prefix.every((segment, index) => candidate[index] === segment)
         && Object.values(scoped).some(Boolean));
     });
   }, []);
  const isDirty = Object.values(owners).some(Boolean);
  const request = useCallback((resume: () => boolean, cancel: () => void, replacePending = false, release: () => void = cancel) => {
    if (pendingRequestRef.current) {
      if (!replacePending) return;
      replacingPendingRef.current = true;
      try {
        confirmation.cancel();
      } finally {
        replacingPendingRef.current = false;
      }
    }
    const token = {};
    const originKey = locationRef.current.key;
    pendingRequestRef.current = { token, originKey };
    pendingTransition.current = true;
    void requestGuardedPageExit(confirmation, {
      isCurrent: () => pendingRequestRef.current?.token === token && locationRef.current.key === originKey,
      isDirty: () => dirtyRef.current,
      leave: () => {
        if (pendingRequestRef.current?.token !== token || locationRef.current.key !== originKey) return false;
        if (!resume()) return false;
        pendingRequestRef.current = undefined;
        pendingTransition.current = false;
        return true;
      },
      decision: {
        title: 'Покинуть страницу?',
        message: 'Есть несохранённые изменения. Покинуть страницу?',
        confirmLabel: 'Покинуть страницу',
      },
      onStay: () => {
        if (pendingRequestRef.current?.token !== token) return;
        pendingRequestRef.current = undefined;
        pendingTransition.current = false;
        cancel();
      },
      onInvalidate: () => {
        if (pendingRequestRef.current?.token !== token) return;
        pendingRequestRef.current = undefined;
        pendingTransition.current = false;
        release();
      },
    });
  }, [confirmation.cancel, confirmation.confirm, confirmation.hasPending, confirmation.invalidate]);
  const requestRef = useRef<NavigationRequest>((_target, _resume, _cancel, _release) => {});
  requestRef.current = (_target, resume, cancel, release) => {
    request(resume, cancel, false, release);
  };
  const guard = useMemo(() => ({ dirty: dirtyRef, currentPath, confirmedPath, bypassPath, pendingTransition, requestRef }), []);
  const hostGuard = useMemo<HubNavigationGuard>(() => ({
    shouldBlock: () => dirtyRef.current,
    request: (resume, cancel) => {
      const originKey = locationRef.current.key;
      request(() => {
        resume();
        return true;
      }, () => {
        if (!replacingPendingRef.current && locationRef.current.key === originKey) bypassPath.current = currentPath.current;
        cancel();
      }, true);
    },
  }), [request]);
  useLayoutEffect(() => patchNavigator(navigator, guard), [navigator, guard]);
  useLayoutEffect(() => {
    const callback = hostCallbackRef.current;
    if (!callback) return;
    callback(hostGuard);
    return () => callback(null);
  }, [hostGuard, onNavigationGuardChange]);
  useLayoutEffect(() => {
    const currentPathValue = `${location.pathname}${location.search}${location.hash}`;
    const acceptedPath = `${acceptedRef.current.pathname}${acceptedRef.current.search}${acceptedRef.current.hash}`;
    if (pendingRequestRef.current && pendingRequestRef.current.originKey !== location.key) confirmation.invalidate();
    const pendingPop = localPopRef.current;
    if (pendingPop && pendingPop.key !== location.key) {
      localPopRef.current = undefined;
      confirmation.invalidate();
    }
    const bypass = bypassPath.current;
    if (bypass === currentPathValue) {
      bypassPath.current = null;
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    if (currentPathValue === acceptedPath) {
      if (confirmedPath.current === currentPathValue) confirmedPath.current = null;
      if (location.key !== acceptedRef.current.key) {
        acceptedRef.current = location;
        setAccepted(location);
      }
      return;
    }
    if (confirmedPath.current === currentPathValue) {
      confirmedPath.current = null;
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    if (hostCallbackRef.current || navigationType !== 'POP' || !dirtyRef.current) {
      if (!dirtyRef.current && localPopRef.current) {
        localPopRef.current = undefined;
        confirmation.invalidate();
      }
      acceptedRef.current = location;
      setAccepted(location);
      return;
    }
    if (localPopRef.current?.key === location.key || pendingTransition.current) return;
    const target = location;
    const acceptedLocation = acceptedRef.current;
    const token = {};
    localPopRef.current = { key: target.key, token };
    request(() => {
      if (localPopRef.current?.token !== token || locationRef.current.key !== target.key) return false;
      localPopRef.current = undefined;
      confirmedPath.current = currentPathValue;
      acceptedRef.current = target;
      setAccepted(target);
      return true;
    }, () => {
      if (localPopRef.current?.token !== token) return;
      localPopRef.current = undefined;
      if (locationRef.current.key !== target.key) return;
      const rollbackPath = `${acceptedLocation.pathname}${acceptedLocation.search}${acceptedLocation.hash}`;
      bypassPath.current = rollbackPath;
      navigate(rollbackPath, { replace: true });
    }, false, () => {
      if (localPopRef.current?.token === token) localPopRef.current = undefined;
    });
  }, [location, accepted, navigationType, isDirty, confirmation.hasPending, confirmation.invalidate, navigate, request]);
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => { if (dirtyRef.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);
  const value = useMemo(() => ({ setDirty, unregister, setScopedDirty, unregisterScoped, isScopeDirty, scopeRevision: scopedOwners, isDirty, confirmedPath, bypassPath, accepted }), [setDirty, unregister, setScopedDirty, unregisterScoped, isScopeDirty, scopedOwners, isDirty, accepted]);
  return <DirtyContext.Provider value={value}>{children}{confirmation.dialog}</DirtyContext.Provider>;
};
export const useDirtyState = () => useContext(DirtyContext)?.isDirty ?? false;
export const useAcceptedLocation = () => {
  const location = useLocation();
  const dirtyContext = useContext(DirtyContext);
  return dirtyContext?.accepted ?? location;
};
export const useDirtyDraft = (owner: string, dirty: boolean) => {
  const context = useContext(DirtyContext);
  const scope = useContext(DirtyScopeContext);
  const scopedKey = scope ? serializeDirtyScope(scope) : undefined;
  const setDirty = context?.setDirty;
  const unregister = context?.unregister;
  const setScopedDirty = context?.setScopedDirty;
  const unregisterScoped = context?.unregisterScoped;
  useEffect(() => {
    if (scopedKey) setScopedDirty?.(scopedKey, owner, dirty);
    else setDirty?.(owner, dirty);
  }, [scopedKey, setScopedDirty, setDirty, owner, dirty]);
  useEffect(() => () => {
    if (scopedKey) unregisterScoped?.(scopedKey, owner);
    else unregister?.(owner);
  }, [scopedKey, unregisterScoped, unregister, owner]);
  return useCallback(() => {
    if (scopedKey) setScopedDirty?.(scopedKey, owner, false);
    else setDirty?.(owner, false);
  }, [scopedKey, setScopedDirty, setDirty, owner]);
};

export const DirtyScopeProvider: React.FC<React.PropsWithChildren<{ scope: string | DirtyScopeSegments }>> = ({ scope, children }) => {
  const parent = useContext(DirtyScopeContext);
  const localKey = serializeDirtyScope(localDirtyScopeSegments(scope));
  const localSegments = useMemo(
    () => localDirtyScopeSegments(scope),
    [localKey],
  );
  const resolvedScope = useMemo(
    () => [...(parent ?? []), ...localSegments],
    [parent, localSegments],
  );
  return <DirtyScopeContext.Provider value={resolvedScope}>{children}</DirtyScopeContext.Provider>;
};

export const useDirtyScope = (scope: string | DirtyScopeSegments) => {
  const context = useContext(DirtyContext);
  const parent = useContext(DirtyScopeContext);
  const resolvedKey = serializeDirtyScope(resolveDirtyScope(parent, scope));
  return useCallback(
    () => context?.isScopeDirty(resolvedKey) ?? false,
    [context?.isScopeDirty, context?.scopeRevision, resolvedKey],
  );
};

export const useDirtyScopeLookup = (
  scopeForId: (id: string) => string | DirtyScopeSegments,
) => {
  const context = useContext(DirtyContext);
  const parent = useContext(DirtyScopeContext);
  return useCallback((id: string) => {
    const resolvedKey = serializeDirtyScope(resolveDirtyScope(parent, scopeForId(id)));
    return context?.isScopeDirty(resolvedKey) ?? false;
  }, [context?.isScopeDirty, context?.scopeRevision, parent, scopeForId]);
};
