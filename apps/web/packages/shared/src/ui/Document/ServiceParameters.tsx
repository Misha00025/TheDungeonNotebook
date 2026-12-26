import React from 'react';
import FieldSet from '../Form/FieldSet';
import SummaryText from '../List/SummaryText';
import EditableField from './EditableField';
import type { EditableFieldState } from './EditableField';
import ParameterValue from '../List/ParameterValue';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import CollectionCardTools from '../List/CollectionCardTools';
import type { ParameterValueModel } from '../List/ParameterValue';

export type ServiceParameterField =
  | { readonly key: string; readonly kind: 'read'; readonly label: string; readonly text: string }
  | { readonly key: string; readonly kind: 'value'; readonly label: string; readonly value: Extract<ParameterValueModel, { mode: 'read' }>; readonly tools?: readonly CollectionCardTool[] }
  | { readonly key: string; readonly kind: 'text'; readonly label: string; readonly value: EditableFieldState<string> }
  | { readonly key: string; readonly kind: 'number'; readonly label: string; readonly value: EditableFieldState<string>; readonly inputMode?: 'decimal' | 'numeric' }
  | { readonly key: string; readonly kind: 'checked'; readonly label: string; readonly value: EditableFieldState<boolean> }
  | { readonly key: string; readonly kind: 'choice'; readonly label: string; readonly value: EditableFieldState<string>; readonly options: readonly { readonly key: string; readonly label: string }[] };

export type ServiceParametersProps = {
  readonly heading?: string;
  readonly fields: readonly ServiceParameterField[];
  readonly textControlClassName?: string;
  readonly checkboxClassName?: string;
};

export default function ServiceParameters({ heading, fields, textControlClassName, checkboxClassName }: ServiceParametersProps) {
  return <FieldSet legend={heading}>
    {fields.map(field => field.kind === 'read'
      ? <div key={field.key}><span>{field.label}: </span><SummaryText mode="full" text={field.text} /></div>
      : field.kind === 'value'
        ? <div key={field.key}><span>{field.label}: </span><ParameterValue value={field.value} />{field.tools && <CollectionCardTools tools={field.tools} />}</div>
      : field.kind === 'text'
        ? <EditableField key={field.key} kind="text" className={textControlClassName} state={field.value} />
        : field.kind === 'number'
          ? <EditableField key={field.key} kind="number" inputMode={field.inputMode} className={textControlClassName} state={field.value} />
        : field.kind === 'checked'
          ? <EditableField key={field.key} kind="checked" className={checkboxClassName} state={field.value} />
          : <EditableField key={field.key} kind="choice" className={textControlClassName} state={field.value} options={field.options} />)}
  </FieldSet>;
}
