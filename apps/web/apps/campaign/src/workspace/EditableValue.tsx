import React from 'react';
import type { ReactNode } from 'react';
import { Button } from '@tdn/shared';
import styles from './EditableValue.module.css';

export type EditableValueProps = {
  children: ReactNode;
  label: string;
  disabled?: boolean;
  issue?: string;
  title?: string;
  onOpen: () => void;
  className?: string;
  hidden?: boolean;
};

export const EditableValue: React.FC<EditableValueProps> = ({ children, label, disabled, issue, title, onOpen, className, hidden }) => (
  <Button
    variant="ghost"
    className={[styles.value, className].filter(Boolean).join(' ')}
    aria-label={label}
    aria-invalid={Boolean(issue)}
    aria-hidden={hidden || undefined}
    inert={hidden || undefined}
    tabIndex={hidden ? -1 : undefined}
    title={issue ?? title}
    disabled={disabled}
    onClick={event => {
      event.stopPropagation();
      onOpen();
    }}
    onKeyDown={event => event.stopPropagation()}
  >
    {children}
  </Button>
);

export default EditableValue;
