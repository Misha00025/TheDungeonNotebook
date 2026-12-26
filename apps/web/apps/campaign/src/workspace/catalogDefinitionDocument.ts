import { CancelTool, EditTool, SaveTool } from '@tdn/shared';
import type { CollectionCardTool, DocumentModel, DocumentParameterGroup, DocumentServiceField } from '@tdn/shared';
import type { CatalogAttributeDefinition, CatalogAttributeOccurrence, CatalogContentEnvelope, CatalogMetadata, QuantityUnit } from './catalogTypes';
import { catalogAttributeIssue, catalogValueLabel } from './catalogModel';
import { catalogAttributeTags } from './catalogAttributeTags';
import type { CatalogDefinitionDraft } from './CatalogDefinitionFields';

type CommonInput = {
  draft: CatalogDefinitionDraft;
  definitions: CatalogAttributeDefinition[];
  showSettings?: boolean;
  showVisibility?: boolean;
  showEditRules?: boolean;
  includeCharacteristics?: boolean;
};

type ReadInput = CommonInput & {
  mode: 'read';
  canEdit: boolean;
  onEdit?: () => void;
};

type WriteInput = CommonInput & {
  mode: 'create' | 'edit';
  canEdit: boolean;
  canPublish: boolean;
  canCreate?: boolean;
  createLabel?: string;
  readOnly?: boolean;
  disabled: boolean;
  busy: boolean;
  recovering: boolean;
  dirty: boolean;
  blocked: boolean;
  onChange: {
    name: (value: string) => void;
    description: (value: string) => void;
    isHidden: (value: boolean) => void;
    quantityUnit: (value: QuantityUnit) => void;
    allowNegative: (value: boolean) => void;
  };
  onSave: () => void;
  onCreate: () => void;
  onCancel: () => void;
  extraWriteTools?: readonly CollectionCardTool[];
  nameValidation?: string;
};

export type CatalogDefinitionDocumentInput = ReadInput | WriteInput;

const quantityLabels: Record<QuantityUnit, string> = {
  Whole: 'Целое',
  Fractional: 'Дробное',
  Single: 'Единичное',
};

export function catalogAttributeNamedGroup(
  definitions: CatalogAttributeDefinition[],
  occurrences: CatalogAttributeOccurrence[],
  showEditRules = false,
): Extract<DocumentParameterGroup, { kind: 'named' }> {
  return {
    key: 'characteristics',
    heading: 'Характеристики',
    kind: 'named',
    fields: [{ key: 'attribute', label: 'Атрибут' }, { key: 'value', label: 'Значение' }],
    rows: occurrences.map(occurrence => {
      const definition = definitions.find(item => item.id === occurrence.attributeId);
      const issue = catalogAttributeIssue(definition, occurrence);
      const formatted = catalogAttributeTags(definitions, [occurrence])[0]?.values.join('; ')
        ?? catalogValueLabel(occurrence.value, definition);
      return {
        key: occurrence.id,
        values: {
          attribute: {
            text: definition?.title ?? 'Характеристика недоступна',
            ...(definition ? {} : { notes: [issue ?? 'Характеристика удалена или недоступна.'] }),
          },
          value: {
            text: formatted || 'Не задано',
            ...((issue || showEditRules && occurrence.editLevel === 'Character')
              ? { notes: [issue, showEditRules && occurrence.editLevel === 'Character' ? 'Изменяемый' : undefined].filter((note): note is string => Boolean(note)) }
              : {}),
          },
        },
      };
    }),
  };
}

export function catalogDefinitionDraftFromServer(metadata: CatalogMetadata, content: CatalogContentEnvelope): CatalogDefinitionDraft {
  return {
    name: metadata.name,
    kind: metadata.kind,
    isHidden: metadata.isHidden,
    quantityUnit: metadata.quantityUnit,
    allowNegative: metadata.allowNegative,
    description: content.data.description,
    attributes: content.data.attributes,
    skillActivation: content.data.skillActivation ?? { isSwitchable: false, modifiers: [] },
  };
}

export function catalogDefinitionDocument(input: CatalogDefinitionDocumentInput): DocumentModel {
  const { draft, definitions } = input;
  const editable = input.mode !== 'read' && !input.readOnly;
  const edit = input.mode === 'edit' || input.mode === 'create' ? input : undefined;
  const tools: CollectionCardTool[] = input.mode === 'read'
    ? input.canEdit && input.onEdit ? [EditTool(input.onEdit)] : []
    : input.mode === 'create'
      ? [
        ...((input.canCreate ?? input.canPublish) ? [{ id: 'create', icon: 'add' as const, label: input.createLabel ?? `Создать ${draft.kind === 'Item' ? 'предмет' : 'навык'}`, onClick: input.onCreate, variant: 'primary' as const, disabled: input.busy || input.recovering || input.blocked, busy: input.busy }] : []),
        CancelTool(input.onCancel, { label: 'Отмена', disabled: input.busy || input.recovering }),
      ]
      : [
        ...(input.extraWriteTools ?? []),
        ...(input.canEdit ? [SaveTool(input.onSave, { disabled: input.busy || input.recovering || !input.dirty || input.blocked, busy: input.busy })] : []),
        CancelTool(input.onCancel, { label: 'Отменить изменения', disabled: input.busy || input.recovering || input.blocked }),
      ];

  const title = editable
    ? { mode: 'edit' as const, label: 'Название', raw: draft.name, change: edit!.onChange.name, disabled: edit!.disabled, validation: edit!.nameValidation ?? (!draft.name.trim() ? 'Введите название.' : undefined) }
    : { mode: 'read' as const, value: draft.name };
  const description = editable
    ? { mode: 'edit' as const, label: 'Описание', raw: draft.description, change: edit!.onChange.description, disabled: edit!.disabled }
    : { mode: 'read' as const, value: draft.description.trim() ? draft.description : 'Описание отсутствует.' };
  const fields: DocumentServiceField[] = [];
  const serviceVisible = input.mode === 'read' ? input.showSettings : true;
  const visibilityVisible = input.mode === 'read' ? input.showVisibility : input.canPublish;
  if (serviceVisible && visibilityVisible) {
    fields.push({
      key: 'isHidden',
      kind: 'checked',
      label: 'Скрыт',
      value: editable
        ? { mode: 'edit', label: 'Скрыт', raw: draft.isHidden, disabled: edit!.disabled, change: edit!.onChange.isHidden }
        : { mode: 'read', value: draft.isHidden },
    });
  }
  if (serviceVisible && draft.kind === 'Item') {
    if (editable) {
      const quantityUnit = draft.quantityUnit ?? 'Whole';
      const quantityKey = String(quantityUnit);
      const validQuantityUnit = Object.prototype.hasOwnProperty.call(quantityLabels, quantityKey);
      fields.push({
        key: 'quantityUnit',
        kind: 'choice',
        label: 'Количество',
        value: { mode: 'edit', label: 'Количество', raw: quantityKey, disabled: edit!.disabled, validation: validQuantityUnit ? undefined : 'Выберите допустимую единицу количества.', change: value => {
          if (Object.prototype.hasOwnProperty.call(quantityLabels, value)) edit!.onChange.quantityUnit(value as QuantityUnit);
        } },
        options: (Object.keys(quantityLabels) as QuantityUnit[]).map(key => ({ key, label: quantityLabels[key] })),
      });
    } else {
      fields.push({ key: 'quantityUnit', kind: 'read', label: 'Количество', text: quantityLabels[draft.quantityUnit ?? 'Single'] });
    }
    fields.push({
      key: 'allowNegative',
      kind: 'checked',
      label: 'Отрицательное',
      value: editable
        ? { mode: 'edit', label: 'Отрицательное', raw: draft.allowNegative, disabled: edit!.disabled, change: edit!.onChange.allowNegative }
        : { mode: 'read', value: draft.allowNegative },
    });
  }

  return {
    summary: {
      title,
      description,
      tools,
    },
    parameterGroups: [
      ...(input.mode === 'read' && input.includeCharacteristics !== false
        ? [catalogAttributeNamedGroup(definitions, draft.attributes, input.showEditRules)]
        : []),
      ...(fields.length ? [{ key: 'settings', heading: 'Настройки каталога', kind: 'service' as const, fields }] : []),
    ],
    body: undefined,
    documents: [],
  };
}
