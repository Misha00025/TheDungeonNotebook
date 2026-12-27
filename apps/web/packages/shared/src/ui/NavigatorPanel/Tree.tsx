import React, { useCallback, useEffect, useId, useMemo } from 'react';
import ToolMenu from '../List/Tools/ToolMenu';
import ParameterValue from '../List/ParameterValue';
import type { CollectionViewModel } from '../List/CollectionViewModel';
import { NavigationTree } from './NavigationTree';
import type { NavigationTreeNode } from './NavigationTree';
import { useLoadUnloadedCollection } from '../List/useLoadUnloadedCollection';

const noTrailingNavigationNodes: readonly NavigationTreeNode[] = [];

export type TreeProps = {
  collection: CollectionViewModel;
  trailingNavigationNodes?: readonly NavigationTreeNode[];
  expandedIds: readonly string[];
  selectedId?: string;
  onExpandedChange: (ids: string[]) => void;
  onSelect: (id: string) => void;
  onOpen?: (id: string) => void;
  className?: string;
  hideTooltips?: boolean;
};

const stateNode = (collection: CollectionViewModel, root: boolean): NavigationTreeNode[] => {
  const { state } = collection;
  if (state.kind === 'unloaded') {
    return [{ id: `${collection.id}:state`, label: root ? 'Загрузка…' : 'Раскройте группу для загрузки', state: root ? 'loading' : 'info', disabled: true }];
  }
  if (state.kind === 'loading') {
    return [{ id: `${collection.id}:state`, label: state.message, state: 'loading', disabled: true }];
  }
  if (state.kind === 'empty' || state.kind === 'noMatches') {
    return [{ id: `${collection.id}:state`, label: state.message, state: 'empty', disabled: true }];
  }
  if (state.kind === 'failed') {
    return [{ id: `${collection.id}:state`, label: state.failure.message, disabled: true }];
  }
  return [];
};

function collectionNodes(collection: CollectionViewModel, path: string, root = false): NavigationTreeNode[] {
  const entries = collection.entries.map((entry, index) => {
    const labelId = `${path}-entry-${index}-title`;
    return {
      id: entry.id,
      label: entry.summary.title.value,
      ...(entry.summary.title.format === 'markdown' ? {
        labelFormat: entry.summary.title.format,
        labelId,
      } : {}),
      ...(entry.open.kind === 'link' && entry.open.to !== undefined ? { to: entry.open.to } : {}),
      ...(entry.open.kind === 'link' && entry.open.href !== undefined ? { href: entry.open.href } : {}),
      disabled: entry.open.kind === 'command' && entry.open.disabled,
      actions: entry.value || entry.feedback || entry.summary.tools.length
        ? <>
          {entry.value && <ParameterValue value={entry.value} />}
          {entry.feedback && (
            <span role={entry.feedback.tone === 'error' ? 'alert' : 'status'}>
              {entry.feedback.message}
            </span>
          )}
          <ToolMenu
            label={entry.summary.title.format === 'markdown' ? 'элемента' : entry.summary.title.value}
            ariaLabelledBy={entry.summary.title.format === 'markdown' ? `${labelId}-actions-prefix ${labelId}` : undefined}
            tools={[
              ...entry.summary.tools,
              ...(entry.feedback?.retry ? [entry.feedback.retry] : []),
            ]}
          />
        </>
        : undefined,
    };
  });
  const groups = collection.groups.map((group, index) => {
    const tools = [
      ...group.tools,
      ...group.feedback.flatMap(feedback => feedback.retry ? [feedback.retry] : []),
    ];
    const retry = group.state.kind === 'failed' ? group.state.failure.retry : undefined;
    if (retry && !tools.some(tool => tool.id === retry.id)) tools.push(retry);
    return {
      id: group.id,
      label: group.title,
      actions: tools.length ? <ToolMenu label={group.title} tools={tools} /> : undefined,
      children: collectionNodes(group, `${path}-group-${index}`),
    };
  });
  return [...stateNode(collection, root), ...entries, ...groups];
}

export default function Tree({
  collection,
  trailingNavigationNodes = noTrailingNavigationNodes,
  expandedIds,
  selectedId,
  onExpandedChange,
  onSelect,
  onOpen,
  className,
  hideTooltips,
}: TreeProps) {
  const idPrefix = useId();
  useLoadUnloadedCollection(collection);
  const nodes = useMemo(
    () => [...collectionNodes(collection, idPrefix, true), ...trailingNavigationNodes],
    [collection, idPrefix, trailingNavigationNodes],
  );
  const groups = useMemo(() => {
    const result = new Map<string, CollectionViewModel>();
    const visit = (item: CollectionViewModel) => {
      result.set(item.id, item);
      item.groups.forEach(visit);
    };
    collection.groups.forEach(visit);
    return result;
  }, [collection]);
  const entries = useMemo(() => {
    const result = new Map<string, CollectionViewModel['entries'][number]>();
    const visit = (item: CollectionViewModel) => {
      item.entries.forEach(entry => result.set(entry.id, entry));
      item.groups.forEach(visit);
    };
    visit(collection);
    return result;
  }, [collection]);
  const trailingIds = useMemo(() => {
    const result = new Set<string>();
    const visit = (items: readonly NavigationTreeNode[]) => items.forEach(item => {
      result.add(item.id);
      if (item.children) visit(item.children);
    });
    visit(trailingNavigationNodes);
    return result;
  }, [trailingNavigationNodes]);
  useEffect(() => {
    expandedIds.forEach(id => {
      const group = groups.get(id);
      if (group?.state.kind === 'unloaded') group.state.load();
    });
  }, [expandedIds, groups]);
  const handleExpandedChange = useCallback((ids: string[]) => {
    onExpandedChange(ids);
  }, [onExpandedChange]);
  const handleOpen = useCallback((id: string) => {
    const entry = entries.get(id);
    if (entry) {
      if (entry.open.kind === 'command') entry.open.run();
      return;
    }
    if (trailingIds.has(id)) onOpen?.(id);
  }, [entries, onOpen, trailingIds]);

  return <NavigationTree
    label={collection.title}
    nodes={nodes}
    expandedIds={expandedIds}
    selectedId={selectedId}
    onExpandedChange={handleExpandedChange}
    onSelect={onSelect}
    onOpen={handleOpen}
    toggleBranchesOnLabel
    hideTooltips={hideTooltips}
    className={className}
  />;
}
