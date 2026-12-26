import React, { useId } from 'react';
import type { Ref } from 'react';
import Field from '../Form/Field';
import Input from '../Form/Input';
import Textarea from '../Form/Textarea';
import Checkbox from '../Form/Checkbox';
import Select from '../Form/Select';
import SummaryText from '../List/SummaryText';

export type EditableFieldState<T> =
  | { readonly mode: 'read'; readonly value: T }
  | { readonly mode: 'edit'; readonly label: string; readonly raw: T; readonly change: (value: T) => void; readonly disabled?: boolean; readonly validation?: string };

export type EditableFieldProps =
  | { kind: 'text'; state: EditableFieldState<string>; autoFocus?: boolean; className?: string; inputRef?: Ref<HTMLInputElement>; embedded?: boolean }
  | { kind: 'number'; state: EditableFieldState<string>; className?: string; inputMode?: 'decimal' | 'numeric'; embedded?: boolean }
  | { kind: 'multiline'; state: EditableFieldState<string>; rows?: number; className?: string }
  | { kind: 'checked'; state: EditableFieldState<boolean>; className?: string }
  | { kind: 'choice'; state: EditableFieldState<string>; options: readonly { readonly key: string; readonly label: string }[]; className?: string; embedded?: boolean; selectRef?: Ref<HTMLSelectElement> };

export default function EditableField(props: EditableFieldProps) {
  const id = useId();
  if (props.kind === 'checked') {
    const state = props.state;
    if (state.mode === 'read') return <SummaryText mode="full" text={state.value ? 'Да' : 'Нет'} />;
    return <Field label={state.label} htmlFor={id} getError={() => state.validation}>
      {feedback => <Checkbox id={id} className={props.className} checked={state.raw} disabled={state.disabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => state.change(event.target.checked)} />}
    </Field>;
  }
  const state = props.state;
  if (state.mode === 'read') return <SummaryText mode="full" text={state.value} />;
  return <Field label={state.label} htmlFor={id} getError={() => state.validation}>
    {feedback => props.kind === 'multiline'
      ? <Textarea variant="multiline" rows={props.rows ?? 4} className={props.className} id={id} value={state.raw} disabled={state.disabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => state.change(event.target.value)} />
       : props.kind === 'number'
        ? <Input type="text" inputMode={props.inputMode ?? 'decimal'} variant={props.embedded ? 'embedded' : 'single-line'} className={props.className} id={id} value={state.raw} disabled={state.disabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => state.change(event.target.value)} />
        : props.kind === 'choice'
          ? <Select ref={props.selectRef} variant={props.embedded ? 'embedded' : 'single-line'} className={props.className} id={id} value={state.raw} disabled={state.disabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => state.change(event.target.value)}>{props.options.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}</Select>
         : <Input ref={props.inputRef} variant={props.embedded ? 'embedded' : 'single-line'} className={props.className} autoFocus={props.autoFocus} id={id} value={state.raw} disabled={state.disabled} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => state.change(event.target.value)} />}
  </Field>;
}
