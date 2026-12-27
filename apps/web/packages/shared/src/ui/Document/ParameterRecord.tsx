import React from 'react';
import type { Ref } from 'react';
import Button from '../Buttons/Button';
import DragHandle from '../Buttons/DragHandle';
import IconButton from '../Buttons/IconButton/IconButton';
import type { Tool } from '../List/ToolModel';
import ToolBar from '../List/Tools/ToolBar';
import { DataTableCell, DataTableRow } from '../DataTable/DataTable';
import ParameterValue from '../List/ParameterValue';
import type { RecordMoveHandleProps, RecordMoveTargetProps } from './useRecordMove';
import type { NamedParameterCellModel, NamedParameterField } from './NamedParameters';

type ParameterRecordMovePresentation = {
  readonly handle: RecordMoveHandleProps;
  readonly handleLabel: string;
  readonly positionLabel?: string;
  readonly dragging?: boolean;
  readonly dropTarget?: boolean;
  readonly targetProps: RecordMoveTargetProps;
  readonly targets: readonly { readonly key: string; readonly label: string; readonly choose: () => void }[];
};

export type ParameterRecordProps = {
  readonly fields: readonly NamedParameterField[];
  readonly record: {
    readonly key: string;
    readonly values: Readonly<Record<string, NamedParameterCellModel | undefined>>;
    readonly tools?: readonly Tool[];
  };
  readonly getInputRef?: (recordKey: string, fieldKey: string) => Ref<HTMLInputElement> | undefined;
  readonly showTools?: boolean;
  readonly textControlClassName?: string;
  readonly checkboxClassName?: string;
  readonly showMove?: boolean;
  readonly dropTarget?: boolean;
  readonly move?: ParameterRecordMovePresentation;
  readonly targetProps?: RecordMoveTargetProps;
  readonly hierarchy?: { readonly depth: number; readonly expanded: boolean; readonly hasChildren: boolean; readonly label: string; readonly toggle: () => void };
};

export default function ParameterRecord({ fields, record, getInputRef, showTools = false, textControlClassName, checkboxClassName, move, showMove = move !== undefined, dropTarget = move?.dropTarget, targetProps, hierarchy }: ParameterRecordProps) {
  const { ref, ...handleProps } = move?.handle ?? { ref: undefined };
  return <DataTableRow
    {...(targetProps ?? move?.targetProps)}
    dragging={move?.dragging}
    dropPosition={dropTarget ? 'before' : undefined}
  >
    {showMove && <DataTableCell sizing="control">
      {move && <>
      <DragHandle {...handleProps} ref={ref} label={move.handleLabel} />
      {move.positionLabel && <span>{move.positionLabel}</span>}
      {move.targets.map(target => <Button key={target.key} size="small" variant="outline" onClick={target.choose}>{target.label}</Button>)}
      </>}
    </DataTableCell>}
      {fields.map((field, index) => {
        const value = record.values[field.key];
        return <DataTableCell key={field.key} as={field.rowHeader ? 'th' : 'td'} scope={field.rowHeader ? 'row' : undefined} sizing={field.sizing} preserveWhitespace={field.preserveWhitespace} indent={hierarchy && index === 0 ? hierarchy.depth : 0}>
          {hierarchy && index === 0 && <span style={{ display: 'inline-flex', alignItems: 'center' }}>
            {hierarchy.hasChildren ? <IconButton
              icon={hierarchy.expanded ? 'chevron-down' : 'chevron-right'}
              title={hierarchy.expanded ? `Свернуть: ${hierarchy.label}` : `Раскрыть: ${hierarchy.label}`}
              ariaLabel={hierarchy.expanded ? `Свернуть: ${hierarchy.label}` : `Раскрыть: ${hierarchy.label}`}
              aria-expanded={hierarchy.expanded}
              size="small"
              onClick={hierarchy.toggle}
            /> : <span aria-hidden="true" style={{ width: '1.75rem' }} />}
          </span>}
          {value && <ParameterValue
          value={'mode' in value
            ? value
            : { mode: 'read', text: value.text, notes: value.notes, disclosure: value.disclosure }}
          inputRef={getInputRef?.(record.key, field.key)}
          textControlClassName={textControlClassName}
          checkboxClassName={checkboxClassName}
        />}
      </DataTableCell>;
    })}
    {showTools && <DataTableCell sizing="control">{record.tools && <ToolBar tools={record.tools} />}</DataTableCell>}
  </DataTableRow>;
}
