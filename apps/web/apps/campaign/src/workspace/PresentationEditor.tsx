import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isLosslessNumber } from 'lossless-json';
import type { ComputedSheet, FieldReference, JsonValue } from './types';
import { stringifyJson } from './json';
import { duplicateNode, findNode, insertNode, isValidResourceColorScale, makeNode, moveNode, patchNodeParams, readParams, removeTreeNode, updateNode, type FieldPart, type JsonFieldReference, type PresentationNode, type PresentationType, type ResourceColorScale } from './presentationModel';
import PresentationRenderer, { type PresentationDropPlacement } from './PresentationRenderer';
import styles from './Presentation.module.css';
import Button from '@tdn/shared/ui/Buttons/Button';
import IconButton from '@tdn/shared/ui/Buttons/IconButton/IconButton';
import Checkbox from '@tdn/shared/ui/Form/Checkbox';
import { Field, Input, Select, StatePanel } from '@tdn/shared';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { compileStatListCondition, compileStatListFormat } from './statListFormat';
import PresentationSurfaceFrame from './PresentationSurfaceFrame';
import type { PresentationSurface } from './presentationModel';
import { PresentationCatalogSettings } from './PresentationCatalog';
import { useConfirmation } from './useConfirmation';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

export type PresentationEditorProps = { roots: PresentationNode[]; onChange: (roots: PresentationNode[]) => void; sheet?: ComputedSheet; choicesSheet?: ComputedSheet; sample?: boolean; disabled?: boolean; surface?: PresentationSurface; previewName?: string; previewDescription?: string; campaignId?: number };
type FieldOption = { reference: FieldReference; value: string; label: string; numeric: boolean; text: boolean; selectable: boolean; choice: boolean };
type SettingsPatch = { nodeKey: string; title: string; params: JsonValue };
const palette: { type: PresentationType; label: string }[] = [
  { type: 'group', label: 'Группа' },
  { type: 'composite', label: 'Составной показатель' },
  { type: 'text-field', label: 'Текстовое поле' },
  { type: 'choice', label: 'Выбор' },
  { type: 'resource', label: 'Ресурс' },
  { type: 'catalog', label: 'Каталог' },
  { type: 'stat-list', label: 'Список характеристик' },
];
const referenceValue = (reference?: FieldReference) => reference ? `${reference.kind}:${encodeURIComponent(reference.fieldId)}` : '';
const parseReference = (value: string): FieldReference | null => {
  const split = value.indexOf(':');
  if (split < 0) return null;
  const kind = value.slice(0, split);
  try { return (kind === 'Base' || kind === 'Virtual') ? { kind, fieldId: decodeURIComponent(value.slice(split + 1)) } : null; } catch { return null; }
};
const asJsonReference = (reference: FieldReference) => ({ kind: reference.kind, fieldId: reference.fieldId });
const isJsonObject = (value: JsonValue): value is { [key: string]: JsonValue } => typeof value === 'object' && value !== null && !Array.isArray(value) && !isLosslessNumber(value);
const reorder = <T,>(items: T[], index: number, offset: number): T[] => {
  const nextIndex = index + offset;
  if (nextIndex < 0 || nextIndex >= items.length) return items;
  const next = [...items]; const [item] = next.splice(index, 1); next.splice(nextIndex, 0, item); return next;
};
const locate = (roots: PresentationNode[], key: string, parentKey: string | null = null): { parentKey: string | null; index: number; siblings: PresentationNode[] } | undefined => {
  for (let index = 0; index < roots.length; index++) {
    if (roots[index].nodeKey === key) return { parentKey, index, siblings: roots };
    const nested = locate(roots[index].children, key, roots[index].nodeKey);
    if (nested) return nested;
  }
  return undefined;
};
const eventPayload = (event: React.DragEvent): { kind: 'palette'; type: PresentationType } | { kind: 'node'; nodeKey: string } | null => {
  try {
    const value = JSON.parse(event.dataTransfer.getData('application/x-tdn-presentation')) as { kind?: string; type?: string; nodeKey?: string };
    if (value.kind === 'palette' && palette.some(item => item.type === value.type)) return { kind: 'palette', type: value.type as PresentationType };
    if (value.kind === 'node' && typeof value.nodeKey === 'string') return { kind: 'node', nodeKey: value.nodeKey };
  } catch { return null; }
  return null;
};

const PresentationEditor: React.FC<PresentationEditorProps> = React.memo(({ roots, onChange, sheet, choicesSheet, sample = false, disabled = false, surface = 'page', previewName = 'Имя персонажа', previewDescription = 'Описание персонажа', campaignId }) => {
  const confirmation = useConfirmation();
  const [preview, setPreview] = useState(false);
  const [widthMode, setWidthMode] = useState<'desktop' | 'mobile'>('desktop');
  const widthFieldId = useId();
  const rootDropRef = useRef<HTMLDivElement>(null);
  const [settingsDraft, setSettingsDraft] = useState<PresentationNode | null>(null);
  const [settingsOpening, setSettingsOpening] = useState(0);
  const [statSearch, setStatSearch] = useState('');
  const [catalogSettingsInvalid, setCatalogSettingsInvalid] = useState(false);
  const [textFieldDraft, setTextFieldDraft] = useState<{ nodeKey: string; fontSize: string; visibleLines: string } | null>(null);
  const [resourceDraftValues, setResourceDraftValues] = useState<Record<string, string>>({});
  const settingsDraftRef = useRef<PresentationNode | null>(null);
  const activeSettings = settingsDraft && findNode(roots, settingsDraft.nodeKey) ? settingsDraft : undefined;
  const settingsRead = activeSettings ? readParams(activeSettings.params) : undefined;
  const textFieldSettingsInvalid = Boolean(textFieldDraft && (
    !textFieldDraft.fontSize.trim() || !Number.isFinite(Number(textFieldDraft.fontSize)) || Number(textFieldDraft.fontSize) <= 0 ||
    !textFieldDraft.visibleLines.trim() || !Number.isInteger(Number(textFieldDraft.visibleLines)) || Number(textFieldDraft.visibleLines) <= 0
  ));
  const statFormat = useMemo(() => {
    const current = activeSettings ? readParams(activeSettings.params) : undefined;
    return current?.status === 'supported' && current.type === 'stat-list'
      ? compileStatListFormat(current.params.format, current.params.expressions)
      : undefined;
  }, [activeSettings?.params]);
  const statCondition = useMemo(() => {
    const current = activeSettings ? readParams(activeSettings.params) : undefined;
    return current?.status === 'supported' && current.type === 'stat-list' ? compileStatListCondition(current.params.condition) : undefined;
  }, [activeSettings?.params]);
  useEffect(() => { setStatSearch(''); }, [activeSettings?.nodeKey]);
  useEffect(() => {
    const draft = settingsDraftRef.current;
    if (draft && (preview || !findNode(roots, draft.nodeKey))) {
      settingsDraftRef.current = null;
      setSettingsDraft(null);
    }
  }, [preview, roots]);
  const latest = useRef({ roots, onChange, disabled, preview, surface, catalogSettingsInvalid, textFieldDraft, textFieldSettingsInvalid, settingsOpening, confirmationPending: confirmation.pending });
  useLayoutEffect(() => { latest.current = { roots, onChange, disabled, preview, surface, catalogSettingsInvalid, textFieldDraft, textFieldSettingsInvalid, settingsOpening, confirmationPending: confirmation.pending }; });
  useEffect(() => {
    const clear = () => rootDropRef.current?.removeAttribute('data-active');
    if (disabled || preview) { clear(); return; }
    document.addEventListener('drop', clear, true);
    document.addEventListener('dragend', clear, true);
    return () => {
      document.removeEventListener('drop', clear, true);
      document.removeEventListener('dragend', clear, true);
      clear();
    };
  }, [disabled, preview]);
  const choices = useMemo<FieldOption[]>(() => {
    const fields: FieldOption[] = [];
    const seen = new Set<string>();
    for (const source of [choicesSheet, sheet]) {
      for (const field of source?.baseFields ?? []) {
        const key = `Base:${field.id}`;
        if (!seen.has(key)) { seen.add(key); fields.push({ reference: { kind: 'Base', fieldId: field.id }, value: `Base:${encodeURIComponent(field.id)}`, label: `${field.title || field.key} — характеристика`, numeric: field.valueType === 'Integer' || field.valueType === 'Number', text: field.valueType === 'String', selectable: ['Integer', 'Number', 'Boolean'].includes(field.valueType), choice: field.valueType === 'SingleChoice' || field.valueType === 'MultiChoice' }); }
      }
      for (const field of source?.virtualFields ?? []) {
        const key = `Virtual:${field.id}`;
        if (!seen.has(key)) { seen.add(key); fields.push({ reference: { kind: 'Virtual', fieldId: field.id }, value: `Virtual:${encodeURIComponent(field.id)}`, label: `${field.title || field.key} — вычисляемая`, numeric: field.resultType === 'Integer' || field.resultType === 'Number', text: false, selectable: ['Integer', 'Number', 'Boolean'].includes(field.resultType), choice: false }); }
      }
    }
    return fields;
  }, [sheet, choicesSheet]);
  const refsFromParts = settingsRead?.status === 'supported' && settingsRead.type === 'composite' ? settingsRead.params.parts.flatMap(part => 'source' in part ? [part.source] : []) : [];
  const partBaseChoices = choices.filter(option => option.reference.kind === 'Base' && refsFromParts.some(reference => reference.kind === 'Base' && reference.fieldId === option.reference.fieldId));
  const compositeChoices = choices.filter(option => option.selectable || refsFromParts.some(reference => reference.kind === option.reference.kind && reference.fieldId === option.reference.fieldId));
  const statChoices = choices.filter(option => option.selectable || (settingsRead?.status === 'supported' && settingsRead.type === 'stat-list' && settingsRead.params.entries.some(entry => referenceValue(entry.source) === option.value)));
  const textChoices = choices.filter(option => option.reference.kind === 'Base' && option.text);
  const choiceFields = choices.filter(option => option.reference.kind === 'Base' && option.choice);

  const updateSettingsDraft = (update: (node: PresentationNode) => PresentationNode) => {
    const current = settingsDraftRef.current;
    if (!current) return;
    const next = update(current);
    settingsDraftRef.current = next;
    setSettingsDraft(next);
  };
  const finishSettingsExit = useCallback((draft: PresentationNode | null) => {
    settingsDraftRef.current = null;
    setSettingsDraft(null);
    setCatalogSettingsInvalid(false);
    setTextFieldDraft(null);
  }, []);
  const patch = (changes: Record<string, JsonValue>) => {
    const current = settingsDraftRef.current;
    if (!current) return;
    const currentRead = readParams(current.params);
    const originalParams = isJsonObject(current.params) ? current.params : undefined;
    if (currentRead.status === 'supported' && currentRead.type === 'group' && originalParams?.type === undefined) {
      const params: Record<string, JsonValue> = { ...currentRead.params };
      if (!originalParams) params.legacyParams = current.params;
      Object.assign(params, changes);
      updateSettingsDraft(node => ({ ...node, params }));
      return;
    }
    updateSettingsDraft(node => patchNodeParams(node, changes));
  };
  const patchTitle = (title: string) => updateSettingsDraft(node => ({ ...node, title }));
  const add = useCallback((type: PresentationType, parentKey: string | null = null, index?: number) => {
    const current = latest.current;
    if (current.disabled || current.preview) return;
    const node = makeNode(type);
    if ((type === 'composite' || type === 'resource') && current.surface !== 'page') node.params = { ...(node.params as Record<string, JsonValue>), size: 'compact' };
    const next = insertNode(current.roots, node, parentKey, index);
    if (next !== current.roots) current.onChange(next);
    settingsDraftRef.current = null; setSettingsDraft(null); setPreview(false);
  }, []);
  const moveDrop = useCallback((targetKey: string | null, placement: PresentationDropPlacement | 'root', event: React.DragEvent) => {
    const current = latest.current;
    if (current.disabled || current.preview) return;
    if (!Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) return;
    event.preventDefault();
    const source = eventPayload(event);
    if (!source) return;
    const targetPosition = targetKey ? locate(current.roots, targetKey) : undefined;
    const parentKey = placement === 'root' ? null : placement === 'inside' ? targetKey : targetPosition?.parentKey ?? null;
    const index = placement === 'root' ? current.roots.length : placement === 'inside' ? (findNode(current.roots, targetKey!)?.children.length ?? 0) : targetPosition ? targetPosition.index + (placement === 'after' ? 1 : 0) : current.roots.length;
    if (source.kind === 'palette') add(source.type, parentKey, index);
    else {
      const next = moveNode(current.roots, source.nodeKey, parentKey, index);
      if (next !== current.roots) { current.onChange(next); settingsDraftRef.current = null; setSettingsDraft(null); }
    }
  }, [add]);
  const handleRootDrop = useCallback((event: React.DragEvent) => {
    event.stopPropagation();
    if (event.defaultPrevented || latest.current.disabled || latest.current.preview) return;
    moveDrop(null, 'root', event);
  }, [moveDrop]);
  const configureAs = (type: PresentationType) => {
    const current = settingsDraftRef.current;
    if (!current || disabled) return;
    const targetKey = current.nodeKey;
    const apply = () => {
      const currentSettings = settingsDraftRef.current;
      const latestState = latest.current;
      const currentNode = findNode(latestState.roots, targetKey);
      if (!currentSettings || currentSettings.nodeKey !== targetKey || !currentNode || latestState.disabled || latestState.preview) return;
      const defaultsValue = makeNode(type).params;
      const defaults = isJsonObject(defaultsValue) ? defaultsValue : {};
      const source = isJsonObject(currentSettings.params) ? currentSettings.params : { legacyParams: currentSettings.params };
      const reserved = new Set(['version', 'type', 'direction', 'columns', 'gap', 'appearance', 'parts', 'primary', 'current', 'maximum', 'showBar', 'size', 'colorScale', 'entries', 'format', 'expressions', 'condition', 'kind', 'tableMode', 'attributeIds', 'source', 'mode', 'fontSize', 'visibleLines', 'legacyFormatError']);
      const unknown = Object.fromEntries(Object.entries(source).filter(([key]) => !reserved.has(key)));
      const size = source.size === 'compact' || source.size === 'medium' || source.size === 'large' ? source.size : undefined;
      updateSettingsDraft(node => ({ ...node, params: { ...unknown, ...defaults, ...((type === 'resource' || type === 'composite') && size ? { size } : {}) } }));
    };
    confirmation.confirm({
      title: 'Настроить компонент?',
      message: `Настроить компонент как «${palette.find(item => item.type === type)?.label}»? Неизвестные параметры и исходные данные сохранятся.`,
      confirmLabel: 'Настроить компонент',
      confirmVariant: 'primary',
      onConfirm: apply,
    });
  };
  const onDropNode = useCallback((targetKey: string, placement: PresentationDropPlacement, event: React.DragEvent) => moveDrop(targetKey, placement, event), [moveDrop]);
  const performAction = useCallback((nodeKey: string, action: 'duplicate' | 'delete' | 'more') => {
    const current = latest.current;
    if (current.preview) return;
    const node = findNode(current.roots, nodeKey);
    if (!node) return;
    if (action === 'more') {
      setCatalogSettingsInvalid(false);
      settingsDraftRef.current = node;
      setSettingsDraft(node);
      setSettingsOpening(value => value + 1);
      const nodeRead = readParams(node.params);
      setTextFieldDraft(nodeRead.status === 'supported' && nodeRead.type === 'text-field'
        ? { nodeKey: node.nodeKey, fontSize: String(nodeRead.params.fontSize), visibleLines: String(nodeRead.params.visibleLines) }
        : null);
      return;
    }
    if (current.disabled) return;
    let next = current.roots;
    if (action === 'duplicate') next = duplicateNode(current.roots, nodeKey);
    if (action === 'delete') next = removeTreeNode(current.roots, nodeKey);
    if (next !== current.roots) current.onChange(next);
  }, []);
  const handleAction = useCallback((nodeKey: string, action: 'duplicate' | 'delete' | 'more') => {
    const current = latest.current;
    if (current.preview || action === 'delete' && current.disabled) return;
    const node = findNode(current.roots, nodeKey);
    if (!node) return;
    if (action === 'delete' && node.children.length > 0) {
      confirmation.confirm({
        title: 'Удалить группу?',
        message: 'Удалить группу вместе со всеми вложенными компонентами?',
        confirmLabel: 'Удалить группу',
        onConfirm: () => {
          const latestState = latest.current;
          const latestNode = findNode(latestState.roots, nodeKey);
          if (latestState.disabled || latestState.preview || !latestNode) return;
          performAction(nodeKey, 'delete');
        },
      });
      return;
    }
    performAction(nodeKey, action);
  }, [confirmation.confirm, performAction]);
  const renderNodeActions = useCallback((node: PresentationNode) => {
    return <>
       <IconButton icon="copy" title="Дублировать" ariaLabel="Дублировать" size="small" variant="secondary" disabled={disabled} onClick={() => handleAction(node.nodeKey, 'duplicate')} />
       <IconButton icon="delete" title="Удалить" ariaLabel="Удалить" size="small" variant="danger" disabled={disabled} onClick={() => handleAction(node.nodeKey, 'delete')} />
       <IconButton icon="more" title="Настройки компонента" ariaLabel="Настройки компонента" size="small" variant="secondary" onClick={() => handleAction(node.nodeKey, 'more')} />
    </>;
  }, [disabled, handleAction]);
  const newPart = (kind: 'text' | 'source'): FieldPart => kind === 'text' ? { text: '' } : { source: asJsonReference(choices.find(option => option.selectable)?.reference ?? { kind: 'Base', fieldId: '' }) };
  const updateParts = (parts: FieldPart[]) => {
    const currentRead = settingsDraftRef.current ? readParams(settingsDraftRef.current.params) : undefined;
    const primary = currentRead?.status === 'supported' && currentRead.type === 'composite' ? currentRead.params.primary : null;
    const stillPresent = primary && parts.some(part => 'source' in part && part.source.kind === 'Base' && part.source.fieldId === primary.fieldId);
    const jsonParts: JsonValue[] = parts.map((part): JsonValue => {
      if ('text' in part) return { text: part.text };
      const projection: Record<string, JsonValue> = { source: { kind: part.source.kind, fieldId: part.source.fieldId } };
      if (part.signed) projection.signed = true;
      return projection;
    });
    patch({ parts: jsonParts, ...(stillPresent ? {} : { primary: null }) });
  };
  const updateEntries = (entries: { source: JsonFieldReference; label: string; [key: string]: JsonValue }[]) => patch({ entries });
  const updateResourceScale = (scale: ResourceColorScale) => { if (isValidResourceColorScale(scale)) patch({ colorScale: scale }); };
  const resourceScale = settingsRead?.status === 'supported' && settingsRead.type === 'resource' ? settingsRead.params.colorScale : undefined;
  const clearResourceDrafts = (nodeKey: string, section?: 'threshold') => {
    const prefix = `${nodeKey}:${section ? `${section}:` : ''}`;
    setResourceDraftValues(current => Object.fromEntries(Object.entries(current).filter(([key]) => !key.startsWith(prefix))));
  };
  const updateResourceColor = (key: string, value: string, commit: (value: string) => void, clearOnCommit = false) => {
    if (/^#[\da-fA-F]{6}$/.test(value)) {
      commit(value);
      if (clearOnCommit) setResourceDraftValues(current => { const next = { ...current }; delete next[key]; return next; });
      else setResourceDraftValues(current => ({ ...current, [key]: value }));
    } else setResourceDraftValues(current => ({ ...current, [key]: value }));
  };

  return <section className={styles.editor}>
      <header className={styles.editorHeader}><h2>Конструктор отображения</h2><div className={styles.inlineActions}>{!preview && <Field className={styles.widthField} label="Ширина" htmlFor={widthFieldId}><Select variant="single-line" id={widthFieldId} value={widthMode} onChange={event => setWidthMode(event.target.value as 'desktop' | 'mobile')}><option value="desktop">ПК</option><option value="mobile">Мобильный</option></Select></Field>}<Button type="button" disabled={disabled || catalogSettingsInvalid || textFieldSettingsInvalid} onClick={() => { setPreview(value => !value); settingsDraftRef.current = null; setSettingsDraft(null); }}>{preview ? 'Редактировать' : 'Предпросмотр'}</Button></div></header>
    {!preview && <div className={styles.palette} role="group" aria-label="Компоненты">
      <h3>Компоненты</h3>
          {palette.map(item => <Button key={item.type} type="button" draggable={!disabled} disabled={disabled} onClick={() => add(item.type)} onDragStart={event => event.dataTransfer.setData('application/x-tdn-presentation', JSON.stringify({ kind: 'palette', type: item.type }))}>{item.label}</Button>)}
    </div>}
     <div className={`${styles.editorLayout} ${preview ? styles.previewLayout : ''}`}>
      <main className={styles.canvasColumn}>
        <div className={`${styles.canvas} ${roots.length === 0 ? styles.emptyCanvas : ''} ${surface !== 'page' ? styles.surfaceCanvas : ''}`} onDragOver={surface === 'page' && !preview && !disabled ? event => { if (!event.defaultPrevented && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.preventDefault(); } : undefined} onDrop={surface === 'page' && !preview && !disabled ? handleRootDrop : undefined}>
          {surface === 'page' ? <>
            {roots.length === 0 && preview ? <p className={styles.emptyPreview}>Холст пуст</p> : roots.length === 0 ? <div className={styles.emptyState}><p>Холст пока пуст</p><Button type="button" disabled={disabled} onClick={() => add('group')}>Добавьте первый компонент</Button></div> : <PresentationRenderer roots={roots} sheet={sheet} sample={sample} surface={surface} onDropNode={!preview && !disabled ? onDropNode : undefined} renderNodeActions={!preview ? renderNodeActions : undefined} />}
          </> : <div className={styles.surfacePreview}>
            <PresentationSurfaceFrame surface={surface} widthMode={widthMode} title={previewName} description={previewDescription} actions={surface === 'card' ? <Button type="button" disabled>Открыть лист</Button> : undefined}>
              <div className={styles.surfaceEditArea} data-empty={roots.length === 0 ? 'true' : undefined} onDragOver={!preview && !disabled ? event => { if (!event.defaultPrevented && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.preventDefault(); } : undefined} onDrop={!preview && !disabled ? handleRootDrop : undefined}>
                {roots.length === 0 ? <div className={styles.surfaceEmptyEditor}>{!preview && <Button type="button" disabled={disabled} onClick={() => add('group')}>Добавить первый компонент</Button>}</div> : <PresentationRenderer roots={roots} sheet={sheet} sample={sample} surface={surface} onDropNode={!preview && !disabled ? onDropNode : undefined} renderNodeActions={!preview ? renderNodeActions : undefined} />}
                {roots.length > 0 && !preview && <div ref={rootDropRef} className={styles.rootDrop} aria-label="Добавить в конец области" onDragEnter={event => { if (!disabled && !latest.current.preview && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.currentTarget.setAttribute('data-active', 'true'); }} onDragOver={event => { if (!disabled && !event.defaultPrevented && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.preventDefault(); }} onDragLeave={event => event.currentTarget.removeAttribute('data-active')} onDrop={event => { event.currentTarget.removeAttribute('data-active'); handleRootDrop(event); }} />}
              </div>
            </PresentationSurfaceFrame>
          </div>}
          {surface === 'page' && roots.length > 0 && !preview && <div ref={rootDropRef} className={styles.rootDrop} aria-label="Добавить в конец холста" onDragEnter={event => { if (!disabled && !latest.current.preview && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.currentTarget.setAttribute('data-active', 'true'); }} onDragOver={event => { if (!disabled && !event.defaultPrevented && Array.from(event.dataTransfer.types).includes('application/x-tdn-presentation')) event.preventDefault(); }} onDragLeave={event => event.currentTarget.removeAttribute('data-active')} onDrop={event => { event.currentTarget.removeAttribute('data-active'); handleRootDrop(event); }} />}
        </div>
      </main>
      {activeSettings && (() => {
        const nodeKey = activeSettings.nodeKey;
        const opening = settingsOpening;
        const originalNodePresent = Boolean(findNode(roots, nodeKey));
        const state = {
          activeSettings, settingsRead, disabled, choices, partBaseChoices, compositeChoices, statChoices, textChoices, choiceFields, resourceScale,
          statSearch, statCondition, statFormat, textFieldDraft, resourceDraftValues, campaignId,
        };
        const commands = {
          patch, patchTitle, configureAs, updateParts, updateEntries, newPart, updateResourceScale,
          clearResourceDrafts, updateResourceColor, setTextFieldDraft, setResourceDraftValues, setStatSearch, setCatalogSettingsInvalid,
        };
        const page = {
          descriptor: { key: `presentation-settings:${nodeKey}`, title: 'Настройки компонента' },
          state,
          commands,
          resultless: false as const,
          isCurrent: () => settingsOpening === opening && settingsDraftRef.current?.nodeKey === nodeKey,
          isResultValid: (result: SettingsPatch) => result.nodeKey === nodeKey && settingsOpening === opening
            && !latest.current.disabled && settingsDraftRef.current?.nodeKey === nodeKey
            && Boolean(findNode(latest.current.roots, nodeKey))
            && result.title === settingsDraftRef.current.title
            && stringifyJson(result.params) === stringifyJson(settingsDraftRef.current.params),
          continuation: (result: SettingsPatch) => {
            const current = findNode(latest.current.roots, result.nodeKey);
            if (latest.current.disabled || !current) return;
            const next = updateNode(latest.current.roots, result.nodeKey, node => ({ ...node, title: result.title, params: result.params }));
            if (next !== latest.current.roots) latest.current.onChange(next);
          },
          requestExit: (_reason: CampaignPageExitReason, reportResult: (result: SettingsPatch) => boolean): Promise<CampaignPageExitResult> => {
            const current = latest.current;
            const draft = settingsDraftRef.current;
            if (current.settingsOpening !== opening || draft?.nodeKey !== nodeKey) return Promise.resolve('stayed');
            const actual = findNode(current.roots, nodeKey);
            if (!actual || current.disabled) {
              if (latest.current.settingsOpening === opening && settingsDraftRef.current?.nodeKey === nodeKey) finishSettingsExit(draft);
              return Promise.resolve('left');
            }
            const draftRead = readParams(draft.params);
            if (current.confirmationPending
              || draftRead.status === 'supported' && draftRead.type === 'catalog' && current.catalogSettingsInvalid
              || draftRead.status === 'supported' && draftRead.type === 'text-field' && current.textFieldDraft?.nodeKey === nodeKey && current.textFieldSettingsInvalid) {
              return Promise.resolve('stayed');
            }
            const changed = draft.title !== actual.title || stringifyJson(draft.params) !== stringifyJson(actual.params);
            if (changed && !reportResult({ nodeKey, title: draft.title, params: draft.params })) return Promise.resolve('stayed');
            if (latest.current.settingsOpening !== opening || settingsDraftRef.current?.nodeKey !== nodeKey) return Promise.resolve('stayed');
            finishSettingsExit(draft);
            return Promise.resolve('left');
          },
          bindBody: ({ state, commands }) => {
            const {
              activeSettings, settingsRead, disabled, choices, partBaseChoices, compositeChoices, statChoices, textChoices, choiceFields, resourceScale,
              statSearch, statCondition, statFormat, textFieldDraft, resourceDraftValues, campaignId,
            } = state;
            const {
              patch, patchTitle, configureAs, updateParts, updateEntries, newPart, updateResourceScale,
              clearResourceDrafts, updateResourceColor, setTextFieldDraft, setResourceDraftValues, setStatSearch, setCatalogSettingsInvalid,
            } = commands;
            return <>
        {activeSettings && settingsRead && <div className={styles.properties}>
          <label>Название<Input variant="single-line" value={activeSettings.title} disabled={disabled} onChange={event => patchTitle(event.target.value)} /></label>
           {settingsRead.status !== 'supported' ? <div className={styles.unsupported} role="status"><p>{settingsRead.message}</p><span>Настроить как:</span>{palette.map(item => <Button key={item.type} type="button" disabled={disabled} onClick={() => configureAs(item.type)}>{item.label}</Button>)}</div> : settingsRead.type === 'group' ? <>
              <label>Направление<Select variant="single-line" disabled={disabled} value={settingsRead.params.direction} onChange={event => patch({ direction: event.target.value })}><option value="row">По строкам</option><option value="column">По колонкам</option></Select></label>
             <label>Колонки<Select variant="single-line" disabled={disabled} value={settingsRead.params.columns} onChange={event => patch({ columns: Number(event.target.value) })}>{[1, 2, 3, 4].map(value => <option key={value}>{value}</option>)}</Select></label>
             <label>Интервал<Select variant="single-line" disabled={disabled} value={settingsRead.params.gap} onChange={event => patch({ gap: event.target.value })}><option value="small">Маленький</option><option value="medium">Средний</option><option value="large">Большой</option></Select></label>
              <label>Оформление<Select variant="single-line" disabled={disabled} value={settingsRead.params.appearance} onChange={event => patch({ appearance: event.target.value })}><option value="plain">Простое</option><option value="panel">Панель</option><option value="invisible">Невидимый</option></Select></label>
           </> : settingsRead.type === 'composite' ? <>
               <label>Размер<Select variant="single-line" disabled={disabled} value={settingsRead.params.size} onChange={event => patch({ size: event.target.value })}><option value="compact">Компактный</option><option value="medium">Средний</option><option value="large">Большой</option></Select></label>
            <h4>Состав</h4>{settingsRead.params.parts.map((part, index) => <div className={styles.partEditor} key={index}>
                  {'text' in part ? <><span>Текст</span><Input variant="single-line" aria-label={`Текст, часть ${index + 1}`} disabled={disabled} value={part.text} onChange={event => { const parts = [...settingsRead.params.parts]; parts[index] = { text: event.target.value }; updateParts(parts); }} /></> : <><span>Характеристика</span><Select variant="single-line" aria-label={`Характеристика, часть ${index + 1}`} disabled={disabled} value={referenceValue(part.source)} onChange={event => { const reference = parseReference(event.target.value); if (!reference) return; const parts = [...settingsRead.params.parts]; parts[index] = { source: asJsonReference(reference), ...(part.signed ? { signed: true } : {}) }; updateParts(parts); }}><option value="">Выберите характеристику</option>{!compositeChoices.some(option => option.value === referenceValue(part.source)) && <option value={referenceValue(part.source)}>Сохранённый источник недоступен</option>}{compositeChoices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select><label><Checkbox disabled={disabled} checked={Boolean(part.signed)} onChange={event => { const parts = [...settingsRead.params.parts]; parts[index] = { source: part.source, ...(event.target.checked ? { signed: true } : {}) }; updateParts(parts); }} />Со знаком</label></>}
               <div className={styles.partActions}><Button type="button" disabled={disabled || index === 0} onClick={() => updateParts(reorder(settingsRead.params.parts, index, -1))}>Выше</Button><Button type="button" disabled={disabled || index === settingsRead.params.parts.length - 1} onClick={() => updateParts(reorder(settingsRead.params.parts, index, 1))}>Ниже</Button><Button type="button" disabled={disabled} onClick={() => updateParts(settingsRead.params.parts.filter((_, partIndex) => partIndex !== index))}>Удалить</Button></div>
            </div>)}
            <div className={styles.inlineActions}><Button type="button" disabled={disabled} onClick={() => updateParts([...settingsRead.params.parts, newPart('text')])}>Добавить текст</Button><Button type="button" disabled={disabled || !choices.some(option => option.selectable)} onClick={() => updateParts([...settingsRead.params.parts, newPart('source')])}>Добавить характеристику</Button></div>
              <label>Основное значение<Select variant="single-line" disabled={disabled} value={referenceValue(settingsRead.params.primary ?? undefined)} onChange={event => { const reference = parseReference(event.target.value); patch({ primary: reference?.kind === 'Base' && partBaseChoices.some(option => option.reference.fieldId === reference.fieldId) ? asJsonReference(reference) : null }); }}><option value="">Только чтение</option>{partBaseChoices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
            </> : settingsRead.type === 'resource' ? <>
               <label>Размер<Select variant="single-line" disabled={disabled} value={settingsRead.params.size} onChange={event => patch({ size: event.target.value })}><option value="compact">Компактный</option><option value="medium">Средний</option><option value="large">Большой</option></Select></label>
              <label>Текущее значение<Select variant="single-line" disabled={disabled} value={referenceValue(settingsRead.params.current ?? undefined)} onChange={event => { const reference = parseReference(event.target.value); patch({ current: reference ? asJsonReference(reference) : null }); }}><option value="">Выберите характеристику</option>{settingsRead.params.current && !choices.some(option => option.numeric && option.value === referenceValue(settingsRead.params.current!)) && <option value={referenceValue(settingsRead.params.current)}>Сохранённый источник недоступен или имеет другой тип</option>}{choices.filter(option => option.numeric).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
              <label>Максимум<Select variant="single-line" disabled={disabled} value={referenceValue(settingsRead.params.maximum ?? undefined)} onChange={event => patch({ maximum: event.target.value ? asJsonReference(parseReference(event.target.value)!) : null })}><option value="">Не задан</option>{settingsRead.params.maximum && !choices.some(option => option.numeric && option.value === referenceValue(settingsRead.params.maximum!)) && <option value={referenceValue(settingsRead.params.maximum)}>Сохранённый максимум недоступен</option>}{choices.filter(option => option.numeric).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
               <label><Checkbox disabled={disabled} checked={settingsRead.params.showBar} onChange={event => patch({ showBar: event.target.checked })} />Показывать шкалу</label>
               <label><Checkbox disabled={disabled} checked={Boolean(resourceScale)} onChange={event => {
                  if (!event.target.checked) { clearResourceDrafts(activeSettings.nodeKey); patch({ colorScale: null }); }
                 else updateResourceScale({ mode: 'stepped', baseColor: '#66bb6a', thresholds: [{ value: 50, color: '#fb8c00' }, { value: 10, color: '#e53935' }] });
               }} />Настраиваемая цветовая шкала</label>
               {resourceScale && <>
                 <label>Переход<Select variant="single-line" disabled={disabled} value={resourceScale.mode} onChange={event => updateResourceScale({ ...resourceScale, mode: event.target.value as ResourceColorScale['mode'] })}><option value="stepped">Ступенчатый</option><option value="smooth">Плавный</option></Select></label>
                    <label htmlFor="resource-base-color">Основной цвет</label>
                  <div className={styles.resourceColor}>
                     <input id="resource-base-color" type="color" disabled={disabled} value={resourceScale.baseColor} onChange={event => updateResourceColor(`${activeSettings.nodeKey}:base`, event.target.value, baseColor => updateResourceScale({ ...resourceScale, baseColor }), true)} />
                     <Field label="Основной цвет в HEX" htmlFor={`${activeSettings.nodeKey}-base-color-hex`} getError={() => resourceDraftValues[`${activeSettings.nodeKey}:base`] !== undefined && !/^#[\da-fA-F]{6}$/.test(resourceDraftValues[`${activeSettings.nodeKey}:base`]) ? 'Введите цвет в формате #RRGGBB.' : undefined}>
                       {props => <Input id={props.id} type="text" variant="single-line" aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={disabled} value={resourceDraftValues[`${activeSettings.nodeKey}:base`] ?? resourceScale.baseColor} onChange={event => updateResourceColor(`${activeSettings.nodeKey}:base`, event.target.value, baseColor => updateResourceScale({ ...resourceScale, baseColor }))} />}
                     </Field>
                   </div>
                 <h4>Пороговые значения</h4>
                 {resourceScale.thresholds.map((threshold, index) => {
                   const valueKey = `${activeSettings.nodeKey}:threshold:${index}:value`;
                   const colorKey = `${activeSettings.nodeKey}:threshold:${index}:color`;
                   const valueDraft = resourceDraftValues[valueKey] ?? String(threshold.value);
                   const valueNumber = Number(valueDraft);
                   const valueValid = valueDraft.trim() !== '' && Number.isFinite(valueNumber) && valueNumber >= 0 && valueNumber <= 100 && resourceScale.thresholds.every((item, itemIndex) => itemIndex === index || item.value !== valueNumber);
                   return <div className={styles.resourceThreshold} key={index}>
                      <Field label="Порог (%)" htmlFor={`${valueKey}-input`} getError={() => !valueValid ? 'Введите уникальное значение от 0 до 100.' : undefined}>
                      {props => <Input id={`${valueKey}-input`} type="text" inputMode="decimal" variant="single-line" disabled={disabled} value={valueDraft} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => {
                        const value = event.target.value;
                        setResourceDraftValues(current => ({ ...current, [valueKey]: value }));
                        const parsed = Number(value);
                        if (value.trim() !== '' && Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 && resourceScale.thresholds.every((item, itemIndex) => itemIndex === index || item.value !== parsed)) {
                          const thresholds = [...resourceScale.thresholds]; thresholds[index] = { ...threshold, value: parsed }; updateResourceScale({ ...resourceScale, thresholds });
                        }
                      }} />}
                      </Field>
                      <label htmlFor={`${colorKey}-picker`}>Цвет</label>
                      <div className={styles.resourceColor}>
                         <input id={`${colorKey}-picker`} type="color" disabled={disabled} value={threshold.color} onChange={event => updateResourceColor(colorKey, event.target.value, color => { const thresholds = [...resourceScale.thresholds]; thresholds[index] = { ...threshold, color }; updateResourceScale({ ...resourceScale, thresholds }); }, true)} />
                        <Field label={`Цвет порога ${index + 1} в HEX`} htmlFor={`${colorKey}-hex`} getError={() => resourceDraftValues[colorKey] !== undefined && !/^#[\da-fA-F]{6}$/.test(resourceDraftValues[colorKey]) ? 'Введите цвет в формате #RRGGBB.' : undefined}>
                          {props => <Input id={props.id} type="text" variant="single-line" aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={disabled} value={resourceDraftValues[colorKey] ?? threshold.color} onChange={event => updateResourceColor(colorKey, event.target.value, color => { const thresholds = [...resourceScale.thresholds]; thresholds[index] = { ...threshold, color }; updateResourceScale({ ...resourceScale, thresholds }); })} />}
                        </Field>
                      </div>
                       <Button type="button" disabled={disabled} onClick={() => { clearResourceDrafts(activeSettings.nodeKey, 'threshold'); updateResourceScale({ ...resourceScale, thresholds: resourceScale.thresholds.filter((_, itemIndex) => itemIndex !== index) }); }}>Удалить порог</Button>
                   </div>;
                  })}
                  <Button type="button" disabled={disabled} onClick={() => {
                    clearResourceDrafts(activeSettings.nodeKey, 'threshold');
                    const used = new Set(resourceScale.thresholds.map(item => item.value));
                   const value = Array.from({ length: 101 }, (_, index) => index).find(item => !used.has(item));
                   if (value !== undefined) updateResourceScale({ ...resourceScale, thresholds: [...resourceScale.thresholds, { value, color: resourceScale.baseColor }] });
                 }}>Добавить порог</Button>
               </>}
               </> : settingsRead.type === 'text-field' ? <>
              <label>Текстовое поле<Select variant="single-line" disabled={disabled} value={referenceValue(settingsRead.params.source ?? undefined)} onChange={event => { const reference = parseReference(event.target.value); patch({ source: reference?.kind === 'Base' ? asJsonReference(reference) : null }); }}><option value="">Выберите текстовое поле</option>{settingsRead.params.source && !textChoices.some(option => option.value === referenceValue(settingsRead.params.source!)) && <option value={referenceValue(settingsRead.params.source)}>Сохранённое текстовое поле недоступно или имеет другой тип</option>}{textChoices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
                <label>Режим ввода<Select variant="single-line" disabled={disabled} value={settingsRead.params.mode} onChange={event => patch({ mode: event.target.value })}><option value="single-line">Однострочное</option><option value="multiline">Многострочное</option></Select></label>
                {(() => {
                  const draft = textFieldDraft?.nodeKey === activeSettings.nodeKey ? textFieldDraft : { nodeKey: activeSettings.nodeKey, fontSize: String(settingsRead.params.fontSize), visibleLines: String(settingsRead.params.visibleLines) };
                  const fontSize = Number(draft.fontSize);
                  const visibleLines = Number(draft.visibleLines);
                  const fontSizeValid = draft.fontSize.trim() !== '' && Number.isFinite(fontSize) && fontSize > 0;
                  const visibleLinesValid = draft.visibleLines.trim() !== '' && Number.isInteger(visibleLines) && visibleLines > 0;
                  return <>
                     <Field label="Размер шрифта (px)" htmlFor={`${activeSettings.nodeKey}-font-size`} getError={() => !fontSizeValid ? 'Укажите положительный размер шрифта.' : undefined}>
                     {props => <Input id={props.id} variant="single-line" type="text" inputMode="decimal" disabled={disabled} value={draft.fontSize} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => {
                       const value = event.target.value;
                       setTextFieldDraft({ ...draft, fontSize: value });
                       const parsed = Number(value);
                       if (value.trim() !== '' && Number.isFinite(parsed) && parsed > 0) patch({ fontSize: parsed });
                     }} />}
                     </Field>
                     <Field label="Видимые строки" htmlFor={`${activeSettings.nodeKey}-visible-lines`} getError={() => !visibleLinesValid ? 'Укажите положительное целое число строк.' : undefined}>
                     {props => <Input id={props.id} variant="single-line" type="text" inputMode="numeric" disabled={disabled} value={draft.visibleLines} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => {
                       const value = event.target.value;
                       setTextFieldDraft({ ...draft, visibleLines: value });
                       const parsed = Number(value);
                       if (value.trim() !== '' && Number.isInteger(parsed) && parsed > 0) patch({ visibleLines: parsed });
                     }} />}
                     </Field>
                  </>;
                })()}
             </> : settingsRead.type === 'choice' ? <>
               <label>Источник<Select variant="single-line" disabled={disabled} value={referenceValue(settingsRead.params.source ?? undefined)} onChange={event => patch({ source: event.target.value ? asJsonReference(parseReference(event.target.value)!) : null })}><option value="">Выберите поле с вариантами</option>{settingsRead.params.source && !choiceFields.some(option => option.value === referenceValue(settingsRead.params.source!)) && <option value={referenceValue(settingsRead.params.source)}>Сохранённый источник недоступен или имеет другой тип</option>}{choiceFields.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></label>
            </> : settingsRead.type === 'catalog' ? <>
               {campaignId !== undefined ? <PresentationCatalogSettings
                campaignId={campaignId}
                 kind={settingsRead.params.kind}
                 condition={settingsRead.params.condition}
                 attributeIds={settingsRead.params.attributeIds}
                disabled={disabled}
                onValidityChange={setCatalogSettingsInvalid}
                onChange={changes => { if (changes.kind !== undefined) setCatalogSettingsInvalid(false); patch(changes as Record<string, JsonValue>); }}
              /> : <StatePanel kind="info">Контекст кампании недоступен.</StatePanel>}
            </> : <>
              <CampaignSearchToolbar search={{ searchTerm: statSearch, onSearchChange: setStatSearch, disabled, 'aria-label': 'Поиск характеристик' }} />
             <div className={styles.statChoices}>
                {settingsRead.params.entries.filter(entry => !choices.some(option => referenceValue(option.reference) === referenceValue(entry.source))).map((entry, index) => <label key={`missing-${entry.source.kind}:${entry.source.fieldId}:${index}`}><Checkbox checked disabled={disabled} onChange={() => updateEntries(settingsRead.params.entries.filter(item => item.source.kind !== entry.source.kind || item.source.fieldId !== entry.source.fieldId))} />Характеристика недоступна</label>)}
                {statChoices.filter(option => option.label.toLocaleLowerCase().includes(statSearch.toLocaleLowerCase())).map(option => {
                 const index = settingsRead.params.entries.findIndex(entry => referenceValue(entry.source) === option.value);
                  return <label key={option.value}><Checkbox disabled={disabled} checked={index >= 0} onChange={event => {
                   if (event.target.checked) { if (index < 0) updateEntries([...settingsRead.params.entries, { source: asJsonReference(option.reference), label: '' }]); }
                   else updateEntries(settingsRead.params.entries.filter(entry => referenceValue(entry.source) !== option.value));
                 }} />{option.label}</label>;
               })}
             </div>
              <>
                 <label>Условие отображения<Input variant="single-line" disabled={disabled} value={settingsRead.params.condition} onChange={event => patch({ condition: event.target.value })} /></label>
                <small>$0 — значение строки. Например: $0 &gt; 0. Остальные характеристики можно раскрыть на листе.</small>
                {statCondition?.error && <span className={styles.diagnostic} role="status">{statCondition.error}</span>}
                 <label>Формат вывода<Input variant="single-line" disabled={disabled} value={settingsRead.params.format} onChange={event => patch({ format: event.target.value })} /></label>
               <small>$0 — исходное значение, $1 и далее — результаты выражений; ${'{1:s}'} выводит со знаком, $$ — знак доллара.</small>
               {statFormat?.error && <span className={styles.diagnostic} role="status">{statFormat.error}</span>}
               <p>В выражениях $0 — значение текущей характеристики. Доступны +, -, *, /, %, floor, ceil, round, abs, min, max.</p>
                {settingsRead.params.expressions.map((expression, index) => expression === null ? null : <div className={styles.expressionEditor} key={index}><span>${index + 1}</span><Input variant="single-line" aria-label={`Выражение $${index + 1}`} disabled={disabled} value={expression} onChange={event => { const expressions = [...settingsRead.params.expressions]; expressions[index] = event.target.value; patch({ expressions }); }} />{statFormat?.expressionErrors[index] && <span className={styles.diagnostic} role="status">{statFormat.expressionErrors[index]}</span>}<Button type="button" disabled={disabled} onClick={() => { const expressions = [...settingsRead.params.expressions]; expressions[index] = null; patch({ expressions }); }}>Удалить</Button></div>)}
                <Button type="button" disabled={disabled} onClick={() => patch({ expressions: [...settingsRead.params.expressions, ''] })}>Добавить выражение</Button>
             </>
               <label>Колонки<Select variant="single-line" disabled={disabled} value={settingsRead.params.columns} onChange={event => patch({ columns: Number(event.target.value) })}>{[1, 2, 3, 4].map(value => <option key={value}>{value}</option>)}</Select></label>
          </>}
        </div>}
          </>;
          },
        } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, SettingsPatch>, 'instance'>;
        return <CampaignModalPage
          isOpen={!preview}
          openingKey={`settings:${opening}`}
          page={page}
          title="Настройки компонента"
          size="wide"
          dismissDisabled={confirmation.pending || originalNodePresent && !disabled && (textFieldSettingsInvalid || settingsRead?.status === 'supported' && settingsRead.type === 'catalog' && catalogSettingsInvalid)}
        />;
      })()}
      {confirmation.dialog}
    </div>
  </section>;
});

export default PresentationEditor;
