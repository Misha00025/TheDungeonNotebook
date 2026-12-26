import React from 'react';
import NumericStepper from '../Form/NumericStepper';
import type { NumericStepperProps } from '../Form/NumericStepper';
import Button from '../Buttons/Button';
import styles from './CollectionCard.module.css';

export type ParameterValueRecoveryAction = {
  label: string;
  run: () => void;
  disabled?: boolean;
  busy?: boolean;
};

export type ParameterValueModel =
  | { mode: 'display'; label: string; text: string }
  | {
    mode: 'stepper';
    label: string;
    decrementLabel?: string;
    incrementLabel?: string;
    text: string;
    editing: boolean;
    disabled?: boolean;
    busy?: boolean;
    validation?: string;
    invalid?: boolean;
    statusId?: string;
    decrementDisabled?: boolean;
    incrementDisabled?: boolean;
    begin: () => void;
    change: (rawText: string) => void;
    commit: () => void;
    cancel: () => void;
    decrement: () => void;
    increment: () => void;
    feedback?: { tone: 'info' | 'warning' | 'error'; message: string };
    recovery?: { message: string; actions: readonly ParameterValueRecoveryAction[] };
  };

export type ParameterValueProps = { value: ParameterValueModel };

export default function ParameterValue({ value }: ParameterValueProps) {
  if (value.mode === 'display') return <span><span className={styles.valueLabel}>{value.label}: </span>{value.text}</span>;
  const stepper: Omit<NumericStepperProps, 'label' | 'inputRef'> = {
    text: value.text,
    editing: value.editing,
    disabled: value.disabled,
    busy: value.busy,
    validation: value.validation,
    invalid: value.invalid,
    statusId: value.statusId,
    decrementDisabled: value.decrementDisabled,
    incrementDisabled: value.incrementDisabled,
    begin: value.begin,
    change: value.change,
    commit: value.commit,
    cancel: value.cancel,
    decrement: value.decrement,
    increment: value.increment,
    decrementLabel: value.decrementLabel,
    incrementLabel: value.incrementLabel,
  };
  const statusId = value.recovery || value.feedback ? value.statusId : undefined;
  return <div className={styles.parameterValue}>
    <NumericStepper {...stepper} label={value.label} statusId={statusId} />
    {value.feedback && <p id={!value.recovery ? statusId : undefined} className={styles.feedback} role={value.feedback.tone === 'error' ? 'alert' : 'status'}>{value.feedback.message}</p>}
    {value.recovery && <div className={styles.recovery}>
      <p id={statusId} className={styles.feedback} role="status">{value.recovery.message}</p>
      {value.recovery.actions.map(action => <Button key={action.label} type="button" size="small" variant="secondary"
        disabled={action.disabled} busy={action.busy} onClick={action.run}>{action.label}</Button>)}
    </div>}
  </div>;
}
