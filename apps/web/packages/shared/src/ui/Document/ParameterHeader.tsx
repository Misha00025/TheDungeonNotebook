import React from 'react';
import { DataTableCell, DataTableRow } from '../DataTable/DataTable';
import type { NamedParameterField } from './NamedParameters';

export type ParameterHeaderProps = {
  readonly fields: readonly NamedParameterField[];
  readonly tools?: boolean;
  readonly move?: boolean;
};

export default function ParameterHeader({ fields, tools = false, move = false }: ParameterHeaderProps) {
  return <DataTableRow>
    {move && <DataTableCell as="th" scope="col" sizing="control">Порядок</DataTableCell>}
    {fields.map(field => <DataTableCell as="th" scope="col" key={field.key} title={field.description} sizing={field.sizing}>{field.label}</DataTableCell>)}
    {tools && <DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell>}
  </DataTableRow>;
}
