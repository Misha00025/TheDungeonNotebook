import React, { useMemo } from 'react';
import { NavigationTree } from '../NavigatorPanel/NavigationTree';
import type { NavigationTreeNode, NavigationTreeProps } from '../NavigatorPanel/NavigationTree';
import DropdownMenu from '../DropdownMenu/DropdownMenu';
import type { MenuItem } from '../DropdownMenu/DropdownMenu';

export type EditorHierarchyProps = Omit<NavigationTreeProps, 'onOpen'> & {
  actionsForNode?: (id: string) => readonly MenuItem[];
};

function withNodeActions(
  nodes: readonly NavigationTreeNode[],
  actionsForNode: (id: string) => readonly MenuItem[]
): NavigationTreeNode[] {
  return nodes.map(node => {
    const actions = actionsForNode(node.id);
    return {
      ...node,
      actions: actions.length > 0
        ? <DropdownMenu items={[...actions]} buttonTitle={`Действия: ${node.label}`} />
        : node.actions,
      children: node.children ? withNodeActions(node.children, actionsForNode) : undefined
    };
  });
}

export function EditorHierarchy({ nodes, actionsForNode, ...props }: EditorHierarchyProps) {
  const hierarchyNodes = useMemo(
    () => actionsForNode ? withNodeActions(nodes, actionsForNode) : nodes,
    [nodes, actionsForNode]
  );

  return <NavigationTree {...props} nodes={hierarchyNodes} />;
}

export default EditorHierarchy;
