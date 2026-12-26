import React from 'react';
import type { Ref } from 'react';
import Button from '../Buttons/Button';
import DragHandle from '../Buttons/DragHandle';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import CollectionCardTools from '../List/CollectionCardTools';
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
    readonly tools?: readonly CollectionCardTool[];
  };
  readonly getInputRef?: (recordKey: string, fieldKey: string) => Ref<HTMLInputElement> | undefined;
  readonly showTools?: boolean;
  readonly textControlClassName?: string;
  readonly checkboxClassName?: string;
  readonly move?: ParameterRecordMovePresentation;
};

export default function ParameterRecord({ fields, record, getInputRef, showTools = false, textControlClassName, checkboxClassName, move }: ParameterRecordProps) {
  const { ref, ...handleProps } = move?.handle ?? { ref: undefined };
  return <DataTableRow
    {...move?.targetProps}
    dragging={move?.dragging}
    dropPosition={move?.dropTarget ? 'before' : undefined}
  >
    {move && <DataTableCell sizing="control">
      <DragHandle {...handleProps} ref={ref} label={move.handleLabel} />
      {move.positionLabel && <span>{move.positionLabel}</span>}
      {move.targets.map(target => <Button key={target.key} size="small" variant="outline" onClick={target.choose}>{target.label}</Button>)}
    </DataTableCell>}
    {fields.map(field => {
      const value = record.values[field.key];
      return <DataTableCell key={field.key} as={field.rowHeader ? 'th' : 'td'} scope={field.rowHeader ? 'row' : undefined} sizing={field.sizing} preserveWhitespace={field.preserveWhitespace}>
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
    {showTools && <DataTableCell sizing="control">{record.tools && <CollectionCardTools tools={record.tools} />}</DataTableCell>}
  </DataTableRow>;
}
