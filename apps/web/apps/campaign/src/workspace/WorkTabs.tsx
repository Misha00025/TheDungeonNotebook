import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  DockTarget,
  Panel,
  Splitter,
  TabBar,
  WorkspaceTab,
  Button,
  ActionRow,
  useDragDrop,
} from '@tdn/shared';
import type { DockPlacement, MenuItem } from '@tdn/shared';
import styles from './WorkTabs.module.css';

export type WorkTab<T> = {
  readonly key: string;
  readonly title: string;
  readonly payload: T;
  readonly icon?: ReactNode;
};

export type WorkGroupNode = {
  readonly type: 'group';
  readonly id: string;
  readonly keys: readonly string[];
  readonly selectedKey: string;
};

export type WorkSplitNode = {
  readonly type: 'split';
  readonly id: string;
  readonly axis: 'vertical' | 'horizontal';
  readonly ratio: number;
  readonly first: WorkTreeNode;
  readonly second: WorkTreeNode;
};

export type WorkTreeNode = WorkGroupNode | WorkSplitNode;

export type WorkTabsState<T> = {
  readonly tabs: readonly WorkTab<T>[];
  readonly tree: WorkTreeNode | null;
  readonly activeGroupId: string | null;
  readonly nextNodeId: number;
};

export type WorkTabsCommand<T> =
  | { readonly type: 'open'; readonly tab: WorkTab<T> }
  | { readonly type: 'activate'; readonly key: string }
  | { readonly type: 'activate-group'; readonly groupId: string }
  | { readonly type: 'close'; readonly key: string }
  | { readonly type: 'update'; readonly tab: WorkTab<T> }
  | { readonly type: 'reset-layout' }
  | {
    readonly type: 'place';
    readonly key: string;
    readonly targetGroupId: string;
    readonly placement: DockPlacement;
    readonly anchor?: { readonly key: string; readonly position: 'before' | 'after' };
  }
  | { readonly type: 'resize'; readonly splitId: string; readonly ratio: number };

const isGroup = (node: WorkTreeNode | null | undefined): node is WorkGroupNode => node?.type === 'group';

const findGroup = (node: WorkTreeNode | null, groupId: string): WorkGroupNode | undefined => {
  if (!node) return undefined;
  if (node.type === 'group') return node.id === groupId ? node : undefined;
  return findGroup(node.first, groupId) ?? findGroup(node.second, groupId);
};

const findGroupForKey = (node: WorkTreeNode | null, key: string): WorkGroupNode | undefined => {
  if (!node) return undefined;
  if (node.type === 'group') return node.keys.includes(key) ? node : undefined;
  return findGroupForKey(node.first, key) ?? findGroupForKey(node.second, key);
};

const firstGroup = (node: WorkTreeNode | null): WorkGroupNode | undefined => {
  if (!node) return undefined;
  return node.type === 'group' ? node : firstGroup(node.first) ?? firstGroup(node.second);
};

export const workTabsActiveKey = <T,>(state: WorkTabsState<T>): string | undefined =>
  findGroup(state.tree, state.activeGroupId ?? '')?.selectedKey;

const replaceNode = (
  node: WorkTreeNode,
  id: string,
  update: (node: WorkTreeNode) => WorkTreeNode,
): WorkTreeNode => {
  if (node.id === id) return update(node);
  if (node.type === 'group') return node;
  return {
    ...node,
    first: replaceNode(node.first, id, update),
    second: replaceNode(node.second, id, update),
  };
};

const removeEmptyGroups = (node: WorkTreeNode | null): WorkTreeNode | null => {
  if (!node) return null;
  if (node.type === 'group') return node.keys.length ? node : null;
  const first = removeEmptyGroups(node.first);
  const second = removeEmptyGroups(node.second);
  if (!first) return second;
  if (!second) return first;
  return { ...node, first, second };
};

const updateGroup = (
  tree: WorkTreeNode,
  groupId: string,
  update: (group: WorkGroupNode) => WorkGroupNode,
): WorkTreeNode => replaceNode(tree, groupId, node => isGroup(node) ? update(node) : node);

const removeKeyFromGroup = (group: WorkGroupNode, key: string): WorkGroupNode => {
  const index = group.keys.indexOf(key);
  if (index < 0) return group;
  const keys = group.keys.filter(candidate => candidate !== key);
  if (group.selectedKey !== key) return { ...group, keys };
  return { ...group, keys, selectedKey: keys[Math.min(index, keys.length - 1)] ?? '' };
};

const appendId = (nextNodeId: number, kind: 'group' | 'split') => ({
  id: `${kind}-${nextNodeId}`,
  nextNodeId: nextNodeId + 1,
});

const insertRelative = (
  keys: readonly string[],
  key: string,
  anchor?: { readonly key: string; readonly position: 'before' | 'after' },
) => {
  const result = [...keys];
  if (!anchor) {
    result.push(key);
    return result;
  }
  const index = result.indexOf(anchor.key);
  if (index < 0) return undefined;
  result.splice(index + (anchor.position === 'after' ? 1 : 0), 0, key);
  return result;
};

const placeTab = <T,>(
  state: WorkTabsState<T>,
  command: Extract<WorkTabsCommand<T>, { type: 'place' }>,
): WorkTabsState<T> => {
  const source = findGroupForKey(state.tree, command.key);
  const target = findGroup(state.tree, command.targetGroupId);
  if (!source || !target || !state.tabs.some(tab => tab.key === command.key)) return state;
  if (
    !['merge', 'left', 'right', 'top', 'bottom'].includes(command.placement)
    || command.anchor?.key === command.key
    || command.anchor && (command.placement !== 'merge' || !target.keys.includes(command.anchor.key))
  ) return state;

  if (command.placement === 'merge') {
    const targetKeys = source.id === target.id
      ? target.keys.filter(key => key !== command.key)
      : target.keys;
    const keys = insertRelative(targetKeys, command.key, command.anchor);
    if (!keys) return state;
    if (source.id === target.id && keys.length === source.keys.length && keys.every((key, index) => key === source.keys[index])) return state;
    let tree = state.tree!;
    if (source.id !== target.id) {
      tree = updateGroup(tree, source.id, group => removeKeyFromGroup(group, command.key));
    }
    tree = updateGroup(tree, target.id, group => ({ ...group, keys, selectedKey: command.key }));
    const nextTree = removeEmptyGroups(tree);
    return nextTree ? { ...state, tree: nextTree, activeGroupId: target.id } : state;
  }

  if (source.id === target.id && source.keys.length === 1) return state;
  let tree = state.tree!;
  if (source.id === target.id) {
    tree = updateGroup(tree, source.id, group => removeKeyFromGroup(group, command.key));
  } else {
    tree = updateGroup(tree, source.id, group => removeKeyFromGroup(group, command.key));
    tree = removeEmptyGroups(tree)!;
  }

  const groupId = appendId(state.nextNodeId, 'group');
  const splitId = appendId(groupId.nextNodeId, 'split');
  const movedGroup: WorkGroupNode = {
    type: 'group',
    id: groupId.id,
    keys: [command.key],
    selectedKey: command.key,
  };
  const axis = command.placement === 'left' || command.placement === 'right' ? 'vertical' : 'horizontal';
  const split: WorkSplitNode = {
    type: 'split',
    id: splitId.id,
    axis,
    ratio: 0.5,
    first: command.placement === 'left' || command.placement === 'top' ? movedGroup : findGroup(tree, target.id)!,
    second: command.placement === 'left' || command.placement === 'top' ? findGroup(tree, target.id)! : movedGroup,
  };
  tree = replaceNode(tree, target.id, () => split);
  return {
    ...state,
    tree,
    activeGroupId: movedGroup.id,
    nextNodeId: splitId.nextNodeId,
  };
};

export const reduceWorkTabs = <T,>(
  state: WorkTabsState<T>,
  command: WorkTabsCommand<T>,
): WorkTabsState<T> => {
  switch (command.type) {
    case 'open': {
      const existing = state.tabs.find(tab => tab.key === command.tab.key);
      if (existing) {
        const group = findGroupForKey(state.tree, existing.key);
        if (!group || state.activeGroupId === group.id && group.selectedKey === existing.key) return state;
        const tree = updateGroup(state.tree!, group.id, current => ({ ...current, selectedKey: existing.key }));
        return { ...state, tree, activeGroupId: group.id };
      }
      const tabs = [...state.tabs, command.tab];
      if (!state.tree) {
        const group = appendId(state.nextNodeId, 'group');
        return {
          tabs,
          tree: { type: 'group', id: group.id, keys: [command.tab.key], selectedKey: command.tab.key },
          activeGroupId: group.id,
          nextNodeId: group.nextNodeId,
        };
      }
      const active = findGroup(state.tree, state.activeGroupId ?? '') ?? firstGroup(state.tree)!;
      const tree = updateGroup(state.tree, active.id, group => ({
        ...group,
        keys: [...group.keys, command.tab.key],
        selectedKey: command.tab.key,
      }));
      return { ...state, tabs, tree, activeGroupId: active.id };
    }
    case 'activate': {
      const group = findGroupForKey(state.tree, command.key);
      if (!group || group.selectedKey === command.key && state.activeGroupId === group.id) return state;
      const tree = updateGroup(state.tree!, group.id, current => ({ ...current, selectedKey: command.key }));
      return { ...state, tree, activeGroupId: group.id };
    }
    case 'activate-group':
      return findGroup(state.tree, command.groupId) && state.activeGroupId !== command.groupId
        ? { ...state, activeGroupId: command.groupId }
        : state;
    case 'close': {
      const group = findGroupForKey(state.tree, command.key);
      if (!group) return state;
      const tabs = state.tabs.filter(tab => tab.key !== command.key);
      const tree = removeEmptyGroups(updateGroup(state.tree!, group.id, current => removeKeyFromGroup(current, command.key)));
      const activeGroupId = tree && findGroup(tree, state.activeGroupId ?? '')
        ? state.activeGroupId
        : firstGroup(tree)?.id ?? null;
      return { ...state, tabs, tree, activeGroupId };
    }
    case 'update': {
      const index = state.tabs.findIndex(tab => tab.key === command.tab.key);
      if (index < 0 || state.tabs[index] === command.tab) return state;
      const tabs = [...state.tabs];
      tabs[index] = command.tab;
      return { ...state, tabs };
    }
    case 'reset-layout': {
      if (!state.tabs.length || !state.tree) return state;
      const activeKey = workTabsActiveKey(state);
      const orderedKeys = groupsInTree(state.tree).flatMap(group => group.keys);
      const id = findGroup(state.tree, state.activeGroupId ?? '')?.id ?? appendId(state.nextNodeId, 'group').id;
      const nextNodeId = id === state.activeGroupId
        ? state.nextNodeId
        : appendId(state.nextNodeId, 'group').nextNodeId;
      return {
        ...state,
        tree: { type: 'group', id, keys: orderedKeys, selectedKey: activeKey && orderedKeys.includes(activeKey) ? activeKey : orderedKeys[0] },
        activeGroupId: id,
        nextNodeId,
      };
    }
    case 'place':
      return placeTab(state, command);
    case 'resize': {
      if (!Number.isFinite(command.ratio)) return state;
      let found = false;
      const tree = state.tree && replaceNode(state.tree, command.splitId, node => {
        if (node.type !== 'split') return node;
        found = true;
        return { ...node, ratio: Math.max(0.05, Math.min(0.95, command.ratio)) };
      });
      return found && tree ? { ...state, tree } : state;
    }
  }
};

export type WorkTabsProps<T> = {
  state: WorkTabsState<T>;
  onActivate: (key: string) => void;
  onActivateGroup: (groupId: string) => void;
  onRequestClose: (key: string) => void;
  onPlace: (key: string, targetGroupId: string, placement: DockPlacement, anchor?: { key: string; position: 'before' | 'after' }) => void;
  onResize: (splitId: string, ratio: number) => void;
  compact: boolean;
  workVisible: boolean;
  isDirty?: (key: string) => boolean;
  onResetLayout?: () => void;
  showResetLayout?: boolean;
  renderPage: (tab: WorkTab<T>) => ReactNode;
};

type PageRect = { left: number; top: number; width: number; height: number };
const placements: readonly DockPlacement[] = ['left', 'right', 'top', 'bottom'];
type WorkTabDropTarget = {
  groupId: string;
  placement: DockPlacement;
  anchor?: { key: string; position: 'before' | 'after' };
};

const groupsInTree = (node: WorkTreeNode | null): WorkGroupNode[] => {
  if (!node) return [];
  return node.type === 'group' ? [node] : [...groupsInTree(node.first), ...groupsInTree(node.second)];
};

const SplitBranch: React.FC<{
  node: WorkSplitNode;
  renderNode: (node: WorkTreeNode) => ReactNode;
  onResize: (splitId: string, ratio: number) => void;
}> = ({ node, renderNode, onResize }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [extent, setExtent] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const splitter = element.children[1]?.getBoundingClientRect();
      const splitterSize = node.axis === 'vertical' ? splitter?.width ?? 0 : splitter?.height ?? 0;
      const next = Math.max(0, (node.axis === 'vertical' ? element.clientWidth : element.clientHeight) - splitterSize);
      setExtent(current => current === next ? current : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [node.axis]);

  const minimum = Math.min(120, extent / 2);
  const firstValue = extent * node.ratio;
  return (
    <div ref={ref} className={[styles.split, node.axis === 'vertical' ? styles.splitVertical : styles.splitHorizontal].join(' ')}>
      <div className={styles.splitChild} style={{ flexGrow: node.ratio }}>{renderNode(node.first)}</div>
      <Splitter
        orientation={node.axis}
        value={firstValue}
        min={minimum}
        max={Math.max(minimum, extent - minimum)}
        onValueChange={value => { if (extent > 0) onResize(node.id, value / extent); }}
        label={node.axis === 'vertical' ? 'Изменить ширину групп' : 'Изменить высоту групп'}
        step={10}
      />
      <div className={styles.splitChild} style={{ flexGrow: 1 - node.ratio }}>{renderNode(node.second)}</div>
    </div>
  );
};

export function WorkTabs<T>({
  state,
  onActivate,
  onActivateGroup,
  onRequestClose,
  onPlace,
  onResize,
  compact,
  workVisible,
  isDirty,
  onResetLayout,
  showResetLayout,
  renderPage,
}: WorkTabsProps<T>) {
  const rootRef = useRef<HTMLDivElement>(null);
  const slotRefs = useRef(new Map<string, HTMLDivElement>());
  const [pageRects, setPageRects] = useState<Record<string, PageRect>>({});
  const tabsByKey = useMemo(() => new Map(state.tabs.map(tab => [tab.key, tab] as const)), [state.tabs]);
  const groups = useMemo(() => groupsInTree(state.tree), [state.tree]);
  const activeKey = workTabsActiveKey(state);
  const activeGroup = findGroup(state.tree, state.activeGroupId ?? '');
  const pageGroupByKey = new Map<string, string>();
  groups.forEach(group => group.keys.forEach(key => pageGroupByKey.set(key, group.id)));
  const measurementGroupByKey = new Map<string, string>();
  state.tabs.forEach(tab => measurementGroupByKey.set(tab.key, compact ? 'compact' : pageGroupByKey.get(tab.key) ?? ''));
  const refForSlot = useCallback((groupId: string) => (element: HTMLDivElement | null) => {
    if (element) slotRefs.current.set(groupId, element);
    else slotRefs.current.delete(groupId);
  }, []);

  const canDropTab = useCallback((key: string, target: WorkTabDropTarget) => {
    if (compact) return false;
    return reduceWorkTabs(state, {
      type: 'place',
      key,
      targetGroupId: target.groupId,
      placement: target.placement,
      anchor: target.anchor,
    }) !== state;
  }, [compact, state]);
  const dropTab = useCallback((key: string, target: WorkTabDropTarget) => {
    onPlace(key, target.groupId, target.placement, target.anchor);
  }, [onPlace]);
  const dragDrop = useDragDrop<string, WorkTabDropTarget>({
    enabled: !compact,
    canDrag: key => !compact && state.tabs.some(tab => tab.key === key),
    canDrop: canDropTab,
    onDrop: dropTab,
  });
  useEffect(() => {
    const source = dragDrop.activeSource;
    if (
      compact
      || source !== undefined && (
        !state.tabs.some(tab => tab.key === source)
        || dragDrop.preview !== undefined && !canDropTab(source, dragDrop.preview.target)
      )
    ) {
      dragDrop.cancel();
    }
  }, [canDropTab, compact, dragDrop.activeSource, dragDrop.cancel, dragDrop.preview, state.tabs]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const rootRect = root.getBoundingClientRect();
      const next: Record<string, PageRect> = {};
      slotRefs.current.forEach((element, id) => {
        const rect = element.getBoundingClientRect();
        next[id] = {
          left: rect.left - rootRect.left,
          top: rect.top - rootRect.top,
          width: rect.width,
          height: rect.height,
        };
      });
      setPageRects(current => {
        const keys = Object.keys(next);
        if (keys.length === Object.keys(current).length && keys.every(key => {
          const before = current[key];
          const after = next[key];
          const unchanged = (first: number, second: number) => Math.abs(first - second) < 0.25;
          return before && unchanged(before.left, after.left) && unchanged(before.top, after.top)
            && unchanged(before.width, after.width) && unchanged(before.height, after.height);
        })) return current;
        return next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    slotRefs.current.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [state.tree, state.tabs, compact, state.activeGroupId]);

  const groupsLabel = new Map(groups.map((group, index) => {
    const selected = tabsByKey.get(group.selectedKey);
    return [group.id, selected ? `Группа ${index + 1}: ${selected.title}` : `Группа ${index + 1}`] as const;
  }));
  const contextActions = (group: WorkGroupNode, key: string): MenuItem[] => {
    const items: MenuItem[] = placements.map(placement => ({
      label: `Разделить ${placement === 'left' ? 'слева' : placement === 'right' ? 'справа' : placement === 'top' ? 'сверху' : 'снизу'}`,
      onClick: () => onPlace(key, group.id, placement),
    }));
    groups.filter(candidate => candidate.id !== group.id).forEach(candidate => {
      items.push({
        label: `Переместить в ${groupsLabel.get(candidate.id)}`,
        onClick: () => onPlace(key, candidate.id, 'merge'),
      });
    });
    const index = group.keys.indexOf(key);
    if (index > 0) {
      items.push({
        label: 'Переместить выше',
        onClick: () => onPlace(key, group.id, 'merge', { key: group.keys[index - 1], position: 'before' }),
      });
    }
    if (index >= 0 && index < group.keys.length - 1) {
      items.push({
        label: 'Переместить ниже',
        onClick: () => onPlace(key, group.id, 'merge', { key: group.keys[index + 1], position: 'after' }),
      });
    }
    return items;
  };

  const renderGroupTabBar = (group: WorkGroupNode) => (
    <TabBar
      aria-label={groupsLabel.get(group.id) ?? 'Рабочая группа'}
      tabs={group.keys.flatMap(key => {
        const tab = tabsByKey.get(key);
        return tab ? [{ id: key, label: tab.title }] : [];
      })}
      activeTabId={group.selectedKey}
      onSelect={onActivate}
      renderItem={(item, selection) => {
        const tab = tabsByKey.get(item.id);
        if (!tab) return null;
        const targetProps = dragDrop.targetHandlers(
          (_event, target) => target
            ? JSON.stringify(['worktabs', group.id, 'merge', target.anchor?.key ?? tab.key, target.anchor?.position ?? 'append'])
            : JSON.stringify(['worktabs', group.id, 'merge', tab.key, 'unresolved']),
          event => {
            const rect = event.currentTarget.getBoundingClientRect();
            const horizontal = rect.width >= rect.height;
            const after = horizontal
              ? event.clientX >= rect.left + rect.width / 2
              : event.clientY >= rect.top + rect.height / 2;
            return {
              groupId: group.id,
              placement: 'merge',
              anchor: { key: tab.key, position: after ? 'after' : 'before' },
            };
          },
          JSON.stringify(['worktabs', group.id, 'tab', tab.key]),
        );
        const sourceProps = dragDrop.sourceHandlers(tab.key);
        return (
          <div
            className={styles.tabDropTarget}
            {...targetProps}
          >
            <WorkspaceTab
              title={tab.title}
              icon={tab.icon ?? <></>}
              active={selection.active}
              dirty={isDirty?.(tab.key)}
              onActivate={selection.onSelect}
              onRequestClose={() => onRequestClose(tab.key)}
              contextActions={contextActions(group, tab.key)}
              onDragStart={sourceProps.onDragStart}
              onDragEnd={sourceProps.onDragEnd}
            />
          </div>
        );
      }}
    />
  );

  const renderNode = (node: WorkTreeNode): ReactNode => node.type === 'split'
    ? <SplitBranch node={node} renderNode={renderNode} onResize={onResize} />
    : (
      <Panel
        workspace
        toolbar={renderGroupTabBar(node)}
        className={styles.groupPanel}
      >
        <div ref={refForSlot(node.id)} className={styles.groupSlot}>
          <DockTarget
            dragging={dragDrop.activeSource !== undefined}
            activePlacement={dragDrop.preview?.target.groupId === node.id ? dragDrop.preview.target.placement : undefined}
            getTargetProps={placement => dragDrop.targetHandlers(
              JSON.stringify(['worktabs', node.id, placement]),
              () => ({ groupId: node.id, placement }),
            )}
          />
        </div>
      </Panel>
    );

  const selectedKeys = compact
    ? activeKey ? new Set([activeKey]) : new Set<string>()
    : new Set(groups.map(group => group.selectedKey));
  const renderedTree = compact
    ? activeGroup
      ? <Panel workspace className={styles.groupPanel}>
        <div ref={refForSlot('compact')} className={styles.groupSlot} />
      </Panel>
      : null
    : state.tree ? renderNode(state.tree) : null;

  return (
    <Panel
      workspace
      title="Рабочая область"
      actions={showResetLayout ? <ActionRow><Button type="button" size="small" variant="secondary" onClick={onResetLayout}>Сбросить раскладку</Button></ActionRow> : undefined}
      className={[styles.workspace, !workVisible && styles.hidden].filter(Boolean).join(' ')}
    >
      <div ref={rootRef} className={styles.canvas}>
        <div className={styles.treeLayer}>{renderedTree}</div>
        <div className={styles.pageLayer}>
          {state.tabs.map(tab => {
            const groupId = measurementGroupByKey.get(tab.key) ?? '';
            const rect = pageRects[groupId];
            const visible = selectedKeys.has(tab.key);
            return (
              <div
                key={tab.key}
                hidden={!visible || !rect}
                className={styles.pageHost}
                style={rect ? {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                } : undefined}
                onPointerDownCapture={() => {
                  const group = pageGroupByKey.get(tab.key);
                  if (group) onActivateGroup(group);
                }}
                onFocusCapture={() => {
                  const group = pageGroupByKey.get(tab.key);
                  if (group) onActivateGroup(group);
                }}
              >
                {renderPage(tab)}
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}
