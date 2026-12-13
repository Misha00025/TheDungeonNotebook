import React from 'react';
import type { ReactNode } from 'react';
import ActionRow from '../Composition/ActionRow';
import Button from '../Buttons/Button';
import IconButton from '../Buttons/IconButton/IconButton';
import ModalPortal from './ModalPortal';

export type FullscreenEditorProps = {
  isOpen: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSave: () => void;
  saveLabel?: string;
  cancelLabel?: string;
  saveDisabled?: boolean;
  busy?: boolean;
  dismissDisabled?: boolean;
};

export function FullscreenEditor({
  isOpen,
  title,
  children,
  onClose,
  onSave,
  saveLabel = 'Сохранить',
  cancelLabel = 'Отмена',
  saveDisabled = false,
  busy = false,
  dismissDisabled = false,
}: FullscreenEditorProps) {
  const dismissBlocked = busy || dismissDisabled;

  return (
    <ModalPortal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      presentation="fullscreen"
      showCloseButton={false}
      dismissDisabled={dismissBlocked}
      headerLeading={
        <span data-modal-dismiss style={{ display: 'contents' }}>
          <IconButton
            icon="arrow-left"
            title="Назад"
            ariaLabel="Назад"
            size="small"
            variant="ghost"
            disabled={dismissBlocked}
            onClick={onClose}
          />
        </span>
      }
      footer={
        <ActionRow justify="end">
          <Button
            type="button"
            variant="secondary"
            disabled={dismissBlocked}
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={saveDisabled}
            busy={busy}
            onClick={onSave}
          >
            {saveLabel}
          </Button>
        </ActionRow>
      }
    >
      {children}
    </ModalPortal>
  );
}
