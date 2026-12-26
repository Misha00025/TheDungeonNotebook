import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent, RefCallback } from 'react';

export type RecordMoveTarget = {
  readonly key: string;
  readonly label: string;
};

export type RecordMoveModel = {
  readonly rows: readonly {
    readonly key: string;
    readonly handleLabel: string;
    readonly positionLabel?: string;
    readonly targets: readonly RecordMoveTarget[];
    readonly previousKey?: string;
    readonly nextKey?: string;
  }[];
  readonly disabled?: boolean;
  readonly move: (sourceKey: string, targetKey: string) => void;
};

type ActiveMove = { readonly sourceKey: string; readonly method: 'drag' | 'choose' };

export type RecordMoveHandleProps = {
  readonly ref: RefCallback<HTMLButtonElement>;
  readonly disabled: boolean;
  readonly draggable: boolean;
  readonly onClick: () => void;
  readonly onDragStart: (event: DragEvent<HTMLButtonElement>) => void;
  readonly onDragEnd: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

export type RecordMoveTargetProps = {
  readonly onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => void;
  readonly onDragEnter: (event: DragEvent<HTMLTableRowElement>) => void;
  readonly onDragOver: (event: DragEvent<HTMLTableRowElement>) => void;
  readonly onDragLeave: () => void;
  readonly onDrop: (event: DragEvent<HTMLTableRowElement>) => void;
};

export type RecordMove = {
  readonly activeSourceKey?: string;
  readonly choosingSourceKey?: string;
  readonly hoverTargetKey?: string;
  readonly instruction?: string;
  readonly getHandleProps: (sourceKey: string) => RecordMoveHandleProps;
  readonly getTargetProps: (targetKey: string) => RecordMoveTargetProps;
  readonly canChooseTarget: (targetKey: string) => boolean;
  readonly chooseTarget: (targetKey: string) => void;
  readonly beginChoosing: (sourceKey: string) => void;
  readonly cancel: () => void;
};

export function useRecordMove(model: RecordMoveModel): RecordMove {
  const instanceId = useId();
  const dataType = `application/x-tdn-record-move-${instanceId}`;
  const modelRef = useRef(model);
  modelRef.current = model;
  const [active, setActive] = useState<ActiveMove>();
  const [hoverTargetKey, setHoverTargetKey] = useState<string>();
  const activeRef = useRef(active);
  activeRef.current = active;
  const handles = useRef(new Map<string, HTMLButtonElement>());
  const focusAfterMove = useRef<string | undefined>(undefined);

  const setCurrentActive = useCallback((next?: ActiveMove) => {
    activeRef.current = next;
    setActive(next);
    if (!next) setHoverTargetKey(undefined);
  }, []);

  const focusHandle = useCallback((key: string) => handles.current.get(key)?.focus(), []);

  useLayoutEffect(() => {
    if (model.disabled || (active && !model.rows.some(row => row.key === active.sourceKey))) {
      setCurrentActive(undefined);
    }
    const key = focusAfterMove.current;
    if (key) {
      focusAfterMove.current = undefined;
      focusHandle(key);
    }
  }, [active, focusHandle, model, setCurrentActive]);

  const canDrop = useCallback((sourceKey: string, targetKey: string) => {
    const current = modelRef.current;
    const source = current.rows.find(row => row.key === sourceKey);
    return !current.disabled
      && source !== undefined
      && source.targets.some(target => target.key === targetKey);
  }, []);

  const drop = useCallback((sourceKey: string, targetKey: string) => {
    if (!canDrop(sourceKey, targetKey)) return;
    focusAfterMove.current = sourceKey;
    setCurrentActive(undefined);
    modelRef.current.move(sourceKey, targetKey);
  }, [canDrop, setCurrentActive]);

  const beginChoosing = useCallback((sourceKey: string) => {
    const current = modelRef.current;
    if (!current.disabled && current.rows.some(row => row.key === sourceKey && row.targets.length > 0)) {
      setCurrentActive({ sourceKey, method: 'choose' });
    }
  }, [setCurrentActive]);

  const cancel = useCallback(() => {
    const sourceKey = activeRef.current?.sourceKey;
    setCurrentActive(undefined);
    if (sourceKey) focusHandle(sourceKey);
  }, [focusHandle, setCurrentActive]);

  const getHandleProps = useCallback((sourceKey: string): RecordMoveHandleProps => ({
    ref: element => {
      if (element) handles.current.set(sourceKey, element);
      else handles.current.delete(sourceKey);
    },
    disabled: modelRef.current.disabled === true
      || !modelRef.current.rows.some(row => row.key === sourceKey && row.targets.length > 0),
    draggable: !modelRef.current.disabled
      && modelRef.current.rows.some(row => row.key === sourceKey && row.targets.length > 0),
    onClick: () => beginChoosing(sourceKey),
    onDragStart: event => {
      if (modelRef.current.disabled
        || !modelRef.current.rows.some(row => row.key === sourceKey && row.targets.length > 0)) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData(dataType, instanceId);
      event.dataTransfer.effectAllowed = 'move';
      setCurrentActive({ sourceKey, method: 'drag' });
    },
    onDragEnd: () => {
      if (activeRef.current?.method === 'drag') setCurrentActive(undefined);
    },
    onKeyDown: event => {
      if (event.key === 'Escape' && activeRef.current?.sourceKey === sourceKey) {
        event.preventDefault();
        cancel();
        return;
      }
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        beginChoosing(sourceKey);
        return;
      }
      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown')
        && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const row = modelRef.current.rows.find(item => item.key === sourceKey);
        const targetKey = event.key === 'ArrowUp' ? row?.previousKey : row?.nextKey;
        if (targetKey && row?.targets.some(target => target.key === targetKey)) {
          event.preventDefault();
          drop(sourceKey, targetKey);
        }
      }
    },
  }), [beginChoosing, cancel, dataType, drop, instanceId, setCurrentActive]);

  const getTargetProps = useCallback((targetKey: string): RecordMoveTargetProps => ({
    onKeyDown: event => {
      if (event.key === 'Escape' && activeRef.current?.method === 'choose') {
        event.preventDefault();
        cancel();
      }
    },
    onDragEnter: event => {
      const current = activeRef.current;
      if (current?.method === 'drag' && canDrop(current.sourceKey, targetKey)) {
        event.preventDefault();
        setHoverTargetKey(targetKey);
      }
    },
    onDragOver: event => {
      const current = activeRef.current;
      if (current?.method === 'drag' && canDrop(current.sourceKey, targetKey)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setHoverTargetKey(targetKey);
      }
    },
    onDragLeave: () => setHoverTargetKey(current => current === targetKey ? undefined : current),
    onDrop: event => {
      const current = activeRef.current;
      if (current?.method !== 'drag' || event.dataTransfer.getData(dataType) !== instanceId
        || !canDrop(current.sourceKey, targetKey)) return;
      event.preventDefault();
      drop(current.sourceKey, targetKey);
    },
  }), [canDrop, cancel, dataType, drop, instanceId]);

  const canChooseTarget = useCallback((targetKey: string) => {
    const current = activeRef.current;
    return current?.method === 'choose' && canDrop(current.sourceKey, targetKey);
  }, [canDrop]);

  const chooseTarget = useCallback((targetKey: string) => {
    const current = activeRef.current;
    if (current?.method === 'choose') drop(current.sourceKey, targetKey);
  }, [drop]);

  const source = active && model.rows.find(row => row.key === active.sourceKey);
  return {
    activeSourceKey: active?.sourceKey,
    choosingSourceKey: active?.method === 'choose' ? active.sourceKey : undefined,
    hoverTargetKey,
    instruction: active?.method === 'choose' && source
      ? 'Выберите цель переноса или нажмите Escape.'
      : undefined,
    getHandleProps,
    getTargetProps,
    canChooseTarget,
    chooseTarget,
    beginChoosing,
    cancel,
  };
}
