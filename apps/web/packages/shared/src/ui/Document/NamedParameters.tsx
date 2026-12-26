import React from 'react';
import type { Ref } from 'react';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import CollectionCardTools from '../List/CollectionCardTools';
import DataTable from '../DataTable/DataTable';
import type { DataTableProps } from '../DataTable/DataTable';
import FieldSet from '../Form/FieldSet';
import ParameterHeader from './ParameterHeader';
import ParameterRecord from './ParameterRecord';
import type { RecordMoveModel } from './useRecordMove';
import { useRecordMove } from './useRecordMove';
import styles from './NamedParameters.module.css';

export type NamedParameterCellModel =
  | Extract<import('../List/ParameterValue').ParameterValueModel, { mode: 'multiple' }>
  | { readonly text: string; readonly notes?: readonly string[]; readonly disclosure?: { readonly label: string; readonly text: string } }
  | { readonly mode: 'read'; readonly text: string; readonly notes?: readonly string[]; readonly disclosure?: { readonly label: string; readonly text: string } }
  | {
    readonly mode: 'field';
    readonly kind: 'text';
    readonly state: import('./EditableField').EditableFieldState<string>;
    readonly notes?: readonly string[];
  }
  | {
    readonly mode: 'field';
    readonly kind: 'number' | 'multiline';
    readonly state: import('./EditableField').EditableFieldState<string>;
    readonly inputMode?: 'decimal' | 'numeric';
    readonly notes?: readonly string[];
  }
  | {
    readonly mode: 'field';
    readonly kind: 'checked';
    readonly state: import('./EditableField').EditableFieldState<boolean>;
    readonly notes?: readonly string[];
  }
  | {
    readonly mode: 'field';
    readonly kind: 'choice';
    readonly state: import('./EditableField').EditableFieldState<string>;
    readonly options: readonly { readonly key: string; readonly label: string }[];
    readonly notes?: readonly string[];
  }
  | { readonly mode: 'command'; readonly label: string; readonly disabled?: boolean; readonly run: () => void; readonly text?: string; readonly notes?: readonly string[] };

export type NamedParameterField = {
  readonly key: string;
  readonly label: string;
  readonly description?: string;
  readonly rowHeader?: boolean;
  readonly sizing?: import('../DataTable/DataTable').DataTableCellProps['sizing'];
  readonly preserveWhitespace?: boolean;
};

export type NamedParameterRecord = {
  readonly key: string;
  readonly values: Readonly<Record<string, NamedParameterCellModel | undefined>>;
  readonly tools?: readonly CollectionCardTool[];
};

export type NamedParametersProps = {
  readonly heading?: string;
  readonly ariaLabel?: string;
  readonly fields: readonly NamedParameterField[];
  readonly records: readonly NamedParameterRecord[];
  readonly tools?: readonly CollectionCardTool[];
  readonly getInputRef?: (recordKey: string, fieldKey: string) => Ref<HTMLInputElement> | undefined;
  readonly textControlClassName?: string;
  readonly checkboxClassName?: string;
  readonly tableProps?: Pick<DataTableProps, 'minWidth' | 'density' | 'appearance'>;
  readonly move?: RecordMoveModel;
};

export default function NamedParameters({ heading, ariaLabel, fields, records, tools, getInputRef, textControlClassName, checkboxClassName, tableProps, move }: NamedParametersProps) {
  const recordMove = useRecordMove(move ?? { rows: [], move: () => undefined, disabled: true });
  const hasRowTools = records.some(record => record.tools !== undefined);
  const moveRows = move?.rows;
  return <FieldSet legend={heading}>
    {tools && <CollectionCardTools tools={tools} />}
    {recordMove.instruction && <span className={styles.visuallyHidden} aria-live="polite">{recordMove.instruction}</span>}
    <DataTable {...tableProps} aria-label={ariaLabel ?? heading}>
      <thead><ParameterHeader fields={fields} tools={hasRowTools} move={move !== undefined} /></thead>
      <tbody>{records.map(record => {
        const source = moveRows?.find(row => row.key === record.key);
        const targets = recordMove.choosingSourceKey === record.key
          ? source?.targets.flatMap(target => records.some(item => item.key === target.key) ? [{
            key: target.key,
            label: target.label,
            choose: () => recordMove.chooseTarget(target.key),
          }] : []) ?? []
          : [];
        return <ParameterRecord
          key={record.key}
          fields={fields}
          record={record}
          getInputRef={getInputRef}
          showTools={hasRowTools}
          textControlClassName={textControlClassName}
          checkboxClassName={checkboxClassName}
          move={move && source ? {
            handle: recordMove.getHandleProps(record.key),
            handleLabel: source.handleLabel,
            positionLabel: source.positionLabel,
            dragging: recordMove.activeSourceKey === record.key && move.disabled !== true,
            dropTarget: recordMove.hoverTargetKey === record.key,
            targetProps: recordMove.getTargetProps(record.key),
            targets,
          } : undefined}
        />;
      })}</tbody>
    </DataTable>
  </FieldSet>;
}
