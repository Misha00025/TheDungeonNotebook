import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { isLosslessNumber } from 'lossless-json';
import type { JsonValue, ViewNode, WidgetNode, WidgetSource } from './types';
import { parseJson, stringifyJson } from './json';
import { Button, FieldFeedback, FieldSet, Input, Select, Textarea } from '@tdn/shared';
import commonStyles from '@tdn/shared/styles/common.module.css';
import styles from './Workspace.module.css';
import { useDirtyDraft } from './Workspace';
import { useConfirmation } from './useConfirmation';

type Props = { roots: ViewNode[]; onChange: (roots: ViewNode[]) => void; disabled?: boolean; onValidityChange?: (valid: boolean) => void; resetKey?: number };
type Row = { id: string; node: ViewNode; children: Row[]; paramsText: string; paramsError?: string };
const makeRows = (nodes: ViewNode[]): Row[] => nodes.map(node => ({ id: crypto.randomUUID(), node, children: makeRows(node.children), paramsText: stringifyJson(node.params, 2) }));
const walk = (rows: Row[], visit: (row: Row) => void) => rows.forEach(row => { visit(row); walk(row.children, visit); });
const flatten = (rows: Row[]): ViewNode[] => rows.map(row => {
  const base = { ...row.node, params: row.paramsError ? row.node.params : parseJson(row.paramsText), children: flatten(row.children) };
  return base;
});
const semantic = (rows: Row[]): unknown => rows.map(({ node, children, paramsText }) => [node.nodeKey, node.title, node.kind, paramsText, node.kind === 'widget' ? node.sources : null, node.kind === 'widget' ? node.format : null, semantic(children)]);
const makeNode = (kind: 'layout' | 'widget'): Row => {
  const base = { nodeKey: '', title: '', params: { direction: 'column' } as JsonValue, children: [] as ViewNode[] };
  const node: ViewNode = kind === 'layout' ? { ...base, kind } : { ...base, kind, sources: [], format: '' };
  return { id: crypto.randomUUID(), node, children: [], paramsText: '{\n  "direction": "column"\n}' };
};

export const ViewTreeEditor: React.FC<Props> = ({ roots, onChange, disabled = false, onValidityChange, resetKey = 0 }) => {
  const confirmation = useConfirmation();
  const owner = useId();
  const [rows, setRows] = useState(() => makeRows(roots));
  const rowsRef = useRef(rows);
  const disabledRef = useRef(disabled);
  rowsRef.current = rows;
  disabledRef.current = disabled;
  useEffect(() => { confirmation.cancel(); }, [resetKey]);
  const initial = useRef({ resetKey, roots });
  const baseline = useRef(makeRows(roots));
  const callback = useRef(onValidityChange);
  const [validityRevision, setValidityRevision] = useState(0);
  useEffect(() => { callback.current = onValidityChange; }, [onValidityChange]);
  useEffect(() => {
    if (initial.current.resetKey === resetKey) return;
    initial.current = { resetKey, roots };
    const next = makeRows(roots);
    baseline.current = makeRows(roots);
    setRows(next);
  }, [resetKey, roots]);
  const duplicateKeys = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    walk(rows, row => {
      const key = row.node.nodeKey.trim();
      if (!key) return;
      if (seen.has(key)) duplicates.add(key);
      else seen.add(key);
    });
    return duplicates;
  }, [rows]);
  const duplicate = duplicateKeys.size > 0;
  const valid = !duplicate && (() => { let okay = true; walk(rows, row => { if (row.paramsError) okay = false; }); return okay; })();
  useEffect(() => { callback.current?.(valid); }, [valid, validityRevision]);
  useDirtyDraft(`view-tree-${owner}`, stringifyJson(semantic(rows)) !== stringifyJson(semantic(baseline.current)));
  const publish = (next: Row[]) => { setRows(next); setValidityRevision(value => value + 1); onChange(flatten(next)); };
  const findRow = (currentRows: Row[], id: string): Row | undefined => {
    for (const row of currentRows) {
      if (row.id === id) return row;
      const nested = findRow(row.children, id);
      if (nested) return nested;
    }
    return undefined;
  };
  const replaceRow = (currentRows: Row[], id: string, update: (row: Row) => Row): Row[] => currentRows.map(row => row.id === id
    ? update(row)
    : { ...row, children: replaceRow(row.children, id, update) });
  const removeRow = (currentRows: Row[], id: string): Row[] => currentRows
    .filter(row => row.id !== id)
    .map(row => ({ ...row, children: removeRow(row.children, id) }));
  const replaceNodeById = (id: string, node: ViewNode) => {
    const currentRows = rowsRef.current;
    if (!findRow(currentRows, id) || disabledRef.current) return;
    publish(replaceRow(currentRows, id, row => ({ ...row, node })));
  };
  const removeNodeById = (id: string) => {
    const currentRows = rowsRef.current;
    if (!findRow(currentRows, id) || disabledRef.current) return;
    publish(removeRow(currentRows, id));
  };
  const mutate = (path: number[], action: (list: Row[], index: number) => Row[]) => {
    const change = (list: Row[], depth: number): Row[] => depth === path.length - 1 ? action(list, path[depth]) : list.map((row, index) => index === path[depth] ? { ...row, children: change(row.children, depth + 1) } : row);
    publish(change(rows, 0));
  };
  const setAt = (path: number[], update: (row: Row) => Row) => {
    const change = (list: Row[], depth: number): Row[] => list.map((row, index) => index !== path[depth] ? row : depth === path.length - 1 ? update(row) : { ...row, children: change(row.children, depth + 1) });
    return change(rows, 0);
  };
  const renderRows = (list: Row[], path: number[] = []): React.ReactNode => list.map((row, index) => {
     const at = [...path, index]; const node = row.node; const nodeLabel = node.title || `Узел ${index + 1}`; const nodeGroupLabel = node.title ? `Узел ${node.title}` : nodeLabel;
    const update = (patch: Partial<ViewNode>) => publish(setAt(at, item => ({ ...item, node: { ...item.node, ...patch } as ViewNode })));
    const replaceNode = (next: ViewNode) => publish(setAt(at, item => ({ ...item, node: next })));
    const paramChange = (text: string) => {
      let paramsError: string | undefined; let params = node.params;
      try { params = parseJson(text); } catch (error) { paramsError = error instanceof Error ? error.message : String(error); }
      publish(setAt(at, item => ({ ...item, paramsText: text, paramsError, node: paramsError ? item.node : { ...item.node, params } as ViewNode })));
    };
    const addSource = () => update({ sources: [...(node.kind === 'widget' ? node.sources : []), { kind: 'Base', fieldId: '' }] } as Partial<WidgetNode>);
     return <section className={commonStyles.card} key={row.id} aria-label={nodeGroupLabel}>
        <FieldSet disabled={disabled} className={styles.nodeFields} aria-label={`Поля узла ${nodeLabel}`}>
         <label className={commonStyles.formGroup}>Тип<Select variant="single-line" value={node.kind} onChange={event => {
          const kind = event.target.value as 'layout' | 'widget'; if (kind === node.kind) return;
           const converted: ViewNode = kind === 'layout' ? { kind, nodeKey: node.nodeKey, title: node.title, params: node.params, children: node.children } : { kind, nodeKey: node.nodeKey, title: node.title, params: node.params, children: node.children, sources: [], format: '' };
           if (node.kind === 'widget') {
             const targetId = row.id;
             confirmation.confirm({
               title: 'Преобразовать Widget в Layout?',
               message: 'Преобразовать в Layout и удалить источники и формат?',
               confirmLabel: 'Преобразовать',
               onConfirm: () => {
                 const current = findRow(rowsRef.current, targetId);
                 if (disabledRef.current || !current || current.node.kind !== 'widget') return;
                 const next: ViewNode = { kind: 'layout', nodeKey: current.node.nodeKey, title: current.node.title, params: current.node.params, children: current.node.children };
                 replaceNodeById(targetId, next);
               },
             });
             return;
           }
           replaceNode(converted);
         }}><option value="layout">Layout</option><option value="widget">Widget</option></Select></label>
          <label className={commonStyles.formGroup}>nodeKey<FieldFeedback getError={() => duplicateKeys.has(node.nodeKey.trim()) ? 'Этот ключ уже используется.' : undefined}>{feedback => <Input ref={feedback.ref} variant="single-line" value={node.nodeKey} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => update({ nodeKey: event.target.value })} />}</FieldFeedback></label>
          <label className={commonStyles.formGroup}>Заголовок<Input variant="single-line" value={node.title} onChange={event => update({ title: event.target.value })} /></label>
          <label className={commonStyles.formGroup}>Параметры (JSON)<FieldFeedback getError={() => row.paramsError ? 'Некорректный JSON. Проверьте параметры.' : undefined}>{feedback => <Textarea ref={feedback.ref} variant="multiline" value={row.paramsText} aria-describedby={feedback['aria-describedby']} aria-invalid={feedback['aria-invalid']} onChange={event => paramChange(event.target.value)} />}</FieldFeedback></label>
          {node.params !== null && typeof node.params === 'object' && !Array.isArray(node.params) && !isLosslessNumber(node.params) && !row.paramsError && <label className={commonStyles.formGroup}>Направление<Select variant="single-line" value={(node.params as Record<string, JsonValue>).direction === 'row' ? 'row' : 'column'} onChange={event => { try { const current = parseJson(row.paramsText); if (!current || typeof current !== 'object' || Array.isArray(current) || isLosslessNumber(current)) return; paramChange(stringifyJson({ ...current, direction: event.target.value }, 2)); } catch { return; } }}><option value="column">Колонка</option><option value="row">Строка</option></Select></label>}
        {node.kind === 'widget' && <>
            <label className={commonStyles.formGroup}>Формат<Textarea variant="multiline" value={node.format} onChange={event => update({ format: event.target.value } as Partial<WidgetNode>)} /></label>
          <p>Формат сохраняется как непрозрачный текст; синтаксис проверяется только в предпросмотре.</p>
          {node.sources.map((source, sourceIndex) => <div className={styles.grid} role="group" aria-label={`Источник ${sourceIndex + 1}`} key={`${row.id}-source-${sourceIndex}`}>
              <label>Вид<Select variant="single-line" value={source.kind} onChange={event => { const sources = node.sources.map((item, i) => i === sourceIndex ? { ...item, kind: event.target.value as WidgetSource['kind'] } : item); update({ sources } as Partial<WidgetNode>); }}><option value="Base">Base</option><option value="Virtual">Virtual</option></Select></label>
              <label>Field ID<Input variant="single-line" value={source.fieldId} onChange={event => { const sources = node.sources.map((item, i) => i === sourceIndex ? { ...item, fieldId: event.target.value } : item); update({ sources } as Partial<WidgetNode>); }} /></label>
             <Button type="button" onClick={() => update({ sources: node.sources.filter((_, i) => i !== sourceIndex) } as Partial<WidgetNode>)}>Удалить источник</Button>
             <Button type="button" aria-label={`Источник ${sourceIndex + 1}: вверх`} disabled={sourceIndex === 0} onClick={() => { const sources = node.sources.slice(); [sources[sourceIndex - 1], sources[sourceIndex]] = [sources[sourceIndex], sources[sourceIndex - 1]]; update({ sources } as Partial<WidgetNode>); }}>↑</Button>
             <Button type="button" aria-label={`Источник ${sourceIndex + 1}: вниз`} disabled={sourceIndex === node.sources.length - 1} onClick={() => { const sources = node.sources.slice(); [sources[sourceIndex + 1], sources[sourceIndex]] = [sources[sourceIndex], sources[sourceIndex + 1]]; update({ sources } as Partial<WidgetNode>); }}>↓</Button>
           </div>)}<Button type="button" onClick={addSource}>Добавить источник</Button>
        </>}
       </FieldSet>
         <div className={styles.actions}><Button type="button" aria-label={`${nodeGroupLabel}: вверх`} disabled={disabled || index === 0} onClick={() => mutate(at, (items, i) => { const next = items.slice(); [next[i - 1], next[i]] = [next[i], next[i - 1]]; return next; })}>↑</Button><Button type="button" aria-label={`${nodeGroupLabel}: вниз`} disabled={disabled || index === list.length - 1} onClick={() => mutate(at, (items, i) => { const next = items.slice(); [next[i + 1], next[i]] = [next[i], next[i + 1]]; return next; })}>↓</Button><Button type="button" disabled={disabled} onClick={() => {
           const targetId = row.id;
           confirmation.confirm({
             title: 'Удалить узел?',
             message: 'Удалить узел и всё его содержимое?',
             confirmLabel: 'Удалить узел',
             onConfirm: () => removeNodeById(targetId),
           });
         }}>Удалить</Button></div>
      <h4>Дочерние узлы</h4>{renderRows(row.children, at)}
       <Button type="button" disabled={disabled} onClick={() => mutate(at, (items, i) => items.map((item, n) => n === i ? { ...item, children: [...item.children, makeNode('layout')] } : item))}>Добавить Layout</Button>
       <Button type="button" disabled={disabled} onClick={() => mutate(at, (items, i) => items.map((item, n) => n === i ? { ...item, children: [...item.children, makeNode('widget')] } : item))}>Добавить Widget</Button>
    </section>;
  });
  return <div>{confirmation.dialog}<h3>Дерево представления</h3>{duplicate && <p role="alert">nodeKey должен быть уникален во всём дереве.</p>}<div aria-live="polite" data-valid={valid} />{renderRows(rows)}<Button type="button" disabled={disabled} onClick={() => publish([...rows, makeNode('layout')])}>Добавить корневой Layout</Button><Button type="button" disabled={disabled} onClick={() => publish([...rows, makeNode('widget')])}>Добавить корневой Widget</Button></div>;
};
export default ViewTreeEditor;
