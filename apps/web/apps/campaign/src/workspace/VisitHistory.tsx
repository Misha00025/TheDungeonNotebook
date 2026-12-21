import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type VisitHistory = { groupIds: number[] };
type VisitContextValue = VisitHistory & { visitGroup: (groupId: number) => void };
type LoadedHistory = { history: VisitHistory; migration?: VisitHistory; malformed: boolean };

const emptyHistory = (): VisitHistory => ({ groupIds: [] });
const validGroupId = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;

export const visitHistoryStorageKey = (sessionKey: string) => `tdn.campaign.visits.v1:${sessionKey}`;
const ownerStorageKey = 'tdn.campaign.visits.legacy-owner';
const legacyGroupStorageKey = 'lastVisitedGroupId';

const normalize = (value: unknown): VisitHistory => {
  if (!value || typeof value !== 'object') return emptyHistory();
  const record = value as Record<string, unknown>;
  const ids = Array.isArray(record.groupIds)
    ? record.groupIds.filter(validGroupId)
    : validGroupId(record.lastVisitedGroupId) ? [record.lastVisitedGroupId] : [];
  return { groupIds: [...new Set(ids)].slice(0, 5) };
};

const parseLegacy = (storage: Storage): VisitHistory | undefined => {
  const read = (key: string) => {
    try {
      const raw = storage.getItem(key);
      return raw === null ? undefined : JSON.parse(raw);
    } catch {
      return undefined;
    }
  };
  const rawGroupId = read(legacyGroupStorageKey);
  const groupId = validGroupId(rawGroupId) ? rawGroupId
    : typeof rawGroupId === 'string' && /^-?\d+$/.test(rawGroupId) ? Number(rawGroupId) : undefined;
  const legacy = normalize({ groupIds: groupId === undefined ? [] : [groupId] });
  return legacy.groupIds.length ? legacy : undefined;
};

const readHistory = (sessionKey: string): LoadedHistory => {
  const fallback = emptyHistory();
  if (sessionKey === 'null') return { history: fallback, malformed: false };
  try {
    const storage = window.localStorage;
    const scopedRaw = storage.getItem(visitHistoryStorageKey(sessionKey));
    if (scopedRaw !== null) {
      try { return { history: normalize(JSON.parse(scopedRaw)), malformed: false }; }
      catch { return { history: fallback, malformed: true }; }
    }
    let owner: string | null;
    try { owner = storage.getItem(ownerStorageKey); } catch { return { history: fallback, malformed: false }; }
    if (owner !== null && owner !== sessionKey) return { history: fallback, malformed: false };
    const migration = parseLegacy(storage);
    return { history: migration ?? fallback, migration, malformed: false };
  } catch {
    return { history: fallback, malformed: false };
  }
};

const VisitHistoryContext = createContext<VisitContextValue | null>(null);

export const VisitHistoryProvider: React.FC<React.PropsWithChildren<{ sessionKey: string }>> = ({ sessionKey, children }) => {
  const [loaded] = useState(() => readHistory(sessionKey));
  const [history, setHistory] = useState(loaded.history);
  const historyRef = useRef(loaded.history);
  const visited = useRef(false);
  const migrationResolved = useRef(false);
  const visitGroup = useCallback((groupId: number) => {
    if (!validGroupId(groupId)) return;
    visited.current = true;
    const current = historyRef.current;
    const next = { groupIds: [groupId, ...current.groupIds.filter(id => id !== groupId)].slice(0, 5) };
    if (current.groupIds.every((id, index) => id === next.groupIds[index]) && current.groupIds.length === next.groupIds.length) return;
    historyRef.current = next;
    setHistory(next);
  }, []);
  useEffect(() => {
    if (sessionKey === 'null') return;
    let storage: Storage;
    try { storage = window.localStorage; } catch { return; }
    if (loaded.migration && !migrationResolved.current) {
      let owner: string | null;
      try { owner = storage.getItem(ownerStorageKey); } catch { return; }
      if (owner !== null && owner !== sessionKey) {
        migrationResolved.current = true;
        const empty = emptyHistory();
        historyRef.current = empty;
        setHistory(empty);
        return;
      }
      try {
        storage.setItem(visitHistoryStorageKey(sessionKey), JSON.stringify(historyRef.current));
      } catch { return; }
      migrationResolved.current = true;
      try { storage.setItem(ownerStorageKey, sessionKey); } catch {}
      return;
    }
    if (loaded.malformed && !visited.current) return;
    try { storage.setItem(visitHistoryStorageKey(sessionKey), JSON.stringify(historyRef.current)); } catch {}
  }, [history, loaded, sessionKey]);
  const value = useMemo(() => ({ ...history, visitGroup }), [history, visitGroup]);
  return <VisitHistoryContext.Provider value={value}>{children}</VisitHistoryContext.Provider>;
};

export const useVisitHistory = () => {
  const value = useContext(VisitHistoryContext);
  if (!value) throw new Error('useVisitHistory requires VisitHistoryProvider');
  return value;
};
