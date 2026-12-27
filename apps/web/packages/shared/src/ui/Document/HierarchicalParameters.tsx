import React from 'react';
import { DataTableCell, DataTableRow } from '../DataTable/DataTable';
import type { DataTableProps } from '../DataTable/DataTable';
import ParameterRecord from './ParameterRecord';
import ParameterTableFrame from './ParameterTableFrame';
import type { NamedParameterRecord } from './NamedParameters';
import type { RecordMoveModel } from './useRecordMove';
import { useRecordMove } from './useRecordMove';

export type HierarchicalParameterNode = {
  readonly record: NamedParameterRecord;
  readonly children?: readonly HierarchicalParameterNode[];
  readonly expansionLabel?: string;
};

export type HierarchicalParametersProps = Omit<import('./NamedParameters').NamedParametersProps, 'records'> & {
  readonly nodes: readonly HierarchicalParameterNode[];
  readonly expandedKeys: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  readonly rootTarget?: { readonly key: string; readonly label: string };
};

export default function HierarchicalParameters({
  heading, ariaLabel, fields, nodes, tools, getInputRef, textControlClassName, checkboxClassName,
  tableProps, move, expandedKeys, onToggle, rootTarget,
}: HierarchicalParametersProps) {
  const recordMove = useRecordMove(move ?? { rows: [], move: () => undefined, disabled: true });
  const allNodes: HierarchicalParameterNode[] = [];
  const visible: { node: HierarchicalParameterNode; depth: number }[] = [];
  const collect = (items: readonly HierarchicalParameterNode[], depth: number, output: { node: HierarchicalParameterNode; depth: number }[]) => {
    for (const node of items) {
      output.push({ node, depth });
      if (expandedKeys.has(node.record.key) && node.children) collect(node.children, depth + 1, output);
    }
  };
  collect(nodes, 0, visible);

  const nodeByKey = new Map<string, HierarchicalParameterNode>();
  const indexAll = (items: readonly HierarchicalParameterNode[]) => {
    for (const node of items) {
      allNodes.push(node);
      nodeByKey.set(node.record.key, node);
      if (node.children) indexAll(node.children);
    }
  };
  indexAll(nodes);
  const hasRowTools = allNodes.some(node => node.record.tools !== undefined);
  const columnCount = fields.length + (move ? 1 : 0) + (hasRowTools ? 1 : 0);

  return <ParameterTableFrame heading={heading} ariaLabel={ariaLabel} fields={fields} tools={tools} tableProps={tableProps}
    hasRowTools={hasRowTools} moving={move !== undefined} recordMove={recordMove}>
    {rootTarget && <DataTableRow
      {...(move ? recordMove.getTargetProps(rootTarget.key) : {})}
      dropPosition={recordMove.hoverTargetKey === rootTarget.key ? 'before' : undefined}
    >
      <DataTableCell colSpan={Math.max(1, columnCount)}>{rootTarget.label}
        {recordMove.choosingSourceKey && recordMove.canChooseTarget(rootTarget.key) && <button type="button" onClick={() => recordMove.chooseTarget(rootTarget.key)}>Выбрать: {rootTarget.label}</button>}
      </DataTableCell>
    </DataTableRow>}
    {visible.map(({ node, depth }) => {
      const record = node.record;
      const source = move?.rows.find(row => row.key === record.key);
      const targetsByKey = new Map<string, { key: string; label: string; choose: () => void }>();
      if (recordMove.choosingSourceKey === record.key) {
        for (const target of source?.targets ?? []) {
          if (target.key !== rootTarget?.key && !nodeByKey.has(target.key)) continue;
          if (!targetsByKey.has(target.key)) targetsByKey.set(target.key, {
            key: target.key,
            label: target.label,
            choose: () => recordMove.chooseTarget(target.key),
          });
        }
      }
      const targets = [...targetsByKey.values()];
      return <ParameterRecord
        key={record.key}
        fields={fields}
        record={record}
        getInputRef={getInputRef}
        showTools={hasRowTools}
        showMove={move !== undefined}
        dropTarget={recordMove.hoverTargetKey === record.key}
        textControlClassName={textControlClassName}
        checkboxClassName={checkboxClassName}
        targetProps={move ? recordMove.getTargetProps(record.key) : undefined}
        hierarchy={{ depth, expanded: expandedKeys.has(record.key), hasChildren: Boolean(node.children?.length), label: node.expansionLabel ?? 'группу', toggle: () => onToggle(record.key) }}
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
    })}
  </ParameterTableFrame>;
}
