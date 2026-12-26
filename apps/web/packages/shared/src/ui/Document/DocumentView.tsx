import React from 'react';
import type { Ref } from 'react';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import ObjectSummary from '../List/ObjectSummary';
import type { EditableFieldState } from './EditableField';
import EditableField from './EditableField';
import FieldSet from '../Form/FieldSet';
import DataTable, { DataTableCell, DataTableNote, DataTableRow } from '../DataTable/DataTable';
import FormattedText from '../Markdown/FormattedText';
import SummaryText from '../List/SummaryText';

export type FormattedTextModel =
  | { readonly mode: 'read'; readonly text: string }
  | { readonly mode: 'edit'; readonly text: string; readonly label: string; readonly change: (text: string) => void; readonly disabled?: boolean; readonly validation?: string };

export type ObjectSummaryModel = {
  readonly title: EditableFieldState<string>;
  readonly description?: EditableFieldState<string>;
  readonly tags?: import('../List/Tags').TagSet;
  readonly tools: readonly CollectionCardTool[];
};

export type NamedParameterCellModel = {
  readonly text: string;
  readonly notes?: readonly string[];
};

export type DocumentServiceField =
  | { readonly key: string; readonly kind: 'read'; readonly label: string; readonly text: string }
  | { readonly key: string; readonly kind: 'text'; readonly label: string; readonly value: EditableFieldState<string> }
  | { readonly key: string; readonly kind: 'checked'; readonly label: string; readonly value: EditableFieldState<boolean> }
  | { readonly key: string; readonly kind: 'choice'; readonly label: string; readonly value: EditableFieldState<string>; readonly options: readonly { readonly key: string; readonly label: string }[] };

export type DocumentParameterGroup =
  | {
    readonly key: string;
    readonly heading?: string;
    readonly kind: 'service';
    readonly fields: readonly DocumentServiceField[];
  }
  | {
    readonly key: string;
    readonly heading?: string;
    readonly kind: 'named';
    readonly fields: readonly { readonly key: string; readonly label: string }[];
    readonly rows: readonly { readonly key: string; readonly values: Readonly<Record<string, NamedParameterCellModel>> }[];
  };

export type DocumentModel = {
  readonly summary: ObjectSummaryModel;
  readonly parameterGroups: readonly DocumentParameterGroup[];
  readonly body?: FormattedTextModel;
  readonly documents: readonly { readonly key: string; readonly document: DocumentModel }[];
};

export type DocumentViewProps = {
  readonly document: DocumentModel;
  readonly readTitle?: 'show' | 'host';
  readonly bodyHeight?: number;
  readonly bodyClassName?: string;
  readonly autoFocusTitle?: boolean;
  readonly titleInputRef?: Ref<HTMLInputElement>;
  readonly textControlClassName?: string;
  readonly checkboxClassName?: string;
};

export default function DocumentView({ document, readTitle = 'show', bodyHeight = 400, bodyClassName, autoFocusTitle = false, titleInputRef, textControlClassName, checkboxClassName }: DocumentViewProps) {
  return <>
    <ObjectSummary summary={document.summary} readTitle={readTitle} titleAutoFocus={autoFocusTitle} titleInputRef={titleInputRef} textControlClassName={textControlClassName} checkboxClassName={checkboxClassName} />
    {document.parameterGroups.map(group => group.kind === 'service'
      ? <FieldSet key={group.key} legend={group.heading}>
          {group.fields.map(field => field.kind === 'read'
            ? <div key={field.key}><span>{field.label}: </span><SummaryText mode="full" text={field.text} /></div>
            : field.kind === 'text'
              ? <EditableField key={field.key} kind="text" className={textControlClassName} state={field.value} />
              : field.kind === 'checked'
                ? <EditableField key={field.key} kind="checked" className={checkboxClassName} state={field.value} />
                : <EditableField key={field.key} kind="choice" className={textControlClassName} state={field.value} options={field.options} />)}
        </FieldSet>
      : <FieldSet key={group.key} legend={group.heading}>
          <DataTable>
            <thead><DataTableRow>{group.fields.map(field => <DataTableCell as="th" key={field.key}>{field.label}</DataTableCell>)}</DataTableRow></thead>
            <tbody>{group.rows.map(row => <DataTableRow key={row.key}>
              {group.fields.map(field => {
                const value = row.values[field.key];
                return <DataTableCell key={field.key}>
                  {value?.text}
                  {value?.notes?.map((note, index) => <DataTableNote key={`${field.key}:${index}`}>{note}</DataTableNote>)}
                </DataTableCell>;
              })}
            </DataTableRow>)}</tbody>
          </DataTable>
        </FieldSet>)}
    {document.body && <FormattedText height={bodyHeight} preview="edit" className={bodyClassName} state={document.body} />}
    {document.documents.map(child => <DocumentView key={child.key} document={child.document} bodyClassName={bodyClassName} />)}
  </>;
}
