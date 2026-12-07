import React from 'react';
import type { ReactNode } from 'react';
import { Button, FieldFeedback, UiIcon } from './CampaignSheetUI';
import styles from './EditableValue.module.css';

type EditableValueTriggerProps = {
  mode?: 'trigger';
  children: ReactNode;
  label: string;
  disabled?: boolean;
  issue?: string;
  title?: string;
  onOpen: () => void;
  className?: string;
  focusStyle?: boolean;
  hidden?: boolean;
  empty?: boolean;
};

type EditableValueControlProps = {
  mode: 'control';
  children: ReactNode;
  className?: string;
  editing?: boolean;
  touchCue?: boolean;
  focusStyle?: boolean;
  fullBleed?: boolean;
};

export type EditableValueProps = EditableValueTriggerProps | EditableValueControlProps;

export const EditableValue: React.FC<EditableValueProps> = props => {
  if (props.mode === 'control') {
    return <div className={[styles.value, styles.control, props.focusStyle && styles.underlineFocus, props.fullBleed && styles.fullBleed, props.editing ? styles.editing : '', props.className].filter(Boolean).join(' ')}>{props.children}{props.touchCue && <span className={styles.touchCue} aria-hidden="true"><UiIcon icon="edit" /></span>}</div>;
  }

  const { children, label, disabled, issue, title, onOpen, className, hidden, empty, focusStyle } = props;
  return (
    <FieldFeedback getError={() => hidden ? undefined : issue}>{feedback => <Button
      variant="ghost"
      className={[styles.value, focusStyle && styles.underlineFocus, className].filter(Boolean).join(' ')}
      ref={feedback.ref}
      aria-label={label}
      aria-invalid={feedback['aria-invalid']}
      aria-describedby={feedback['aria-describedby']}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
      tabIndex={hidden ? -1 : undefined}
      title={title}
      disabled={disabled}
      onClick={event => {
        event.stopPropagation();
        onOpen();
      }}
      onKeyDown={event => event.stopPropagation()}
    >
      {empty ? <><span className={styles.empty}>Не заполнено</span>{children}</> : children}
      <span className={styles.touchCue} aria-hidden="true"><UiIcon icon="edit" /></span>
    </Button>}</FieldFeedback>
  );
};

export default EditableValue;
