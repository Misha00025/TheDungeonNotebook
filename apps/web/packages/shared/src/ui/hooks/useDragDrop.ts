import { useCallback, useEffect, useRef, useState } from 'react';
import type { DragEvent, DragEventHandler } from 'react';

export type DragDropTargetHandlers = {
  onDragOver: DragEventHandler<HTMLElement>;
  onDragLeave: DragEventHandler<HTMLElement>;
  onDrop: DragEventHandler<HTMLElement>;
};

export type DragDropPreview<TTarget> = {
  targetId: string;
  target: TTarget;
};

export type UseDragDropOptions<TSource, TTarget> = {
  mimeType?: string;
  effectAllowed?: DataTransfer['effectAllowed'];
  dropEffect?: DataTransfer['dropEffect'];
  enabled?: boolean;
  canDrag?: (source: TSource) => boolean;
  canDrop: (source: TSource, target: TTarget) => boolean;
  onDrop: (source: TSource, target: TTarget) => void;
};

type Session<TSource, TTarget> = {
  token: string;
  source: TSource;
  preview?: DragDropPreview<TTarget>;
  dropped: boolean;
};

export type DragDropTargetId<TTarget> = string | ((event: DragEvent<HTMLElement>, target?: TTarget) => string);

export function useDragDrop<TSource, TTarget>({
  mimeType = 'application/x-tdn-dnd-session',
  effectAllowed = 'move',
  dropEffect = 'move',
  enabled = true,
  canDrag,
  canDrop,
  onDrop,
}: UseDragDropOptions<TSource, TTarget>) {
  const sessionRef = useRef<Session<TSource, TTarget> | undefined>(undefined);
  const previewOwners = useRef(new Map<string, string>());
  const [activeSource, setActiveSource] = useState<TSource | undefined>(undefined);
  const [preview, setPreview] = useState<DragDropPreview<TTarget> | undefined>(undefined);
  const latest = useRef({ mimeType, effectAllowed, dropEffect, enabled, canDrag, canDrop, onDrop });
  latest.current = { mimeType, effectAllowed, dropEffect, enabled, canDrag, canDrop, onDrop };

  const publishPreview = useCallback((next: DragDropPreview<TTarget> | undefined) => {
    const session = sessionRef.current;
    if (session) session.preview = next;
    setPreview(current => {
      if (current?.targetId === next?.targetId) return current;
      return next;
    });
  }, []);

  const clearSession = useCallback((token?: string) => {
    const current = sessionRef.current;
    if (!current || token !== undefined && current.token !== token) return;
    sessionRef.current = undefined;
    previewOwners.current.clear();
    setActiveSource(undefined);
    setPreview(undefined);
  }, []);

  const cancel = useCallback(() => clearSession(), [clearSession]);

  useEffect(() => () => {
    sessionRef.current = undefined;
    previewOwners.current.clear();
  }, []);

  const sourceHandlers = useCallback((source: TSource) => ({
    onDragStart: (event: DragEvent<HTMLElement>) => {
      if (event.defaultPrevented) return;
      const options = latest.current;
      if (!options.enabled || options.canDrag && !options.canDrag(source)) {
        event.preventDefault();
        return;
      }
      cancel();
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      event.dataTransfer.setData(options.mimeType, token);
      event.dataTransfer.effectAllowed = options.effectAllowed;
      sessionRef.current = { token, source, dropped: false };
      setActiveSource(source);
      setPreview(undefined);
      event.stopPropagation();
    },
    onDragEnd: (event: DragEvent<HTMLElement>) => {
      if (!Object.is(sessionRef.current?.source, source)) return;
      cancel();
      event.stopPropagation();
    },
  }), [cancel]);

  const targetHandlers = useCallback((
    targetId: DragDropTargetId<TTarget>,
    resolveTarget: (event: DragEvent<HTMLElement>) => TTarget | undefined,
    scopeId = typeof targetId === 'string' ? targetId : undefined,
  ): DragDropTargetHandlers => {
    const resolveId = (event: DragEvent<HTMLElement>, target?: TTarget) =>
      typeof targetId === 'string' ? targetId : targetId(event, target);

    return {
      onDragOver: event => {
        const session = sessionRef.current;
        if (
          !session
          || session.dropped
          || !Array.from(event.dataTransfer.types).includes(latest.current.mimeType)
        ) return;
        const target = resolveTarget(event);
        if (target === undefined || !latest.current.enabled || !latest.current.canDrop(session.source, target)) {
          const currentId = scopeId ? previewOwners.current.get(scopeId) : resolveId(event, target);
          if (currentId && currentId === session.preview?.targetId) publishPreview(undefined);
          if (scopeId) previewOwners.current.delete(scopeId);
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = latest.current.dropEffect;
        const id = resolveId(event, target);
        if (scopeId) previewOwners.current.set(scopeId, id);
        if (session.preview?.targetId !== id) publishPreview({ targetId: id, target });
      },
      onDragLeave: event => {
        const related = event.relatedTarget;
        if (related instanceof Node && event.currentTarget.contains(related)) return;
        const session = sessionRef.current;
        if (!session?.preview) return;
        const ownerId = scopeId ? previewOwners.current.get(scopeId) : resolveId(event, resolveTarget(event));
        if (ownerId === session.preview.targetId) publishPreview(undefined);
        if (scopeId) previewOwners.current.delete(scopeId);
      },
      onDrop: event => {
        const session = sessionRef.current;
        if (
          !session
          || session.dropped
          || !Array.from(event.dataTransfer.types).includes(latest.current.mimeType)
          || event.dataTransfer.getData(latest.current.mimeType) !== session.token
        ) return;
        const target = resolveTarget(event);
        if (target === undefined || !latest.current.enabled || !latest.current.canDrop(session.source, target)) {
          const id = scopeId ? previewOwners.current.get(scopeId) : resolveId(event, target);
          if (id && id === session.preview?.targetId) publishPreview(undefined);
          if (scopeId) previewOwners.current.delete(scopeId);
          return;
        }
        session.dropped = true;
        event.preventDefault();
        event.stopPropagation();
        try {
          latest.current.onDrop(session.source, target);
        } finally {
          clearSession(session.token);
        }
      },
    };
  }, [clearSession, publishPreview]);

  return { activeSource, preview, sourceHandlers, targetHandlers, cancel };
}
