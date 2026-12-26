import React from 'react';
import type { Ref } from 'react';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import type { DataTableProps } from '../DataTable/DataTable';
import ObjectSummary from '../List/ObjectSummary';
import FormattedText from '../Markdown/FormattedText';
import type { EditableFieldState } from './EditableField';
import NamedParameters, { type NamedParameterCellModel, type NamedParameterField, type NamedParameterRecord } from './NamedParameters';
import ServiceParameters, { type ServiceParameterField } from './ServiceParameters';

export type FormattedTextModel =
  | { readonly mode: 'read'; readonly text: string }
  | { readonly mode: 'edit'; readonly text: string; readonly label: string; readonly change: (text: string) => void; readonly disabled?: boolean; readonly validation?: string };

export type ObjectSummaryModel = {
  readonly title: EditableFieldState<string>;
  readonly description?: EditableFieldState<string>;
  readonly tags?: import('../List/Tags').TagSet;
  readonly tools: readonly CollectionCardTool[];
};

export type { NamedParameterCellModel, ServiceParameterField as DocumentServiceField };

export type DocumentParameterGroup =
  | {
    readonly key: string;
    readonly heading?: string;
    readonly kind: 'service';
    readonly fields: readonly ServiceParameterField[];
  }
  | {
    readonly key: string;
    readonly heading?: string;
    readonly kind: 'named';
    readonly fields: readonly NamedParameterField[];
    readonly rows: readonly NamedParameterRecord[];
    readonly tools?: readonly CollectionCardTool[];
    readonly tableProps?: Pick<DataTableProps, 'minWidth' | 'density' | 'appearance'>;
    readonly move?: import('./useRecordMove').RecordMoveModel;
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
      ? <ServiceParameters key={group.key} heading={group.heading} fields={group.fields} textControlClassName={textControlClassName} checkboxClassName={checkboxClassName} />
      : <NamedParameters key={group.key} heading={group.heading} fields={group.fields} records={group.rows} tools={group.tools} tableProps={group.tableProps} move={group.move} />)}
    {document.body && <FormattedText height={bodyHeight} preview="edit" className={bodyClassName} state={document.body} />}
    {document.documents.map(child => <DocumentView key={child.key} document={child.document} bodyClassName={bodyClassName} />)}
  </>;
}
