import React from 'react';
import type { ReactNode } from 'react';
import type { CollectionCardTool } from '../List/CollectionCardTools';
import CollectionCardTools from '../List/CollectionCardTools';
import DataTable from '../DataTable/DataTable';
import type { DataTableProps } from '../DataTable/DataTable';
import FieldSet from '../Form/FieldSet';
import ParameterHeader from './ParameterHeader';
import type { RecordMove } from './useRecordMove';
import styles from './NamedParameters.module.css';

export type ParameterTableFrameProps = {
  readonly heading?: string;
  readonly ariaLabel?: string;
  readonly fields: React.ComponentProps<typeof ParameterHeader>['fields'];
  readonly tools?: readonly CollectionCardTool[];
  readonly tableProps?: Pick<DataTableProps, 'minWidth' | 'density' | 'appearance'>;
  readonly hasRowTools: boolean;
  readonly moving: boolean;
  readonly recordMove: RecordMove;
  readonly children: ReactNode;
};

export default function ParameterTableFrame({
  heading, ariaLabel, fields, tools, tableProps, hasRowTools, moving, recordMove, children,
}: ParameterTableFrameProps) {
  return <FieldSet legend={heading}>
    {tools && <CollectionCardTools tools={tools} />}
    {recordMove.instruction && <span className={styles.visuallyHidden} aria-live="polite">{recordMove.instruction}</span>}
    <DataTable {...tableProps} aria-label={ariaLabel ?? heading}>
      <thead><ParameterHeader fields={fields} tools={hasRowTools} move={moving} /></thead>
      <tbody>{children}</tbody>
    </DataTable>
  </FieldSet>;
}
