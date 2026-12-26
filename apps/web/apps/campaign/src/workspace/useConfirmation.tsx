import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ConfirmationDialog from './ConfirmationDialog';

export type ConfirmationOptions = {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel?: () => void;
  onInvalidate?: () => void;
  isCurrent?: () => boolean;
  confirmVariant?: 'danger' | 'primary' | 'secondary';
};

type PendingConfirmation = ConfirmationOptions;

export const useConfirmation = () => {
  const [pending, setPending] = useState<PendingConfirmation>();
  const pendingRef = useRef<PendingConfirmation | undefined>(undefined);
  const liveRef = useRef(false);

  const invalidateExpected = useCallback((expected: PendingConfirmation | undefined) => {
    if (!expected || pendingRef.current !== expected) return;
    pendingRef.current = undefined;
    if (liveRef.current) setPending(undefined);
    expected.onInvalidate?.();
  }, []);

  const finish = useCallback((expected: PendingConfirmation | undefined, outcome: 'accepted' | 'declined') => {
    if (!liveRef.current || !expected || pendingRef.current !== expected) return;
    if (expected.isCurrent && !expected.isCurrent()) {
      invalidateExpected(expected);
      return;
    }
    pendingRef.current = undefined;
    setPending(undefined);
    if (outcome === 'accepted') expected.onConfirm();
    else expected.onCancel?.();
  }, [invalidateExpected]);

  const invalidate = useCallback(() => {
    invalidateExpected(pendingRef.current);
  }, [invalidateExpected]);

  const cancel = useCallback(() => {
    finish(pendingRef.current, 'declined');
  }, [finish]);

  const confirm = useCallback((options: ConfirmationOptions) => {
    if (!liveRef.current || pendingRef.current) return false;
    pendingRef.current = options;
    setPending(options);
    return true;
  }, []);

  useEffect(() => {
    liveRef.current = true;
    return () => {
      liveRef.current = false;
      invalidate();
    };
  }, [invalidate]);

  useEffect(() => {
    const expected = pendingRef.current;
    if (expected?.isCurrent && !expected.isCurrent()) invalidateExpected(expected);
  });

  const dialog = <ConfirmationDialog
    isOpen={Boolean(pending)}
    title={pending?.title ?? ''}
    confirmLabel={pending?.confirmLabel ?? ''}
    confirmVariant={pending?.confirmVariant}
    decisionIdentity={pending}
    onConfirm={() => finish(pending, 'accepted')}
    onCancel={() => finish(pending, 'declined')}
  >
    {pending?.message ?? null}
  </ConfirmationDialog>;

  const hasPending = useCallback(() => pendingRef.current !== undefined, []);
  return { confirm, cancel, invalidate, dialog, pending: Boolean(pending), hasPending };
};
