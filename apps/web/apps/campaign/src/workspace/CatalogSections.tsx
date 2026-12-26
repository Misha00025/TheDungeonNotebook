import React, { useState } from 'react';
import { CollectionCardTools, DisclosureListItem, List, Notification, StatePanel } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { useResource } from './hooks';
import type { CatalogBrowseSection } from './catalogBrowseModel';
import type { CatalogAttributeDefinition, CatalogContentEnvelope, CatalogMetadata } from './catalogTypes';
import {
  catalogEntryProjection,
  catalogGroupFeedback,
  catalogGroupState,
} from './catalogBrowsePresentation';

export type CatalogSectionsProps = {
  sections: CatalogBrowseSection[];
  onEditEntry?: (metadata: CatalogMetadata) => void;
  canEditEntry?: (metadata: CatalogMetadata) => boolean;
  onDeleteEntry?: (metadata: CatalogMetadata) => void;
  canDeleteEntry?: (metadata: CatalogMetadata) => boolean;
  deletingEntryId?: string;
  onSelectEntry?: (metadata: CatalogMetadata) => void;
  selectionDisabled?: boolean;
  onRetryMembership: (groupId: string) => void;
  definitions?: CatalogAttributeDefinition[];
  loadContent: (id: string) => Promise<CatalogContentEnvelope>;
  previewScope: string;
  previewVersions: Record<string, number>;
  attributeSchemaLoading: boolean;
  showVisibility?: boolean;
};

type EntryRowProps = {
  entry: CatalogMetadata;
  sectionKey: string;
  props: CatalogSectionsProps;
  expanded: boolean;
  onExpandedChange: (key: string, expanded: boolean) => void;
};

const EntryRow: React.FC<EntryRowProps> = ({ entry, sectionKey, props, expanded, onExpandedChange }) => {
  const resourceKey = `${props.previewScope}:${entry.id}:${props.previewVersions[entry.id] ?? 0}`;
  const content = useResource(resourceKey, () => props.loadContent(entry.id), expanded);
  const projection = catalogEntryProjection({
    entry,
    content: content.data,
    contentLoading: expanded && content.loading,
    contentError: content.error,
    definitions: props.definitions,
    showVisibility: props.showVisibility,
  });
  const itemKey = `${sectionKey}:${entry.id}`;
  const tools = [
    ...(content.error ? [{
      id: 'retry-content', icon: 'undo' as const, label: `Повторить загрузку описания ${entry.name}`,
      onClick: content.reload,
    }] : []),
    ...(props.onEditEntry && props.canEditEntry?.(entry) ? [{
      id: 'edit', icon: 'edit' as const, label: `Редактировать ${entry.name}`,
      onClick: () => props.onEditEntry?.(entry),
    }] : []),
    ...(props.onDeleteEntry && props.canDeleteEntry?.(entry) ? [{
      id: 'delete', icon: 'delete' as const, label: `Удалить определение ${entry.name}`,
      variant: 'danger' as const, disabled: Boolean(props.deletingEntryId),
      busy: props.deletingEntryId === entry.id, onClick: () => props.onDeleteEntry?.(entry),
    }] : []),
    ...(props.onSelectEntry ? [{
      id: 'select', icon: 'check' as const, label: `Выбрать ${entry.name}`,
      disabled: props.selectionDisabled, onClick: () => props.onSelectEntry?.(entry),
    }] : []),
  ];

  return <DisclosureListItem
    role="listitem"
    title={entry.name}
    description={projection.description}
    tags={projection.tags}
    expanded={expanded}
    onExpandedChange={value => onExpandedChange(itemKey, value)}
    actions={tools.length > 0 ? <CollectionCardTools tools={tools} /> : undefined}
    summaryStatus={projection.summaryStatus}
    aria-busy={content.loading || props.attributeSchemaLoading || undefined}
  >
    {content.loading && !content.data && <StatePanel kind="loading">Загрузка описания и характеристик…</StatePanel>}
    {Boolean(content.error) && <ApiError error={content.error} onRetry={content.reload} />}
    {projection.warnings.map(message => <p role="status" key={message}>{message}</p>)}
  </DisclosureListItem>;
};

const CatalogSections: React.FC<CatalogSectionsProps> = props => {
  const [openEntryKeys, setOpenEntryKeys] = useState<Set<string>>(() => new Set());
  const onEntryExpandedChange = (key: string, expanded: boolean) => {
    setOpenEntryKeys(current => {
      const next = new Set(current);
      if (expanded) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const renderSections = (sections: CatalogBrowseSection[]) => <List
    variant="grouped"
    groups={sections.map(section => {
      const state = catalogGroupState(section, () => props.onRetryMembership(section.key.slice('group:'.length)));
      const feedback = catalogGroupFeedback(section);
      return {
        id: section.key,
        heading: section.title,
        children: <>
          {state.kind === 'loading' && <StatePanel kind="loading">{state.message}</StatePanel>}
          {state.kind === 'failed' && <StatePanel kind="error" actions={state.failure.retry && <CollectionCardTools tools={[state.failure.retry]} />}>{state.failure.message}</StatePanel>}
          {feedback.map(item => <Notification key={item.id} kind={item.tone} eventKey={item.id}>{item.message}</Notification>)}
          {section.state === 'ready' && section.ownEntries.length > 0 && <List layout="vertical" gap="small" stretch role="list" aria-label={`Записи: ${section.title}`}>
            {section.ownEntries.map(entry => {
              const itemKey = `${section.key}:${entry.id}`;
              return <EntryRow
                key={itemKey}
                entry={entry}
                sectionKey={section.key}
                props={props}
                expanded={openEntryKeys.has(itemKey)}
                onExpandedChange={onEntryExpandedChange}
              />;
            })}
          </List>}
          {section.children.length > 0 && renderSections(section.children)}
        </>,
      };
    })}
  />;

  return renderSections(props.sections);
};

export default CatalogSections;
