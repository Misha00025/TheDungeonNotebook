import React from 'react';
import NumericStepper from '../Form/NumericStepper';
import type { NumericStepperProps } from '../Form/NumericStepper';
import Button from '../Buttons/Button';
import { DataTableNote } from '../DataTable/DataTable';
import EditableField from '../Document/EditableField';
import type { EditableFieldState } from '../Document/EditableField';
import type { Ref } from 'react';
import styles from './CollectionCard.module.css';

export type ParameterValueRecoveryAction = {
  label: string;
  ariaLabel?: string;
  run: () => void;
  disabled?: boolean;
  busy?: boolean;
};

export type ParameterValueModel =
  | {
    mode: 'multiple';
    values: readonly {
      key: string;
      text: string;
      replace?: ParameterValueRecoveryAction;
      remove?: ParameterValueRecoveryAction;
    }[];
    add?: ParameterValueRecoveryAction;
  }
  | { mode: 'display'; label: string; text: string }
  | { mode: 'document'; text: string; notes?: readonly string[]; disclosure?: { label: string; text: string } }
  | { mode: 'read'; text: string; notes?: readonly string[]; disclosure?: { label: string; text: string } }
  | { mode: 'field'; kind: 'text'; state: EditableFieldState<string>; embedded?: boolean; notes?: readonly string[] }
  | { mode: 'field'; kind: 'number' | 'multiline'; state: EditableFieldState<string>; inputMode?: 'decimal' | 'numeric'; embedded?: boolean; notes?: readonly string[] }
  | { mode: 'field'; kind: 'checked'; state: EditableFieldState<boolean>; notes?: readonly string[] }
  | { mode: 'field'; kind: 'choice'; state: EditableFieldState<string>; options: readonly { readonly key: string; readonly label: string }[]; embedded?: boolean; notes?: readonly string[] }
  | { mode: 'command'; label: string; disabled?: boolean; run: () => void; text?: string; notes?: readonly string[] }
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

export type ParameterValueProps = { value: ParameterValueModel; inputRef?: Ref<HTMLInputElement>; textControlClassName?: string; checkboxClassName?: string };

export default function ParameterValue({ value, inputRef, textControlClassName, checkboxClassName }: ParameterValueProps) {
  if (value.mode === 'multiple') return <>
    {value.values.map(item => <div key={item.key}>
      {item.text}
      {item.replace && <Button type="button" size="small" variant="secondary" aria-label={item.replace.ariaLabel} disabled={item.replace.disabled} busy={item.replace.busy} onClick={item.replace.run}>{item.replace.label}</Button>}
      {item.remove && <Button type="button" size="small" variant="secondary" aria-label={item.remove.ariaLabel} disabled={item.remove.disabled} busy={item.remove.busy} onClick={item.remove.run}>{item.remove.label}</Button>}
    </div>)}
    {value.add && <Button type="button" size="small" variant="secondary" aria-label={value.add.ariaLabel} disabled={value.add.disabled} busy={value.add.busy} onClick={value.add.run}>{value.add.label}</Button>}
  </>;
  if (value.mode === 'display') return <span><span className={styles.valueLabel}>{value.label}: </span>{value.text}</span>;
  if (value.mode === 'document' || value.mode === 'read') return <>
    {value.text}
    {value.notes?.map((note, index) => <DataTableNote key={index}>{note}</DataTableNote>)}
    {value.disclosure && <details><summary>{value.disclosure.label}</summary>{value.disclosure.text}</details>}
  </>;
  if (value.mode === 'command') return <>
    {value.text}
    {value.notes?.map((note, index) => <DataTableNote key={index}>{note}</DataTableNote>)}
    <Button type="button" size="small" variant="secondary" disabled={value.disabled} onClick={value.run}>{value.label}</Button>
  </>;
  if (value.mode === 'field') {
    return <>
      {value.kind === 'text' ? <EditableField kind="text" embedded={value.embedded ?? true} inputRef={inputRef} className={textControlClassName} state={value.state} />
        : value.kind === 'choice' ? <EditableField kind="choice" embedded={value.embedded ?? true} options={value.options} className={textControlClassName} state={value.state} />
          : value.kind === 'checked' ? <EditableField kind="checked" className={checkboxClassName} state={value.state} />
            : <EditableField kind={value.kind} embedded={value.embedded ?? true} inputMode={value.kind === 'number' ? value.inputMode : undefined} className={textControlClassName} state={value.state} />}
      {value.notes?.map((note, index) => <DataTableNote key={index}>{note}</DataTableNote>)}
    </>;
  }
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
