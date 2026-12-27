import React, { useState } from 'react';
import * as SDK from '@tdn/shared';
import type { NavigationTreeNode, PresetTheme } from '@tdn/shared';
import PresentationRenderer from '../workspace/PresentationRenderer';
import PresentationSurfaceFrame from '../workspace/PresentationSurfaceFrame';
import type { PresentationNode } from '../workspace/presentationModel';
import type { ComputedSheet, FieldReference, JsonValue } from '../workspace/types';
import InlineValueEditor from '../workspace/InlineValueEditor';
import { ValueInput } from '../workspace/ValueInput';
import { Characteristic } from '../workspace/character-display/Characteristic';
import { CompositeIndicator } from '../workspace/character-display/CompositeIndicator';
import CatalogView from '../workspace/character-display/CatalogView';
import { Resource } from '../workspace/character-display/Resource';
import { ResourceGroup } from '../workspace/character-display/ResourceGroup';
import { ViewGroup } from '../workspace/character-display/ViewGroup';
import CampaignSearchToolbar from '../workspace/CampaignSearchToolbar';
import styles from './Showcase.module.css';

const {
  Accordion, ActionRow, Avatar, Badge, BottomNavigation, Breadcrumbs, Button, CardPanel,
  BottomSheet, Checkbox, ClampedText, Combobox, ComponentPalette,
  ConfirmationDialog, ContextMenu, DataTable, DataTableCell,
  DataTableRow, Divider, DockTarget, Drawer, DropdownMenu, DragHandle, EditorHierarchy,
  EntityCard, EntityListItem, EntityReference, EvaluatedInput, Field, FieldSet, FileInput,
  FormGrid, FullscreenEditor, GlobalSidebar, IconButton, InlineAlert, Input, Inspector, List, ListItem,
  LinkButton, MarkdownEditor, MarkdownViewer, ModalPortal, NavigationIcon, NavigationTree,
  NavigationListItem, NavigatorPanel, Notification, NumberInput, OpenMaterialsList, PageHeader, Panel, PanelHeader, Popover,
  PreviewCanvas, ProgressBar, PropertyList, RadioGroup, SearchBar,
  Section, SectionNav, Select, SegmentedControl, Skeleton, Slider, Splitter, Spinner,
  StatePanel, Statistic, Switch, TabBar, Textarea, ThemeToggle, ToolbarLayout, Tooltip,
  WorkspaceLayout, WorkspaceTab,
} = SDK;
const { useTheme, PRESET_LABELS } = SDK;

const registry = [
  ['UI-001', 'Button', 'Buttons / all variants and sizes'],
  ['UI-002', 'IconButton', 'Buttons / icon actions'],
  ['UI-003', 'Input', 'Forms / text input'],
  ['UI-004', 'NumberInput', 'Forms / numeric input'],
  ['UI-005', 'Textarea', 'Forms / multiline'],
  ['UI-006', 'Field', 'Forms / label, hint, error'],
  ['UI-007', 'Select', 'Forms / native choices'],
  ['UI-008', 'Combobox', 'Forms / search choices'],
  ['UI-009', 'SearchBar', 'Forms / search'],
  ['UI-010', 'Checkbox', 'Forms / checkbox'],
  ['UI-011', 'RadioGroup', 'Forms / radio group'],
  ['UI-012', 'Switch', 'Forms / switch'],
  ['UI-013', 'SegmentedControl', 'Forms / segmented choices'],
  ['UI-014', 'Slider', 'Forms / range'],
  ['UI-015', 'Badge', 'Content / labels'],
  ['UI-016', 'Avatar', 'Content / identity'],
  ['UI-017', 'Divider', 'Content / separator'],
  ['UI-018', 'ProgressBar', 'Game / resource progress'],
  ['UI-019', 'TabBar', 'Navigation / local tabs'],
  ['UI-020', 'WorkspaceTab', 'Workspace / tab'],
  ['UI-021', 'NavigationListItem', 'Navigation / item (canonical list item)'],
  ['UI-022', 'GlobalSidebar', 'Navigation / global sidebar'],
  ['UI-023', 'NavigationTree', 'Navigation / tree'],
  ['UI-024', 'NavigatorPanel', 'Navigation / navigator'],
  ['UI-025', 'Breadcrumbs', 'Navigation / path'],
  ['UI-026', 'BottomNavigation', 'Navigation / mobile (media-query dependent)'],
  ['UI-027', 'OpenMaterialsList', 'Workspace / open materials'],
  ['UI-028', 'List', 'Collections / list'],
  ['UI-029', 'ListItem', 'Collections / row'],
  ['UI-030', 'EntityListItem', 'Collections / entity row'],
  ['UI-031', 'DataTable', 'Collections / table'],
  ['UI-032', 'Card', 'Content / card'],
  ['UI-033', 'EntityCard', 'Content / entity card'],
  ['UI-034', 'Section', 'Composition / section'],
  ['UI-035', 'Accordion', 'Composition / disclosure'],
  ['UI-036', 'PropertyList', 'Composition / properties'],
  ['UI-037', 'EntityReference', 'Content / entity reference'],
  ['UI-038', 'Tooltip', 'Overlay / tooltip'],
  ['UI-039', 'Popover', 'Overlay / popover'],
  ['UI-040', 'DropdownMenu', 'Overlay / menu'],
  ['UI-041', 'ContextMenu', 'Overlay / context menu'],
  ['UI-042', 'ModalPortal', 'Overlay / dialog'],
  ['UI-043', 'ConfirmationDialog', 'Overlay / confirmation'],
  ['UI-044', 'BottomSheet', 'Overlay / bottom sheet'],
  ['UI-045', 'FullscreenEditor', 'Overlay / fullscreen editor'],
  ['UI-046', 'Drawer', 'Overlay / drawer'],
  ['UI-047', 'MarkdownEditor', 'Content / markdown editor'],
  ['UI-048', 'GlobalSidebar header', 'Navigation / shared global shell (no duplicate header)'],
  ['UI-049', 'ToolbarLayout', 'Composition / toolbar'],
  ['UI-050', 'DropdownMenu default', 'Overlay / same canonical menu'],
  ['UI-051', 'Panel', 'Content / panel'],
  ['UI-052', 'PanelHeader', 'Content / panel header'],
  ['UI-053', 'Splitter', 'Composition / splitter'],
  ['UI-054', 'DockTarget', 'Composition / docking target'],
  ['UI-055', 'Inspector', 'Composition / inspector'],
  ['UI-056', 'ComponentPalette', 'Composition / component palette'],
  ['UI-057', 'EditorHierarchy', 'Composition / hierarchy'],
  ['UI-058', 'PreviewCanvas', 'Composition / canvas'],
  ['UI-059', 'Characteristic', 'Game / characteristic'],
  ['UI-060', 'CharacteristicList', 'Game renderer / characteristic list'],
  ['UI-061', 'CompositeIndicator', 'Game / composite indicator'],
  ['UI-062', 'Resource', 'Game / resource'],
  ['UI-063', 'ResourceGroup', 'Game / resource group'],
  ['UI-064', 'CatalogView', 'Game / catalog view'],
  ['UI-065', 'EntityListItem (catalog item)', 'Game / catalog item'],
  ['UI-066', 'ViewGroup', 'Game / view group'],
  ['UI-067', 'PresentationSurfaceFrame + PresentationRenderer', 'Game sample / header and card'],
  ['UI-068', 'PresentationSurfaceFrame + PresentationRenderer', 'Game sample / configured page'],
  ['UI-069', 'Spinner', 'States / loading indicator'],
  ['UI-070', 'Skeleton', 'States / placeholder'],
  ['UI-071', 'StatePanel kind=empty', 'States / empty variant'],
  ['UI-072', 'StatePanel kind=error', 'States / error variant'],
  ['UI-073', 'InlineAlert', 'States / inline feedback'],
  ['UI-074', 'Notification', 'States / toast notification'],
] as const;
const sectionForExample = (example: string) => {
  if (example.startsWith('Buttons')) return 'buttons';
  if (example.startsWith('Forms')) return 'forms';
  if (example.startsWith('Navigation') || example.startsWith('Workspace')) return 'navigation';
  if (example.startsWith('Collections') || example.startsWith('Content')) return 'collections';
  if (example.startsWith('Game') || example.startsWith('Presentation')) return 'game';
  if (example.startsWith('States')) return 'states';
  if (example.startsWith('Overlay')) return 'overlays';
  return 'composition';
};

const nodes: PresentationNode[] = [
  {
    kind: 'layout', nodeKey: 'sample-stats', title: 'Характеристики — две колонки',
    params: { version: 1, type: 'stat-list', columns: 2, format: '$0', expressions: [], condition: '', entries: [
      { source: { kind: 'Base', fieldId: 'strength' }, label: 'Сила' },
      { source: { kind: 'Base', fieldId: 'agility' }, label: 'Ловкость' },
      { source: { kind: 'Base', fieldId: 'wisdom' }, label: 'Мудрость' },
      { source: { kind: 'Base', fieldId: 'long-text' }, label: 'Очень длинная подпись характеристики для проверки переноса строки' },
      { source: { kind: 'Base', fieldId: 'false-flag' }, label: 'Ложный флаг' },
      { source: { kind: 'Base', fieldId: 'empty-text' }, label: 'Пустая строка' },
      { source: { kind: 'Base', fieldId: 'zero-number' }, label: 'Нулевое число' },
    ] }, children: [],
  },
  {
    kind: 'layout', nodeKey: 'sample-resource', title: 'Здоровье',
    params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hp' }, maximum: { kind: 'Base', fieldId: 'hpMax' }, showBar: true, size: 'medium' }, children: [],
  },
  {
    kind: 'layout', nodeKey: 'sample-resource-cases', title: 'Ресурсы — граничные значения',
    params: { version: 1, type: 'group', direction: 'column', columns: 1, gap: 'small', appearance: 'plain' },
    children: [
      { kind: 'layout', nodeKey: 'resource-zero', title: 'Ноль из 24', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpZero' }, maximum: { kind: 'Base', fieldId: 'hpCaseMax' }, showBar: true, size: 'medium' }, children: [] },
      { kind: 'layout', nodeKey: 'resource-full', title: 'Полный ресурс — 24 из 24', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpFull' }, maximum: { kind: 'Base', fieldId: 'hpCaseMax' }, showBar: true, size: 'medium' }, children: [] },
      { kind: 'layout', nodeKey: 'resource-over-maximum', title: 'Текстовое значение выше максимума — 39 из 24', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpOver' }, maximum: { kind: 'Base', fieldId: 'hpCaseMax' }, showBar: true, size: 'medium' }, children: [] },
      { kind: 'layout', nodeKey: 'resource-long-values', title: 'Длинные числовые значения', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpLong' }, maximum: { kind: 'Base', fieldId: 'hpLongMax' }, showBar: true, size: 'medium' }, children: [] },
      { kind: 'layout', nodeKey: 'resource-zero-maximum', title: 'Нулевой максимум — без шкалы', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpOver' }, maximum: { kind: 'Base', fieldId: 'hpZeroMax' }, showBar: true, size: 'medium' }, children: [] },
      { kind: 'layout', nodeKey: 'resource-virtual-maximum', title: 'Виртуальный максимум — без редактора', params: { version: 1, type: 'resource', current: { kind: 'Base', fieldId: 'hpFull' }, maximum: { kind: 'Virtual', fieldId: 'hpVirtualMax' }, showBar: true, size: 'medium' }, children: [] },
    ],
  },
  {
    kind: 'layout', nodeKey: 'sample-composite-short', title: 'Класс брони',
    params: { version: 1, type: 'composite', parts: [{ text: 'КБ ' }, { source: { kind: 'Base', fieldId: 'armor' } }], primary: { kind: 'Base', fieldId: 'armor' }, size: 'compact' }, children: [],
  },
  {
    kind: 'layout', nodeKey: 'sample-composite-expressive', title: 'Проверка ловкости',
    params: { version: 1, type: 'composite', parts: [{ text: 'Сложность: ' }, { source: { kind: 'Base', fieldId: 'agility' } }, { text: ' — Ловкость, бонус ' }, { source: { kind: 'Base', fieldId: 'initiative-bonus' }, signed: true }], primary: null, size: 'medium' }, children: [],
  },
  {
    kind: 'layout', nodeKey: 'sample-groups', title: 'Одноколоночная группа · plain',
    params: { version: 1, type: 'group', direction: 'column', columns: 1, gap: 'medium', appearance: 'plain' },
    children: [
      {
        kind: 'layout', nodeKey: 'sample-group-plain-multi', title: 'Вложенная группа · plain · две колонки',
        params: { version: 1, type: 'group', direction: 'row', columns: 2, gap: 'small', appearance: 'plain' },
        children: [
          {
            kind: 'layout', nodeKey: 'sample-formula-stat', title: 'Значение и вычисленное выражение',
            params: { version: 1, type: 'stat-list', columns: 1, format: '$0 (${1:s})', expressions: ['floor(($0-10)/2)'], condition: '', entries: [
              { source: { kind: 'Base', fieldId: 'formula-score' }, label: 'Проверочное значение 8' },
            ] }, children: [],
          },
          {
            kind: 'layout', nodeKey: 'sample-group-inner-panel', title: 'Вложенная группа · panel · две колонки',
            params: { version: 1, type: 'group', direction: 'row', columns: 2, gap: 'medium', appearance: 'panel' },
            children: [
              {
                kind: 'layout', nodeKey: 'sample-panel-stats', title: 'Демоданные разных типов',
                params: { version: 1, type: 'stat-list', columns: 2, format: '$0', expressions: [], condition: '', entries: [
                  { source: { kind: 'Base', fieldId: 'long-text' }, label: 'Длинная подпись внутри панели' },
                  { source: { kind: 'Base', fieldId: 'false-flag' }, label: 'Boolean false' },
                  { source: { kind: 'Base', fieldId: 'empty-text' }, label: 'Пустая строка' },
                  { source: { kind: 'Base', fieldId: 'zero-number' }, label: 'Ноль' },
                ] }, children: [],
              },
              {
                kind: 'layout', nodeKey: 'sample-panel-composite', title: 'Бонус к инициативе',
                params: { version: 1, type: 'composite', parts: [{ text: 'Инициатива ' }, { source: { kind: 'Base', fieldId: 'initiative-bonus' }, signed: true }, { text: ' к проверке' }], primary: null, size: 'compact' }, children: [],
              },
            ],
          },
        ],
      },
    ],
  },
];
const sampleSheet: ComputedSheet = {
  contentRevision: 1,
  templateContentRevision: 1,
  description: 'Offline showcase sample',
  baseFields: [
    { id: 'strength', key: 'strength', title: 'Сила', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 16, isExplicit: true },
    { id: 'agility', key: 'agility', title: 'Ловкость', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 14, isExplicit: true },
    { id: 'wisdom', key: 'wisdom', title: 'Мудрость', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 12, isExplicit: true },
    { id: 'hp', key: 'hp', title: 'Здоровье', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 18, isExplicit: true },
    { id: 'hpMax', key: 'hpMax', title: 'Максимум здоровья', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 24, isExplicit: true },
    { id: 'hpZero', key: 'hpZero', title: 'Текущее здоровье', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 0, isExplicit: true },
    { id: 'hpFull', key: 'hpFull', title: 'Текущее здоровье', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 24, isExplicit: true },
    { id: 'hpOver', key: 'hpOver', title: 'Текущее здоровье', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 39, isExplicit: true },
    { id: 'hpCaseMax', key: 'hpCaseMax', title: 'Максимум здоровья', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 24, isExplicit: true },
    { id: 'hpLong', key: 'hpLong', title: 'Текущее здоровье', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 123456789012345, isExplicit: true },
    { id: 'hpLongMax', key: 'hpLongMax', title: 'Максимум здоровья', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 123456789012346, isExplicit: true },
    { id: 'hpZeroMax', key: 'hpZeroMax', title: 'Максимум здоровья', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 0, isExplicit: true },
    { id: 'armor', key: 'armor', title: 'Класс брони', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 15, isExplicit: true },
    { id: 'long-text', key: 'long-text', title: 'Строковая характеристика с очень длинным названием для проверки адаптивной сетки', description: '', valueType: 'String', typeRevision: 1, options: [], effectiveValue: 'Длинное строковое значение для ручной проверки переноса и сохранения свободного места для соседней характеристики', isExplicit: true },
    { id: 'false-flag', key: 'false-flag', title: 'Ложный флаг', description: '', valueType: 'Boolean', typeRevision: 1, options: [], effectiveValue: false, isExplicit: true },
    { id: 'empty-text', key: 'empty-text', title: 'Пустая строка', description: '', valueType: 'String', typeRevision: 1, options: [], effectiveValue: '', isExplicit: true },
    { id: 'zero-number', key: 'zero-number', title: 'Нулевое число', description: '', valueType: 'Number', typeRevision: 1, options: [], effectiveValue: 0, isExplicit: true },
    { id: 'formula-score', key: 'formula-score', title: 'Проверочное значение', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 8, isExplicit: true },
    { id: 'initiative-bonus', key: 'initiative-bonus', title: 'Бонус инициативы', description: '', valueType: 'Integer', typeRevision: 1, options: [], effectiveValue: 3, isExplicit: true },
  ],
  formulaContentRevisions: [],
  virtualFields: [{ id: 'hpVirtualMax', key: 'hp-virtual-max', title: 'Виртуальный максимум здоровья', description: '', resultType: 'Integer', value: 30, diagnostic: null }],
};

function DemoInlineValue({
  field,
  value,
  display,
  label,
  numericPrefix,
  onCommitValue,
}: {
  field: ComputedSheet['baseFields'][number];
  value: JsonValue;
  display: React.ReactNode;
  label: string;
  numericPrefix: string;
  onCommitValue: (value: JsonValue) => void;
}) {
  const inlineString = field.valueType === 'String';
  const inlineNumeric = field.valueType === 'Integer' || field.valueType === 'Number';
  const [rawDraft, setRawDraft] = useState<string>();
  const [draftValue, setDraftValue] = useState<JsonValue>();
  const [issue, setIssue] = useState<string>();
  const resetDraft = () => {
    setRawDraft(undefined);
    setDraftValue(undefined);
    setIssue(undefined);
  };

  return <InlineValueEditor
    display={display}
    label={label}
    disabled={false}
    issue={issue}
    empty={inlineString && display === ''}
    compactNumeric={inlineNumeric}
    onCommit={() => {
      if (draftValue !== undefined && !issue) onCommitValue(draftValue);
      resetDraft();
    }}
  >
    <div onKeyDown={event => {
      if (event.key === 'Escape') resetDraft();
    }}>
      <ValueInput
        validationPresentation="accessible"
        validationMessage={issue}
        field={{ valueType: field.valueType, options: field.options }}
        value={value}
        compact
        inline
        inlineNumeric={inlineNumeric}
        inlineString={inlineString}
        numericPrefix={numericPrefix}
        controlledNumericDraft={rawDraft}
        onRawChange={setRawDraft}
        onChange={setDraftValue}
        onValidityChange={setIssue}
      />
    </div>
  </InlineValueEditor>;
}

function DemoCard({ id, title, children, note }: { id: string; title: string; children: React.ReactNode; note?: string }) {
  return <section className={styles.demo} id={id}><div className={styles.demoHeading}><span>{id}</span><h3>{title}</h3></div>{note && <p className={styles.note}>{note}</p>}<div className={styles.demoBody}>{children}</div></section>;
}

function ControlledNavigationTree({ editor = false }: { editor?: boolean }) {
  const [expandedIds, setExpandedIds] = useState<string[]>(['root', 'characters']);
  const [selectedId, setSelectedId] = useState<string>();
  const nodes: NavigationTreeNode[] = [
    {
      id: 'root',
      label: 'Кампания',
      icon: <NavigationIcon name="home" />,
      children: [
        {
          id: 'characters',
          label: 'Персонажи',
          icon: <NavigationIcon name="people" />,
          children: [
            { id: 'hero', label: 'Элара Винтерборн — длинное имя персонажа', icon: <NavigationIcon name="people" /> },
          ],
        },
        { id: 'journal', label: 'Журнал', icon: <NavigationIcon name="document" /> },
      ],
    },
  ];
  const treeProps = {
    label: editor ? 'Иерархия редактора' : 'Кампания',
    nodes,
    expandedIds,
    selectedId,
    onExpandedChange: setExpandedIds,
    onSelect: setSelectedId,
  };

  return <>
    {editor ? <EditorHierarchy {...treeProps} /> : <NavigationTree {...treeProps} />}
    <p aria-live="polite">{selectedId ? `Выбранный узел: ${selectedId}` : 'Выберите узел дерева.'}</p>
  </>;
}

type DemoCatalogEntry = {
  id: string;
  title: string;
  category: string;
  description: string;
  properties: readonly { label: string; value: string }[];
  quantity: number;
};

const demoCatalogEntries: readonly DemoCatalogEntry[] = [
  {
    id: 'quiet-ring',
    title: 'Кольцо тихого шага',
    category: 'Артефакт',
    description: 'Подавляет звук шагов владельца на каменной поверхности.',
    quantity: 1,
    properties: [
      { label: 'Материал', value: 'Серебро и лунный кварц' },
      { label: 'Настройка', value: 'Требуется' },
      { label: 'Происхождение', value: 'Северные Пределы' },
    ],
  },
  {
    id: 'track-lore',
    title: 'Чтение следов',
    category: 'Навык',
    description: 'Позволяет восстановить направление и примерный возраст следа.',
    quantity: 2,
    properties: [
      { label: 'Характеристика', value: 'Мудрость' },
      { label: 'Подготовка', value: 'Экспертная' },
    ],
  },
  {
    id: 'oath-of-moon',
    title: 'Лунный обет',
    category: 'Способность',
    description: 'Защитное обещание, связанное с ночным небом.',
    quantity: 3,
    properties: [
      { label: 'Источник', value: 'Орден Серебряного Ключа' },
      { label: 'Триггер', value: 'Союзник рядом получает угрозу' },
      { label: 'Длительность', value: 'До рассвета' },
    ],
  },
];

const manyDemoCatalogEntries: readonly DemoCatalogEntry[] = [
  ...demoCatalogEntries,
  ...Array.from({ length: 5 }, (_, repetition) => demoCatalogEntries.map((entry, index) => ({
    ...entry,
    id: `${entry.id}-copy-${repetition + 1}`,
    title: `${entry.title} — экземпляр ${repetition + 2}`,
    quantity: entry.quantity + repetition + index + 1,
  }))).flat(),
];

function CatalogShowcase() {
  const [layout, setLayout] = useState<'list' | 'table'>('list');
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [datasetSize, setDatasetSize] = useState<'empty' | 'one' | 'regular' | 'many'>('regular');
  const [showAdditionalColumns, setShowAdditionalColumns] = useState(true);
  const [openedEntry, setOpenedEntry] = useState<DemoCatalogEntry | null>(null);

  const selectedEntries = datasetSize === 'empty'
    ? []
    : datasetSize === 'one'
      ? demoCatalogEntries.slice(0, 1)
      : datasetSize === 'many' ? manyDemoCatalogEntries : demoCatalogEntries;
  const entries = selectedEntries
    .filter(entry => `${entry.title} ${entry.category} ${entry.description} ${entry.properties.map(property => `${property.label} ${property.value}`).join(' ')}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((left, right) => left.title.localeCompare(right.title, 'ru') * (sortOrder === 'asc' ? 1 : -1));

  const items = entries.map(entry => ({
    id: entry.id,
    content: layout === 'list'
      ? <EntityListItem
          title={entry.title}
          category={entry.category}
          description={entry.description}
          meta={entry.properties.map(property => `${property.label}: ${property.value}`).join(' · ')}
          onOpen={() => setOpenedEntry(entry)}
        />
       : <tr key={entry.id}>
          <DataTableCell as="th" scope="row" sizing="fill">{entry.title}</DataTableCell>
          {showAdditionalColumns && <>
            <DataTableCell>{entry.category}</DataTableCell>
            <DataTableCell preserveWhitespace>{entry.properties.map(property => `${property.label}: ${property.value}`).join('\n')}</DataTableCell>
          </>}
          <DataTableCell sizing="control" contentAlign="start">{entry.quantity}</DataTableCell>
          <DataTableCell sizing="control"><Button size="small" onClick={() => setOpenedEntry(entry)}>Открыть образец</Button></DataTableCell>
        </tr>,
  }));

  return <>
    <CatalogView
      layout={layout}
      appearance={layout === 'table' ? 'presentation' : undefined}
      items={items}
      minItemWidth="18rem"
      toolbar={<div className={styles.row}>
        <CampaignSearchToolbar search={{ searchTerm: search, onSearchChange: setSearch, placeholder: 'Поиск по демонстрационным записям', 'aria-label': 'Поиск по демонстрационным записям' }} searchMaxWidth="22rem" variant={layout === 'table' ? 'presentation' : undefined} />
        <Select aria-label="Порядок сортировки" value={sortOrder} onChange={event => setSortOrder(event.target.value === 'desc' ? 'desc' : 'asc')}>
          <option value="asc">Название: А—Я</option>
          <option value="desc">Название: Я—А</option>
        </Select>
        <Select aria-label="Набор офлайн-записей" value={datasetSize} onChange={event => setDatasetSize(event.target.value as typeof datasetSize)}>
          <option value="empty">0 записей</option>
          <option value="one">1 запись</option>
          <option value="regular">Обычный набор</option>
          <option value="many">Много записей</option>
        </Select>
        <SegmentedControl
          label="Вид каталога"
          value={layout}
          onValueChange={value => {
            if (value === 'list' || value === 'table') setLayout(value);
          }}
          options={[{ value: 'list', label: 'Список' }, { value: 'table', label: 'Таблица' }]}
        />
        {layout === 'table' && <Checkbox checked={showAdditionalColumns} onChange={event => setShowAdditionalColumns(event.target.checked)} label="Дополнительные колонки" />}
      </div>}
      header={layout === 'table' ? <thead><tr>
        <DataTableCell as="th" scope="col" sizing="fill">Запись</DataTableCell>
        {showAdditionalColumns && <>
          <DataTableCell as="th" scope="col" sizing="fill">Категория</DataTableCell>
          <DataTableCell as="th" scope="col" sizing="fill">Доступные свойства</DataTableCell>
        </>}
        <DataTableCell as="th" scope="col" sizing="control" contentAlign="start">Количество</DataTableCell>
        <DataTableCell as="th" scope="col" sizing="control">Действие</DataTableCell>
      </tr></thead> : undefined}
      emptyState={<StatePanel kind="empty" title={search ? 'Ничего не найдено' : 'Каталог пуст'}>Показаны только статические демонстрационные записи; реальные игровые данные не загружаются.</StatePanel>}
    />
    <ModalPortal isOpen={openedEntry !== null} onClose={() => setOpenedEntry(null)} title={openedEntry?.title} footer={<Button onClick={() => setOpenedEntry(null)}>Закрыть</Button>}>
      {openedEntry && <>
        <p>{openedEntry.description}</p>
        <PropertyList items={openedEntry.properties.map(property => ({ id: `${openedEntry.id}-${property.label}`, label: property.label, value: property.value }))} />
        <p>Локальный просмотр образца. Игровая запись не создана и не изменена.</p>
      </>}
    </ModalPortal>
  </>;
}

function Showcase() {
  const { themeConfig, setPreset, setCustomColors } = useTheme();
  const [containerWidth, setContainerWidth] = useState(960);
  const [demoSheet, setDemoSheet] = useState<ComputedSheet>(() => ({
    ...sampleSheet,
    baseFields: sampleSheet.baseFields.map(field => ({ ...field, options: [...field.options] })),
    formulaContentRevisions: [...sampleSheet.formulaContentRevisions],
    virtualFields: sampleSheet.virtualFields.map(field => ({ ...field })),
  }));
  const [value, setValue] = useState('Орден Серебряного Ключа');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('human');
  const [selectedListEntry, setSelectedListEntry] = useState('second');
  const [choice, setChoice] = useState('A');
  const [checked, setChecked] = useState(true);
  const [toggle, setToggle] = useState(true);
  const [range, setRange] = useState(55);
  const [tab, setTab] = useState('overview');
  const [dialog, setDialog] = useState(false);
  const [notificationKey, setNotificationKey] = useState(0);
  const [notificationKind, setNotificationKind] = useState<'success' | 'error' | 'warning' | 'info'>('success');
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [popoverAnchor, setPopoverAnchor] = useState<HTMLElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [markdown, setMarkdown] = useState('# Заметка\n\nТекст **образца** для предпросмотра.');
  const presets = Object.keys(PRESET_LABELS) as PresetTheme[];
  const options = [{ value: 'human', label: 'Человек' }, { value: 'elf', label: 'Эльф' }, { value: 'dwarf', label: 'Длинное имя народа — горный дварф' }];
  const navItems = [{ id: 'overview', label: 'Обзор' }, { id: 'characters', label: 'Персонажи' }, { id: 'journal', label: 'Журнал' }];
  const renderDemoValue = (reference: FieldReference, label: string, display?: React.ReactNode, numericPrefix = ''): React.ReactNode => {
    if (reference.kind !== 'Base' || !['armor', 'hp', 'hpMax', 'empty-text'].includes(reference.fieldId) || display === undefined) return undefined;
    const field = demoSheet.baseFields.find(item => item.id === reference.fieldId);
    if (!field) return undefined;
    return <DemoInlineValue
      field={field}
      value={field.effectiveValue}
      display={display}
      label={label}
      numericPrefix={numericPrefix}
      onCommitValue={nextValue => setDemoSheet(current => ({
        ...current,
        baseFields: current.baseFields.map(item => item.id === field.id ? { ...item, effectiveValue: nextValue } : item),
      }))}
    />;
  };

  return <div className={styles.app}>
    <header className={styles.top}>
      <div><p className={styles.eyebrow}>THE DUNGEON NOTEBOOK · SDK</p><h1>Component Showcase</h1><p>Интерактивная галерея публичных компонентов и явно отмеченных границ покрытия.</p></div>
      <ThemeToggle />
    </header>
    <div className={styles.controls}>
      <label>Ширина контейнера <select value={containerWidth} onChange={event => setContainerWidth(Number(event.target.value))}>{[280,320,390,480,640,960,1440].map(width => <option key={width} value={width}>{width} px</option>)}</select></label>
      <label>Тема <select value={themeConfig.type === 'preset' ? themeConfig.name : 'custom'} onChange={event => event.target.value === 'custom' ? setCustomColors({ bgPrimary: '#f4efe6', textPrimary: '#32271f', accentColor: '#80552d', progressFrom: '#c04b39', progressTo: '#548b63' }) : setPreset(event.target.value as PresetTheme)}>{presets.map(name => <option key={name} value={name}>{PRESET_LABELS[name]}</option>)}<option value="custom">Пользовательская</option></select></label>
      <span>Контейнер: 280, 320, 390, 480, 640, 960 или 1440 px</span>
      <span>Настройки сохраняются только в localStorage этого origin (127.0.0.1:4177), серверная синхронизация отключена отсутствием userId.</span>
    </div>
    <div className={styles.layout}>
      <SectionNav aria-label="Разделы Showcase" density="compact" items={[['buttons','Кнопки'],['forms','Формы'],['navigation','Навигация'],['collections','Списки и таблицы'],['composition','Композиция'],['overlays','Оверлеи'],['game','Игровые'],['states','Состояния'],['registry','Реестр UI-001–074']].map(([id,label]) => ({ label, to: `#${id}` }))} />
      <main className={styles.content} style={{ width: `min(100%, ${containerWidth}px)` }}>
        <PageHeader title="SDK components" subtitle="Пробные значения не отправляются в API. Ширину можно менять отдельно от продуктивного Web." headingLevel={2} />
        <DemoCard id="buttons" title="Button и IconButton" note="Канонические размеры/варианты; обработчики показывают локальную интеракцию.">
          <div className={styles.row}>{(['primary','secondary','outline','ghost','danger','link'] as const).map(variant => <Button key={variant} variant={variant}>{variant}</Button>)}</div>
          <div className={styles.row}>{(['small','default','large'] as const).map(size => <Button key={size} size={size}>{size}</Button>)}<Button disabled>Disabled</Button><Button busy>Loading</Button><Button size="small">Очень длинная подпись кнопки для проверки переноса</Button></div>
          <div className={styles.row}><IconButton icon="edit" title="Редактировать" size="small" variant="ghost" onClick={() => setValue('Изменено локально')} /><IconButton icon="view" title="Просмотр" size="medium" variant="secondary" onClick={() => setValue('Просмотрен образец')} /><IconButton icon="add" title="Добавить" size="large" variant="primary" onClick={() => setValue('Добавлен образец')} /><IconButton icon="delete" title="Удалить" size="large" variant="danger" disabled onClick={() => undefined} /><LinkButton to="#forms" size="small">Ссылка-кнопка</LinkButton><DragHandle label="Переместить пример" /></div>
        </DemoCard>
        <DemoCard id="forms" title="Поля, выбор и формы">
          <FormGrid minColumnWidth="14rem">
            <Field label="Название кампании" htmlFor="demo-name" hint="Подсказка связана через id"><Input id="demo-name" aria-describedby="demo-name-hint" variant="single-line" value={value} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setValue(event.target.value)} /></Field>
            <Field label="Ошибочное поле" htmlFor="demo-invalid" error="Проверьте значение"><Input id="demo-invalid" aria-describedby="demo-invalid-error" variant="single-line" aria-invalid="true" defaultValue="!" /></Field>
            <Field label="Отключённое поле" htmlFor="demo-disabled"><Input id="demo-disabled" variant="single-line" disabled value="Только чтение" readOnly /></Field>
            <Field label="Число" htmlFor="demo-number"><NumberInput id="demo-number" value="12" onValueChange={() => undefined} /></Field>
            <Field label="Описание" htmlFor="demo-text"><Textarea id="demo-text" variant="multiline" rows={3} defaultValue="Длинное многострочное значение для примера." /></Field>
            <Field label="Только чтение" htmlFor="demo-readonly"><Textarea id="demo-readonly" variant="multiline" rows={2} readOnly defaultValue="Пробное значение только для чтения." /></Field>
            <Field label="Система" htmlFor="demo-select"><Select id="demo-select" label="Система" selectedValue={selected} onValueChange={(next: string | null) => setSelected(next ?? '')} options={options} /></Field>
            <Combobox label="Народ" value={selected} query={query} onQueryChange={setQuery} onValueChange={(next: string | null) => setSelected(next ?? '')} options={options} allowClear />
            <Combobox label="Народ — loading/error" value={null} query={query} onQueryChange={setQuery} onValueChange={() => undefined} options={[]} loading error="Не удалось загрузить варианты" />
            <SearchBar searchTerm={query} onSearchChange={setQuery} placeholder="Поиск по галерее" loading />
            <Checkbox checked={checked} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setChecked(event.target.checked)} label="Показывать скрытые элементы" />
            <RadioGroup name="demo-radio" label="Режим" value={choice} onValueChange={setChoice} options={[{ value: 'A', label: 'Вариант A' }, { value: 'B', label: 'Вариант B' }, { value: 'C', label: 'Недоступен', disabled: true }]} />
            <Switch checked={toggle} onCheckedChange={setToggle} label="Включить параметр" />
            <SegmentedControl label="Раздел" value={tab} onValueChange={setTab} options={navItems.map(item => ({ value: item.id, label: item.label }))} />
            <Slider min={0} max={100} value={range} label="Уровень" onValueChange={setRange} />
            <FileInput buttonLabel="Выбрать локальный файл" />
          </FormGrid>
          <FieldSet legend="Группа параметров"><Checkbox checked={checked} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setChecked(event.target.checked)} label="Групповой флажок" /></FieldSet>
          <p>Пробное значение: {selected}; диапазон: {range}</p>
        </DemoCard>
        <DemoCard id="navigation" title="Навигация и рабочая область">
          <Breadcrumbs items={[{ label: 'Кампании', path: '/' }, { label: 'Серебряный Ключ', path: '/showcase' }, { label: 'Обзор' }]} />
          <TabBar tabs={navItems.map(item => ({ ...item, path: item.id }))} basePath="/showcase" activeTabId={tab} />
          <div className={styles.row}><NavigationIcon name="home" />{([24,32,40,48,64] as const).map(size => <Avatar key={size} size={size} name="Элара Винтерборн" />)}<Badge>GM</Badge><Divider /><ThemeToggle /></div>
          <SectionNav aria-label="Разделы кампании" items={navItems.map(item => ({ label: item.label, to: `#${item.id}` }))} />
          <NavigationListItem title="Раздел кампании" description="Навигационный item" tags={[{ key: 'demo', label: 'Пример' }]} to="#collections" />
          <GlobalSidebar navItems={navItems.map(item => ({ id: item.id, label: item.label, icon: 'home', path: `#${item.id}` }))} brand="TDN Showcase" />
          <GlobalSidebar variant="header" navItems={navItems.map(item => ({ id: item.id, label: item.label, icon: 'home', path: `#${item.id}` }))} brand="TDN Showcase" />
          <ControlledNavigationTree />
          <WorkspaceLayout navigation={<NavigatorPanel title="Навигатор" collapsed={false} width={240} onCollapsedChange={() => undefined} onWidthChange={() => undefined}><ControlledNavigationTree /></NavigatorPanel>}><ToolbarLayout><Button size="small">Создать</Button></ToolbarLayout><WorkspaceTab title="Обзор" icon={<NavigationIcon name="home" />} active onActivate={() => setTab('overview')} onRequestClose={() => undefined} /></WorkspaceLayout>
          <OpenMaterialsList items={[{ id: 'hero', title: 'Элара Винтерборн', icon: <NavigationIcon name="people" /> }, { id: 'session', title: 'Сессия 14 — Длинное название заметки', icon: <NavigationIcon name="document" /> }]} activeId="hero" onActivate={() => undefined} onRequestClose={() => undefined} onAdd={() => undefined} />
          <BottomNavigation aria-label="Пример навигации" items={navItems.map(item => ({ id: item.id, label: item.label, to: `#${item.id}`, icon: <NavigationIcon name="home" />, active: item.id === tab }))} />
        </DemoCard>
        <DemoCard id="collections" title="Списки, карточки и таблица">
          <List columns={2} minItemWidth="14rem"><ListItem meta="Мета-информация">Обычный элемент</ListItem><ListItem density="compact" secondary="Необязательное описание" actions={<Button size="small">Открыть</Button>}>Длинное имя объекта</ListItem></List>
          <h3>Selectable (controlled)</h3>
          <List variant="selectable" gap="small">
            {[['first', 'Первая строка'], ['second', 'Выбранная строка'], ['third', 'Третья строка']].map(([id, label]) => (
              <ListItem key={id} clickable selected={selectedListEntry === id} onClick={() => setSelectedListEntry(id)}>{label}</ListItem>
            ))}
          </List>
          <p aria-live="polite">Выбрана строка: {selectedListEntry}. Используйте клик, Enter или Space.</p>
          <h3>Grouped</h3>
          <List variant="grouped" gap="small" groups={[
            { id: 'list-people', heading: 'Персонажи', children: <ListItem>Элара Винтерборн</ListItem> },
            { id: 'list-places', heading: 'Локации', children: <ListItem>Северные Пределы</ListItem> },
          ]} />
          <EntityListItem title="Элара Винтерборн" category="Персонаж" description="Длинная подпись" />
          <EntityReference available={false} unavailableLabel="Персонаж Элара Винтерборн недоступен" />
          <EntityCard title="Серебряный Ключ" description="Длинное описание образца кампании" />
          <div className={styles.row}>{(['plain','outlined','interactive','media'] as const).map(variant => <CardPanel key={variant} variant={variant} title={`Card ${variant}`}><p>Содержимое карточки.</p></CardPanel>)}</div>
          <DataTable><thead><tr><DataTableCell as="th">Название</DataTableCell><DataTableCell as="th">Состояние</DataTableCell></tr></thead><tbody><DataTableRow change="modified"><DataTableCell>Элара Винтерборн</DataTableCell><DataTableCell><Badge>Изменена</Badge></DataTableCell></DataTableRow><DataTableRow change="added"><DataTableCell>Неприсвоенное длинное значение для проверки адаптации</DataTableCell><DataTableCell>Добавлена</DataTableCell></DataTableRow><DataTableRow change="deleted"><DataTableCell>Удалённый пример</DataTableCell><DataTableCell>Удалена</DataTableCell></DataTableRow></tbody></DataTable>
        </DemoCard>
        <DemoCard id="composition" title="Композиция и редакторские области">
          <Panel workspace density="default" header={<PanelHeader title="Рабочая панель" actions={<Button size="small">Действие</Button>} />} toolbar={<ToolbarLayout>Панель инструментов</ToolbarLayout>}><p>Содержимое панели.</p></Panel>
          <Panel title="Compact panel" density="compact"><p>Более плотное содержимое.</p></Panel>
          <Section title="Смысловой раздел"><Accordion title="Раскрыть подробности"><p>Длинное содержание раскрываемой группы.</p></Accordion></Section>
          <PropertyList items={[{ id: 'system', label: 'Система', value: 'Fantasy d20' }, { id: 'players', label: 'Игроки', value: '4' }]} />
          <ActionRow><Button size="small">Сохранить</Button><Button size="small" variant="secondary">Отмена</Button></ActionRow>
          <Splitter orientation="vertical" value={280} min={180} max={420} label="Ширина навигатора" onValueChange={() => undefined} />
          <div className={styles.contextTarget}><DockTarget dragging activePlacement="left" onPreview={() => undefined} onDrop={() => undefined} /></div>
          <Inspector title="Свойства" selection={{ label: 'Кампания', readOnly: true }} groups={[{ id: 'basic', title: 'Основные', properties: [{ id: 'name', label: 'Название', value: 'Образец' }] }]} />
          <ComponentPalette title="Компоненты" onAdd={() => undefined} groups={[{ id: 'game', label: 'Игровые', items: [{ id: 'resource', label: 'Ресурс', icon: <NavigationIcon name="chart" /> }, { id: 'stats', label: 'Список характеристик', icon: <NavigationIcon name="layout" /> }] }]} />
          <ControlledNavigationTree editor />
          <PreviewCanvas widthPreset="narrow" onWidthPresetChange={() => undefined} sample><p>Холст предпросмотра</p></PreviewCanvas>
        </DemoCard>
        <DemoCard id="overlays" title="Меню, подсказки и диалоги">
          <div className={styles.row}><Tooltip text="Текст подсказки">{(props: { 'aria-describedby'?: string }) => <Button aria-describedby={props['aria-describedby']}>Наведи или сфокусируй</Button>}</Tooltip><Button ref={setPopoverAnchor} onClick={() => setPopoverOpen(!popoverOpen)}>Popover</Button><DropdownMenu buttonTitle="Меню действий" items={[{ label: 'Переименовать', onClick: () => setValue('Переименовано') }, { label: 'Недоступное действие', disabled: true }]} /><Button onClick={() => setModalOpen(true)}>Диалог</Button><Button onClick={() => setDrawerOpen(true)}>Drawer</Button><Button onClick={() => setSheetOpen(true)}>Bottom sheet</Button><Button onClick={() => setFullscreenOpen(true)}>Fullscreen editor</Button><Button onClick={() => setDialog(true)}>Подтверждение</Button></div>
          <Popover open={popoverOpen} anchor={popoverAnchor} onOpenChange={setPopoverOpen}><p>Область popover без сетевых данных.</p></Popover>
          <ContextMenu label="Действия образца" items={[{ label: 'Действие', onClick: () => setValue('Контекстное действие') }]}>{({ onContextMenu, onKeyDown }: { onContextMenu: React.MouseEventHandler<HTMLElement>; onKeyDown: React.KeyboardEventHandler<HTMLElement> }) => <div className={styles.contextTarget} tabIndex={0} onContextMenu={onContextMenu} onKeyDown={onKeyDown}>Нажмите правой кнопкой для контекстного меню</div>}</ContextMenu>
          <ModalPortal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Пример диалога" footer={<Button onClick={() => setModalOpen(false)}>Закрыть</Button>}><p>Диалог использует публичную геометрию SDK.</p></ModalPortal>
          <ConfirmationDialog isOpen={dialog} onCancel={() => setDialog(false)} onConfirm={() => setDialog(false)} title="Подтвердить действие?" confirmLabel="Подтвердить">Локальный образец подтверждения.</ConfirmationDialog>
          <Drawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} title="Боковая панель"><p>Содержимое drawer.</p></Drawer>
          <BottomSheet isOpen={sheetOpen} onClose={() => setSheetOpen(false)} title="Bottom sheet"><p>Пробное содержимое листа.</p></BottomSheet>
          <FullscreenEditor isOpen={fullscreenOpen} onClose={() => setFullscreenOpen(false)} onSave={() => setFullscreenOpen(false)} title="Редактор"><p>Полноэкранный режим с локальным черновиком.</p></FullscreenEditor>
        </DemoCard>
        <DemoCard id="game" title="Игровые компоненты — демоданные, не сохраняются" note="Изменения чисел/ресурсов и пустой строки остаются локальными. На локально редактируемой странице «Не заполнено» открывает пустой ввод; в режиме чтения интерактивной подсветки нет. Число и ресурс по-прежнему можно редактировать локально. UI-067/068 используют настоящий Campaign renderer и PresentationSurfaceFrame.">
          <div className={styles.row}><Statistic label="Уровень" value="7" /><Characteristic label="Сила" value="16" /><Resource label="Здоровье" value="18" secondaryValue="24" progress={{ value: .75, label: 'Здоровье', variant: 'default' }} size="medium" /></div>
          <CompositeIndicator label="Инициатива" parts={[{ id: 'bonus', value: '+4' }, { id: 'dex', value: 'Ловк. +2' }]} size="compact" />
          <CompositeIndicator label="Урон" parts={[{ id: 'dice', value: '1d8' }, { id: 'bonus', value: '+3' }]} size="medium" />
          <Characteristic label="Ловкость" value="14" variant="compact" />
          <Resource label="Фокус" value="3" secondaryValue="5" size="large" />
          <ResourceGroup items={[{ id: 'hp', label: 'Здоровье', value: '18', secondaryValue: '24', size: 'medium' }, { id: 'focus', label: 'Фокус', value: '3', secondaryValue: '5', size: 'compact' }]} />
           <ViewGroup title="Каталог — офлайн-примеры" appearance="panel" direction="vertical" gap="small"><CatalogShowcase /></ViewGroup>
           <ViewGroup title="Разные игровые данные" direction="grid" columns={2}><Characteristic label="Ловкость" value="14" /><Characteristic label="Мудрость" value="12" /></ViewGroup>
          <h4>Шапка — только identity</h4>
          <div className={styles.surfacePreview}><PresentationSurfaceFrame surface="header" widthMode="responsive" title="Элара Винтерборн" description="Следопыт · Серебряный Ключ" /></div>
          <h4>Шапка — длинная identity и renderer</h4>
          <div className={styles.surfacePreview}><PresentationSurfaceFrame surface="header" widthMode="responsive" title="Элара Винтерборн из Серебряного Ключа, следопыт северных земель" titleAside={<Badge>Исследователь</Badge>} description="Хранительница древних троп и проводник отряда через Северные Пределы. Это длинное описание предназначено для ручной проверки переноса текста в узкой поверхности." actions={<Button type="button" size="small" variant="secondary" disabled>Открыть лист</Button>}><PresentationRenderer roots={nodes.slice(0, 2)} sheet={demoSheet} surface="header" /></PresentationSurfaceFrame></div>
          <div className={styles.surfacePreview}><PresentationSurfaceFrame surface="card" widthMode="responsive" title="Торен Каменный Щит" description="Страж · Северные Пределы"><PresentationRenderer roots={[nodes[2]]} sheet={demoSheet} surface="card" /></PresentationSurfaceFrame></div>
          <h3>Страница · только чтение (без интерактивной подсветки)</h3>
          <PresentationSurfaceFrame surface="page" title="Страница характеристик — только чтение"><PresentationRenderer roots={nodes} sheet={demoSheet} surface="page" /></PresentationSurfaceFrame>
          <h3>Страница · локальное редактирование («Не заполнено» открывает пустой ввод)</h3>
          <PresentationSurfaceFrame surface="page" title="Страница характеристик — локальное редактирование"><PresentationRenderer roots={nodes} sheet={demoSheet} surface="page" renderValue={renderDemoValue} /></PresentationSurfaceFrame>
        </DemoCard>
        <DemoCard id="states" title="Состояния, markdown и обратная связь">
          <div className={styles.row}><Spinner size={24} /><ProgressBar value={.62} label="Загрузка образца" /><Skeleton /><Skeleton width="12rem" height="2rem" /></div>
          <StatePanel kind="empty" title="Пока пусто">Создайте первую запись.</StatePanel>
          <StatePanel kind="error" title="Не удалось загрузить" actions={<Button size="small">Повторить локально</Button>}>Без технических кодов и деталей.</StatePanel>
          <StatePanel kind="loading" title="Загрузка">Пробное состояние.</StatePanel>
          {(['info','success','warning','danger'] as const).map(variant => <InlineAlert key={variant} variant={variant}>InlineAlert: {variant}</InlineAlert>)}
          <StatePanel title="Информация" kind="info">Обычное информационное состояние.</StatePanel>
          <div className={styles.row}><select aria-label="Вид уведомления" value={notificationKind} onChange={event => setNotificationKind(event.target.value as typeof notificationKind)}>{(['success','error','warning','info'] as const).map(kind => <option key={kind}>{kind}</option>)}</select><Button onClick={() => setNotificationKey(key => key + 1)}>Показать уведомление</Button><ClampedText maxHeight="3rem">Длинное описание, которое ограничивается только визуально; исходное значение остаётся доступным в полном тексте строки и не теряется.</ClampedText></div>
          {notificationKey > 0 && <Notification key={notificationKey} eventKey={notificationKey} durationMs={10000} kind={notificationKind}>Локальный пример уведомления</Notification>}
          <MarkdownEditor value={markdown} onChange={(next: string) => setMarkdown(next)} />
          <MarkdownViewer value={markdown} />
          <EvaluatedInput initialValue="2 + 3" onCommit={() => undefined} />
        </DemoCard>
        <section id="registry" className={styles.registry}><h2>Реестр UI-001–074</h2><p>Имя после ID — точный компонент/вариант, интерактивный пример находится в указанной группе. Наличие записи само по себе не означает полной реализации спецификации; ограничения указаны отдельно.</p><div className={styles.registryList}>{registry.map(([id,name,example]) => <article key={id}><strong>{id}</strong><span>{name}</span><a href={`#${sectionForExample(example)}`}>{example}</a></article>)}</div>
          <h3>Явные ограничения соответствия</h3><ul><li>UI-050 (OverflowMenu), UI-071 (EmptyState) и UI-072 (ErrorState) не имеют отдельной реализации: показываются канонические DropdownMenu default и StatePanel variants без визуальных дублей.</li><li>UI-022/048 используют GlobalSidebar variants отдельно; API auth остаётся anonymous stub, запросов нет. Sidebar demo preferences принадлежат только localStorage этого origin.</li><li>Не все роутер-зависимые/viewport-зависимые состояния можно гарантировать на каждом размере экрана: BottomNavigation отображается только при media query SDK.</li><li>Контраст пользовательских тем автоматически не валидируется; выбранные цвета являются пробой, не подтверждением WCAG.</li><li>Анимации/порталы, нативные диалоги, клавиатура, список и адаптация требуют browser-only проверки; она в этой задаче не запускалась.</li><li>CatalogShowcase использует только локальные записи и не подключён к API; browser behavior примера не проверено.</li></ul>
        </section>
      </main>
    </div>
  </div>;
}

export default Showcase;
