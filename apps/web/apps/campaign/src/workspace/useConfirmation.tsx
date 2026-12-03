import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import ConfirmationDialog from './ConfirmationDialog';

type ConfirmationOptions = {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel?: () => void;
  confirmVariant?: 'danger' | 'primary' | 'secondary';
};

type PendingConfirmation = ConfirmationOptions;

export const useConfirmation = () => {
  const [pending, setPending] = useState<PendingConfirmation>();
  const pendingRef = useRef<PendingConfirmation | undefined>(undefined);

  const cancel = useCallback(() => {
    const current = pendingRef.current;
    pendingRef.current = undefined;
    setPending(undefined);
    current?.onCancel?.();
  }, []);

  const confirm = useCallback((options: ConfirmationOptions) => {
    if (pendingRef.current) return;
    pendingRef.current = options;
    setPending(options);
  }, []);

  const accept = useCallback(() => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = undefined;
    setPending(undefined);
    current.onConfirm();
  }, []);

  useEffect(() => () => {
    pendingRef.current = undefined;
  }, []);

  const dialog = <ConfirmationDialog
    isOpen={Boolean(pending)}
    title={pending?.title ?? ''}
    confirmLabel={pending?.confirmLabel ?? ''}
    confirmVariant={pending?.confirmVariant}
    onConfirm={accept}
    onCancel={cancel}
  >
    {pending?.message ?? null}
  </ConfirmationDialog>;

  return { confirm, cancel, dialog, pending: Boolean(pending) };
};
