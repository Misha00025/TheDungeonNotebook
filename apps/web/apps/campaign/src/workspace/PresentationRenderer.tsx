import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isLosslessNumber } from 'lossless-json';
import type { ComputedSheet, FieldReference, JsonValue } from './types';
import { displayValue } from './json';
import { readParams, resourceColor, type FieldPart, type PresentationNode, type PresentationSurface, type PresentationTextMode } from './presentationModel';
import styles from './Presentation.module.css';
import { compileStatListCondition, compileStatListFormat } from './statListFormat';
import { PresentationCatalog } from './PresentationCatalog';
import { CharacteristicList } from './character-display/CharacteristicList';
import type { CharacteristicListItem } from './character-display/CharacteristicList';
import { CompositeIndicator } from './character-display/CompositeIndicator';
import { Resource } from './character-display/Resource';
import DisplayComponent from './character-display/DisplayComponent';
import { ViewGroup } from './character-display/ViewGroup';
import DisplayValue from './character-display/DisplayValue';
import { Button } from './CampaignSheetUI';

export type ResolvedField =
  | { status: 'value'; reference: FieldReference; label: string; value: JsonValue; valueType: string; options?: ComputedSheet['baseFields'][number]['options'] }
  | { status: 'missing'; reference: FieldReference; label: string; message: string; valueType?: string }
  | { status: 'diagnostic'; reference: FieldReference; label: string; message: string; valueType?: string }
  | { status: 'uncomputed'; reference: FieldReference; label: string; valueType: string };
export type PresentationDropPlacement = 'before' | 'after' | 'inside';
type DropMarker = (element: HTMLElement, placement: PresentationDropPlacement | null) => void;
export type PresentationRendererProps = {
  roots: PresentationNode[];
  sheet?: ComputedSheet;
  conditionSheet?: ComputedSheet;
  sample?: boolean;
  renderValue?: (reference: FieldReference, label: string, display?: React.ReactNode, numericPrefix?: string, textMode?: PresentationTextMode) => React.ReactNode;
  onDropNode?: (targetKey: string, placement: PresentationDropPlacement, event: React.DragEvent) => void;
  renderNodeActions?: (node: PresentationNode) => React.ReactNode;
  surface?: PresentationSurface;
};

const isNumeric = (value: JsonValue): boolean => typeof value === 'number' ? Number.isFinite(value) : isLosslessNumber(value) && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(String(value));
const numericType = (type: string | undefined): boolean => type === 'Integer' || type === 'Number';
const valueLayoutForType = (type: string | undefined): CharacteristicListItem['valueLayout'] => numericType(type) ? 'numeric' : type === 'Boolean' ? 'boolean' : 'text';
const fieldTitle = (field: { title: string; key: string }) => field.title || field.key;
const longestWordLength = (text: string): number => Math.max(0, ...text.split(/\s+/).map(word => word.length));
const characteristicMinWidth = (values: readonly { label: string; value: string }[]): string => {
  const contentWidth = values.reduce((widest, item) => Math.max(
    widest,
    longestWordLength(item.label) + longestWordLength(item.value) + 1,
  ), 0);
  return `max(8rem, calc(${contentWidth}ch + var(--tdn-space-2) + var(--tdn-space-3) + var(--tdn-space-3)))`;
};

const TextFieldDisplay: React.FC<{
  text: string;
  mode: PresentationTextMode;
  fontSize: number;
  visibleLines: number;
  renderValue?: PresentationRendererProps['renderValue'];
  reference?: FieldReference;
  title: string;
  editable: boolean;
  storedNewlines: boolean;
}> = ({ text, mode, fontSize, visibleLines, renderValue, reference, title, editable, storedNewlines }) => {
  const probeRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const multiline = mode === 'multiline' || storedNewlines;
  const display = text === '' && mode === 'single-line' ? '' : <span className={`${multiline ? styles.textFieldMultiline : styles.textFieldSingleLine} ${multiline && !expanded ? styles.textFieldClamped : ''}`} style={multiline ? { fontSize, '--visible-lines': visibleLines } as React.CSSProperties : { fontSize }}>{text}</span>;
  useEffect(() => {
    setExpanded(false);
  }, [text, fontSize, visibleLines, mode]);
  useEffect(() => {
    const probe = probeRef.current;
    if (!probe || !multiline) { setOverflow(false); return; }
    const measure = () => setOverflow(probe.scrollHeight > probe.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [text, fontSize, visibleLines, multiline]);
  const visible = editable && reference && renderValue ? renderValue(reference, title, display, '', mode) ?? display : display;
  return <div className={styles.textFieldDisplay}>
    {visible}
    {multiline && <span ref={probeRef} aria-hidden="true" className={`${styles.textFieldMultiline} ${styles.textFieldClampProbe}`} style={{ fontSize, '--visible-lines': visibleLines } as React.CSSProperties}>{text}</span>}
    {overflow && <Button type="button" className={styles.textFieldExpand} onClick={() => setExpanded(value => !value)}>{expanded ? 'Свернуть' : 'Показать полностью'}</Button>}
  </div>;
};

function defaultValueText(resolved: Extract<ResolvedField, { status: 'value' }>): string {
  const { value, valueType, options } = resolved;
  if (valueType === 'SingleChoice') {
    if (value === null || value === '') return 'Не выбрано';
    return typeof value === 'string'
      ? options?.find(option => option.optionKey === value)?.title ?? 'Неизвестный вариант'
      : 'Неизвестный вариант';
  }
  if (valueType === 'MultiChoice') {
    if (value === null || value === '' || Array.isArray(value) && value.length === 0) return 'Не выбрано';
    if (!Array.isArray(value)) return 'Неизвестный вариант';
    return value.map(item => typeof item === 'string'
      ? options?.find(option => option.optionKey === item)?.title ?? 'Неизвестный вариант'
      : 'Неизвестный вариант').join(', ');
  }
  if (value === null) return '—';
  if (valueType === 'String' && value === '') return '';
  return displayValue(value);
}

export function resolveField(sheet: ComputedSheet | undefined, reference: FieldReference, sample = false): ResolvedField {
  if (!sheet) return { status: 'missing', reference, label: 'Характеристика', message: 'Данные листа недоступны.' };
  if (reference.kind === 'Base') {
    const field = sheet.baseFields.find(item => item.id === reference.fieldId);
    if (!field) return { status: 'missing', reference, label: 'Характеристика', message: '—' };
    return { status: 'value', reference, label: fieldTitle(field), value: field.effectiveValue, valueType: field.valueType, options: field.options };
  }
  const field = sheet.virtualFields.find(item => item.id === reference.fieldId);
  if (!field) return { status: 'missing', reference, label: 'Характеристика', message: '—' };
  if (field.diagnostic) return { status: 'diagnostic', reference, label: fieldTitle(field), message: 'Не удалось вычислить характеристику.', valueType: field.resultType };
  if (sample && field.value === null) return { status: 'uncomputed', reference, label: fieldTitle(field), valueType: field.resultType };
  return { status: 'value', reference, label: fieldTitle(field), value: field.value, valueType: field.resultType };
}

function displayResolved(resolved: ResolvedField, sample: boolean): React.ReactNode {
  if (sample) {
    if (resolved.status === 'missing') return <span className={styles.placeholder}>Выберите характеристику</span>;
    if (resolved.status === 'diagnostic') return <span className={styles.diagnostic}>Недоступно</span>;
    if (resolved.status === 'uncomputed') return <span className={styles.placeholder}>—</span>;
    return <span className={styles.value}>{resolved.reference.kind === 'Base' ? defaultValueText(resolved) : displayValue(resolved.value)}</span>;
  }
  if (resolved.status === 'missing') return <span className={styles.placeholder}>{resolved.message}</span>;
  if (resolved.status === 'diagnostic') return <span className={styles.diagnostic}>{resolved.message}</span>;
  if (resolved.status === 'uncomputed') return <span className={styles.placeholder}>—</span>;
  return <span className={styles.value}>{resolved.valueType === 'String' && resolved.value === '' ? '' : displayValue(resolved.value)}</span>;
}

function valueForPart(part: FieldPart, sheet: ComputedSheet | undefined, sample: boolean): { text?: string; label?: string; error?: string } {
  if ('text' in part) return { text: part.text };
  const result = resolveField(sheet, part.source, sample);
  if (result.status === 'missing') return { label: result.label, error: result.message };
  if (result.status === 'diagnostic') return { label: result.label, error: result.message };
  if (result.status === 'uncomputed') return { label: result.label, text: '—' };
  if (part.signed) {
    if (sample && result.value === null) return { label: result.label, text: '—' };
    if ((result.valueType !== 'Integer' && result.valueType !== 'Number') || !isNumeric(result.value)) return { label: result.label, error: 'Источник не является числом.' };
    const text = String(result.value);
    return { label: result.label, text: text.startsWith('-') || text.startsWith('+') ? text : `+${text}` };
  }
  if (sample && result.reference.kind === 'Base') return { label: result.label, text: defaultValueText(result) };
  return { label: result.label, text: result.valueType === 'String' && result.value === '' ? '' : displayValue(result.value) };
}

const NodeContent: React.FC<{ node: PresentationNode; sheet?: ComputedSheet; conditionSheet?: ComputedSheet; sample: boolean; surface: PresentationSurface; renderValue?: PresentationRendererProps['renderValue']; onDropNode?: PresentationRendererProps['onDropNode']; onDropMarker?: DropMarker; renderNodeActions?: PresentationRendererProps['renderNodeActions']; orientation?: 'row' | 'column'; alignCompact?: boolean }> = React.memo(({ node, sheet, conditionSheet, sample, surface, renderValue, onDropNode, onDropMarker, renderNodeActions, orientation, alignCompact = false }) => {
  const read = useMemo(() => readParams(node.params), [node.params]);
  const params = read.status === 'supported' ? read.params : undefined;
  const statFormat = useMemo(() => params?.type === 'stat-list' ? compileStatListFormat(params.format, params.expressions) : undefined, [node.params]);
  const statCondition = useMemo(() => params?.type === 'stat-list' ? compileStatListCondition(params.condition) : undefined, [node.params]);
  const placementAt = (element: HTMLElement, event: Pick<React.DragEvent, 'clientX' | 'clientY'>): PresentationDropPlacement => {
    const rect = element.getBoundingClientRect();
    const horizontal = orientation === 'row';
    const ratio = horizontal ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
    return params?.type === 'group' ? ratio < .25 ? 'before' : ratio > .75 ? 'after' : 'inside' : ratio < .5 ? 'before' : 'after';
  };
  const onDropOver = (event: React.DragEvent<HTMLElement>) => {
    if (!onDropNode || !onDropMarker) return;
    if (!Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) { onDropMarker(event.currentTarget, null); return; }
    event.preventDefault();
    event.stopPropagation();
    onDropMarker(event.currentTarget, placementAt(event.currentTarget, event));
  };
  const body = useMemo(() => {
  let content: React.ReactNode = null;
  if (params?.type === 'group') {
    const alignCompactChildren = node.children.length >= 2 && node.children.every(child => {
      const childRead = readParams(child.params);
      return childRead.status === 'supported' && childRead.type === 'resource' && childRead.params.size === 'compact';
    });
    const childOrientation = params.direction === 'row' || params.columns === 1 ? 'column' : 'row';
    content = <ViewGroup
      title={params.appearance === 'invisible' ? undefined : node.title || undefined}
      appearance={params.appearance}
      direction={params.direction === 'row' ? 'horizontal' : params.columns > 1 ? 'grid' : 'vertical'}
      minItemWidth="12rem"
      columns={params.columns}
      gap={params.gap}
      density={surface === 'page' ? 'default' : 'compact'}
    >
      {node.children.map(child => <NodeContent key={child.nodeKey} node={child} sheet={sheet} conditionSheet={conditionSheet} sample={sample} surface={surface} renderValue={renderValue} onDropNode={onDropNode} onDropMarker={onDropMarker} renderNodeActions={renderNodeActions} orientation={childOrientation} alignCompact={alignCompactChildren} />)}
    </ViewGroup>;
  } else if (params?.type === 'composite') {
    const primary = params.primary && params.primary.kind === 'Base' && params.parts.some(part => 'source' in part && part.source.kind === 'Base' && part.source.fieldId === params.primary?.fieldId) ? params.primary : null;
    const primaryResult = primary ? resolveField(sheet, primary, sample) : undefined;
     const primaryPartIndex = primary ? params.parts.findIndex(part => 'source' in part && part.source.kind === 'Base' && part.source.fieldId === primary.fieldId) : -1;
     const renderEditable = Boolean(primary && primaryResult?.status === 'value' && renderValue && primaryPartIndex >= 0);
      const partsContent = params.parts.map((part, index) => {
          const value = valueForPart(part, sheet, sample);
         if ('text' in part) return <React.Fragment key={`text-${index}`}>{part.text}</React.Fragment>;
           const displayed = value.error
              ? <span className={styles.diagnostic}>{value.error}</span>
              : value.text !== undefined
                 ? value.text === '' ? '' : <DisplayValue>{value.text}</DisplayValue>
               : sample ? <span className={styles.placeholder}>Выберите характеристику</span> : value.error;
          if (renderEditable && !sample && index === primaryPartIndex && primary && primaryResult?.status === 'value') {
              const primaryEditor = renderValue!(primary, primaryResult.label, displayed, part.signed && !String(primaryResult.value).startsWith('-') && !String(primaryResult.value).startsWith('+') ? '+' : '');
              return <React.Fragment key={`source-${index}`}>{primaryEditor ?? displayed}</React.Fragment>;
          }
          return <React.Fragment key={`source-${index}`}>{displayed}</React.Fragment>;
        });
      const compositeParts = params.parts.map((_, index) => {
        const content = partsContent[index];
        return {
          id: `part-${index}`,
          value: content,
        };
      });
        content = <CompositeIndicator label={node.title || 'Показатель'} parts={compositeParts} size={params.size} layout="inline" surface={params.size === 'compact' ? 'plain' : 'subtle'} />;
  } else if (params?.type === 'resource') {
    const current = params.current ? resolveField(sheet, params.current, sample) : undefined;
    const maximum = params.maximum ? resolveField(sheet, params.maximum, sample) : undefined;
    const currentNumeric = current?.status === 'value' && numericType(current.valueType);
    const maximumNumeric = maximum?.status === 'value' && numericType(maximum.valueType);
    const currentEditable = Boolean(!sample && params.current?.kind === 'Base' && currentNumeric && renderValue);
    const maximumEditable = Boolean(!sample && params.maximum?.kind === 'Base' && maximumNumeric && renderValue);
    const currentValue = current?.status === 'value' ? current.value : undefined;
    const maximumValue = maximum?.status === 'value' ? maximum.value : undefined;
    const numericCurrent = currentValue !== undefined && isNumeric(currentValue) ? Number(String(currentValue)) : undefined;
    const numericMaximum = maximumValue !== undefined && isNumeric(maximumValue) ? Number(String(maximumValue)) : undefined;
    const hasValidMaximum = Boolean(currentNumeric && maximumNumeric && numericCurrent !== undefined && numericMaximum !== undefined && Number.isFinite(numericCurrent) && Number.isFinite(numericMaximum) && numericMaximum > 0);
    const barWidth = hasValidMaximum && numericCurrent !== undefined && numericMaximum !== undefined ? Math.max(0, Math.min(100, numericCurrent / numericMaximum * 100)) : undefined;
      const currentEditor = currentEditable && params.current && current?.status === 'value' ? renderValue!(params.current, current.label, displayResolved(current, sample)) : undefined;
      const maximumEditor = maximumEditable && params.maximum && maximum?.status === 'value' ? renderValue!(params.maximum, maximum.label, displayResolved(maximum, sample)) : undefined;
     const hasCurrentEditor = currentEditor !== undefined && currentEditor !== null;
     const hasMaximumEditor = maximumEditor !== undefined && maximumEditor !== null;
        content = <Resource
          label={node.title || 'Ресурс'}
          size={params.size}
           surface={params.size === 'compact' ? 'plain' : 'subtle'}
          value={current?.status === 'value' && !currentNumeric ? <span className={styles.diagnostic}>Для ресурса нужна числовая характеристика.</span> : hasCurrentEditor ? currentEditor : current ? displayResolved(current, sample) : <span className={styles.placeholder}>Выберите характеристику</span>}
          secondaryValue={params.maximum ? maximum?.status === 'value' && !maximumNumeric ? <span className={styles.diagnostic}>Максимум должен быть числовым.</span> : hasMaximumEditor ? maximumEditor : maximum ? displayResolved(maximum, sample) : <span className={styles.placeholder}>Максимум недоступен</span> : undefined}
         progress={params.showBar && hasValidMaximum && barWidth !== undefined ? { value: barWidth / 100, label: sample ? 'Образец соотношения текущего значения и максимума' : 'Соотношение текущего значения и максимума', variant: 'default', ...(params.colorScale ? { fillColor: resourceColor(params.colorScale, barWidth / 100) } : {}) } : undefined}
         alignCompact={alignCompact}
        />;
    } else if (params?.type === 'text-field') {
      const resolved = params.source ? resolveField(sheet, params.source, sample) : undefined;
      const textField = resolved?.status === 'value' && resolved.valueType === 'String' ? resolved : undefined;
      const text = textField ? sample && textField.reference.kind === 'Base' ? defaultValueText(textField) : displayValue(textField.value) : '';
      const hasStoredNewlines = Boolean(params.mode === 'single-line' && textField && typeof textField.value === 'string' && /[\r\n]/.test(textField.value));
      const title = node.title || resolved?.label || 'Текстовое поле';
      const editable = !sample && params.source?.kind === 'Base' && Boolean(textField && renderValue) && !hasStoredNewlines;
       const display = <TextFieldDisplay text={text} mode={params.mode} fontSize={params.fontSize} visibleLines={params.visibleLines} renderValue={renderValue} reference={params.source ?? undefined} title={title} editable={editable} storedNewlines={hasStoredNewlines} />;
      const value = !params.source
        ? <span className={styles.placeholder}>Выберите текстовое поле.</span>
         : !resolved || resolved.status !== 'value'
            ? <span className={styles.placeholder}>{resolved?.status === 'missing' ? resolved.message : resolved?.status === 'diagnostic' ? resolved.message : 'Текстовое поле недоступно.'}</span>
          : !textField
            ? <span className={styles.placeholder}>Источник не является текстовым полем.</span>
            : hasStoredNewlines
              ? <>{display}<span className={styles.placeholder}>Для редактирования выберите многострочный режим.</span></>
              : display;
      content = <DisplayComponent className={styles.textFieldSurface} variant="surface">
        <h3 className={styles.nodeTitle}>{title}</h3>
        <div className={styles.textFieldValueArea} data-mode={hasStoredNewlines ? 'stored-multiline' : params.mode}>{value}</div>
      </DisplayComponent>;
    } else if (params?.type === 'choice') {
      const resolved = params.source ? resolveField(sheet, params.source, sample) : undefined;
      const choiceField = resolved?.status === 'value' && resolved.reference.kind === 'Base' && (resolved.valueType === 'SingleChoice' || resolved.valueType === 'MultiChoice') ? resolved : undefined;
      const title = node.title || resolved?.label || 'Выбор';
      const text = choiceField
        ? choiceField.valueType === 'SingleChoice'
          ? choiceField.value === null || choiceField.value === '' ? 'Не выбрано' : typeof choiceField.value === 'string' ? choiceField.options?.find(option => option.optionKey === choiceField.value)?.title ?? 'Неизвестный вариант' : 'Неизвестный вариант'
          : choiceField.value === null || choiceField.value === '' || Array.isArray(choiceField.value) && choiceField.value.length === 0
            ? 'Не выбрано'
            : Array.isArray(choiceField.value) ? choiceField.value.map(item => typeof item === 'string' ? choiceField.options?.find(option => option.optionKey === item)?.title ?? 'Неизвестный вариант' : 'Неизвестный вариант').join(', ') : 'Неизвестный вариант'
        : '';
      const display = text === 'Не выбрано' || text === 'Неизвестный вариант' ? <span className={styles.placeholder}>{text}</span> : <span className={styles.value}>{text}</span>;
      const value = !params.source
        ? <span className={styles.placeholder}>Выберите поле с вариантами.</span>
         : !resolved || resolved.status !== 'value'
            ? <span className={styles.diagnostic}>{resolved?.status === 'missing' ? resolved.message : resolved?.status === 'diagnostic' ? resolved.message : 'Поле с вариантами недоступно.'}</span>
          : !choiceField
            ? <span className={styles.diagnostic}>Источник не является полем выбора.</span>
            : !sample && renderValue ? renderValue(params.source, title, display) ?? display : display;
      content = <DisplayComponent variant="surface">
        <h3 className={styles.nodeTitle}>{title}</h3>
        <div>{value}</div>
      </DisplayComponent>;
    } else if (params?.type === 'catalog') {
        content = <DisplayComponent variant="surface" className={styles.catalogSurface}>
          {node.title && <h3 className={styles.nodeTitle}>{node.title}</h3>}
          <PresentationCatalog kind={params.kind} condition={params.condition} sample={sample} attributeIds={params.attributeIds} />
        </DisplayComponent>;
   } else if (params?.type === 'stat-list') {
      const mainRows: CharacteristicListItem[] = [];
      const hiddenRows: CharacteristicListItem[] = [];
      const widthValues: { label: string; value: string }[] = [];
     params.entries.forEach((entry, index) => {
      const field = resolveField(sheet, entry.source, sample);
      const conditionField = resolveField(conditionSheet ?? sheet, entry.source, sample);
      const label = entry.label || field.label;
        const key = `${entry.source.kind}:${entry.source.fieldId}:${index}`;
        if (field.status !== 'value') {
              const plainValue = field.status === 'missing' || field.status === 'diagnostic'
               ? sample ? field.status === 'diagnostic' ? 'Недоступно' : 'Выберите характеристику' : field.message
                : '—';
              widthValues.push({ label, value: plainValue });
                mainRows.push({ id: key, label, value: displayResolved(field, sample), variant: 'compact', surface: 'subtle', valueLayout: valueLayoutForType(field.valueType) });
        return;
      }
       const sourceValue = field.value;
        const displayText = sample && field.reference.kind === 'Base' ? defaultValueText(field) : field.valueType === 'String' && field.value === '' ? '' : displayValue(field.value);
        const formatted = statFormat?.render(sourceValue, displayText) ?? { text: displayText };
        widthValues.push({ label, value: 'error' in formatted ? formatted.error : formatted.text });
        const valueDisplay = 'error' in formatted ? <span className={styles.diagnostic}>{formatted.error}</span> : formatted.text === '' ? '' : <DisplayValue>{formatted.text}</DisplayValue>;
       const predicate = sample
         ? statCondition?.test(sourceValue)
         : conditionField.status === 'value' ? statCondition?.test(conditionField.value) : undefined;
       const rowValue = predicate?.error && !statCondition?.error ? <>{valueDisplay}<span className={styles.diagnostic}>Условие отображения не удалось вычислить.</span></> : valueDisplay;
         const editableValue = !sample && entry.source.kind === 'Base' && renderValue ? renderValue(entry.source, label, rowValue) : undefined;
           const valueLayout = valueLayoutForType(field.valueType);
           const row: CharacteristicListItem = { id: key, label, value: editableValue ?? rowValue, variant: 'compact', surface: 'subtle', valueLayout };
      if (predicate?.matches === false) hiddenRows.push(row);
      else mainRows.push(row);
    });
         const minItemWidth = characteristicMinWidth(widthValues);
       content = <>
        {statCondition?.error && <p className={styles.diagnostic} role="status">{statCondition.error}</p>}
          <CharacteristicList items={mainRows.length ? mainRows : sample && params.entries.length === 0 ? [{ id: 'empty', label: '', value: <span className={styles.placeholder}>Выберите характеристику</span>, variant: 'compact', surface: 'subtle' }] : []} layout="grid" minItemWidth={minItemWidth} columns={params.columns} />
         {hiddenRows.length > 0 && <details><summary>Остальные характеристики ({hiddenRows.length})</summary><CharacteristicList items={hiddenRows} layout="grid" minItemWidth={minItemWidth} columns={params.columns} /></details>}
    </>;
  }
  return content;
      }, [node.params, node.children, node.title, sheet, conditionSheet, sample, surface, renderValue, onDropNode, onDropMarker, renderNodeActions, read, params, statFormat, statCondition, alignCompact]);
     const invisibleGroup = params?.type === 'group' && params.appearance === 'invisible';
    const invisibleGroupEditor = invisibleGroup && Boolean(renderNodeActions);
    const emptyGroupEditor = params?.type === 'group' && node.children.length === 0 && Boolean(renderNodeActions);
      const nestedChildren = params?.type !== 'group' && node.children.length > 0 ? <div className={styles.children}>{node.children.map(child => <NodeContent key={child.nodeKey} node={child} sheet={sheet} conditionSheet={conditionSheet} sample={sample} surface={surface} renderValue={renderValue} onDropNode={onDropNode} onDropMarker={onDropMarker} renderNodeActions={renderNodeActions} />)}</div> : null;
  const handleDrop = (event: React.DragEvent<HTMLElement>) => {
    event.stopPropagation();
    const ownMime = Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation');
    if (!onDropNode || !onDropMarker || !ownMime) { onDropMarker?.(event.currentTarget, null); return; }
    event.preventDefault();
    onDropNode(node.nodeKey, placementAt(event.currentTarget, event), event);
    onDropMarker(event.currentTarget, null);
  };
  const handleDragLeave = (event: React.DragEvent<HTMLElement>) => {
    event.stopPropagation();
    const related = event.relatedTarget;
    if (!(related instanceof Node) || !event.currentTarget.contains(related)) onDropMarker?.(event.currentTarget, null);
  };
    const sharedNode = params?.type === 'resource' || params?.type === 'composite' || params?.type === 'stat-list' || params?.type === 'catalog' || params?.type === 'text-field' || params?.type === 'choice';
    return <article className={`${styles.node} ${params?.type === 'group' ? styles.groupNode : ''} ${sharedNode ? styles.sharedNode : ''} ${invisibleGroup ? invisibleGroupEditor ? styles.invisibleGroupEditor : styles.invisibleGroup : ''} ${emptyGroupEditor ? styles.emptyGroupEditor : ''} ${surface !== 'page' ? styles.compactSurface : ''}`} data-node-type={params?.type} data-drop-axis={orientation === 'row' ? 'x' : 'y'} tabIndex={renderNodeActions ? 0 : undefined} draggable={Boolean(onDropNode)} aria-label={node.title || 'Компонент отображения'} onDragStart={event => { event.stopPropagation(); if (onDropNode) event.dataTransfer.setData('application/x-tdn-presentation', JSON.stringify({ kind: 'node', nodeKey: node.nodeKey })); }} onDragOver={onDropOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {renderNodeActions && <div className={styles.nodeControls} role="group" aria-label="Действия компонента" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()} onDragStart={event => { event.preventDefault(); event.stopPropagation(); }} onDragOver={event => event.stopPropagation()} onDragLeave={event => event.stopPropagation()} onDrop={event => { event.preventDefault(); event.stopPropagation(); const nodeElement = event.currentTarget.parentElement; if (nodeElement instanceof HTMLElement) onDropMarker?.(nodeElement, null); }} onDragEnd={event => event.stopPropagation()}>{renderNodeActions(node)}</div>}
       {node.title && (invisibleGroup ? invisibleGroupEditor : params?.type !== 'group' && params?.type !== 'resource' && params?.type !== 'composite' && params?.type !== 'catalog' && params?.type !== 'text-field' && params?.type !== 'choice') && <h3 className={styles.nodeTitle}>{node.title}</h3>}
      {read.status !== 'supported' ? <p className={styles.diagnostic} role="status">{read.message}</p> : <>{body}{nestedChildren}</>}
            {read.status !== 'supported' && node.children.length > 0 && <div className={styles.children}>{node.children.map(child => <NodeContent key={child.nodeKey} node={child} sheet={sheet} conditionSheet={conditionSheet} sample={sample} surface={surface} renderValue={renderValue} onDropNode={onDropNode} onDropMarker={onDropMarker} renderNodeActions={renderNodeActions} />)}</div>}
   </article>;
});

const PresentationRenderer: React.FC<PresentationRendererProps> = React.memo(({ roots, sheet, conditionSheet, sample = false, surface = 'page', renderValue, onDropNode, renderNodeActions }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);
  const markDrop = useCallback((element: HTMLElement, placement: PresentationDropPlacement | null) => {
    if (placement === null) {
      const active = activeTargetRef.current;
      if (active && (active === element || element.contains(active))) {
        active.removeAttribute('data-drop-placement');
        activeTargetRef.current = null;
      }
      return;
    }
    if (activeTargetRef.current !== element) {
      activeTargetRef.current?.removeAttribute('data-drop-placement');
      activeTargetRef.current = element;
    }
    if (element.getAttribute('data-drop-placement') !== placement) element.setAttribute('data-drop-placement', placement);
  }, []);
  useEffect(() => {
    if (!onDropNode) return;
    const clear = () => { const active = activeTargetRef.current; if (active) markDrop(active, null); };
    const handleDragOver = (event: DragEvent) => {
      const target = event.target;
      const inside = target instanceof Node && Boolean(rootRef.current?.contains(target));
      const ownMime = Array.from(event.dataTransfer?.types ?? []).includes('application/x-tdn-presentation');
      if (!inside || !ownMime) clear();
    };
    document.addEventListener('dragover', handleDragOver, true);
    document.addEventListener('drop', clear, true);
    document.addEventListener('dragend', clear, true);
    return () => {
      document.removeEventListener('dragover', handleDragOver, true);
      document.removeEventListener('drop', clear, true);
      document.removeEventListener('dragend', clear, true);
      clear();
    };
  }, [onDropNode, markDrop]);
  const marker = onDropNode ? markDrop : undefined;
   return <div className={`${styles.roots} ${surface !== 'page' ? styles.compactRoots : ''}`} data-surface={surface} ref={rootRef}>
       {roots.map(node => <NodeContent key={node.nodeKey} node={node} sheet={sheet} conditionSheet={conditionSheet} sample={sample} surface={surface} orientation={surface === 'page' ? 'column' : 'row'} renderValue={renderValue} onDropNode={onDropNode} onDropMarker={marker} renderNodeActions={renderNodeActions} />)}
  </div>;
});

export default PresentationRenderer;
