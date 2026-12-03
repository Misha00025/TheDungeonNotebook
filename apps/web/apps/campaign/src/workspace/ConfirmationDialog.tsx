import React from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Button, ModalPortal } from '@tdn/shared';

type ConfirmationDialogProps = {
  isOpen: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  disabled?: boolean;
  confirmVariant?: 'danger' | 'primary' | 'secondary';
};

const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  isOpen,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  disabled = false,
  confirmVariant = 'danger',
}) => <ModalPortal
  isOpen={isOpen}
  onClose={onCancel}
  title={title}
  size="compact"
  footer={<ActionRow justify="end">
    <Button type="button" variant="secondary" onClick={onCancel}>Отмена</Button>
    <Button type="button" variant={confirmVariant} disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
  </ActionRow>}
>
  {children}
</ModalPortal>;

export default ConfirmationDialog;
