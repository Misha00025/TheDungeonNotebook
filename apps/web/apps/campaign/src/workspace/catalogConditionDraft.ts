import type { CatalogGroupCondition } from './catalogTypes';

export type ConditionDraftNode = {
  key: string;
  original: CatalogGroupCondition;
  condition: CatalogGroupCondition;
  children?: ConditionDraftNode[];
  baseline?: CatalogGroupCondition;
};

type MakeConditionKey = () => string;

const isCompound = (condition: CatalogGroupCondition) =>
  condition.operator === 'all' || condition.operator === 'any' || condition.operator === 'not';

function project(condition: CatalogGroupCondition, makeKey: MakeConditionKey, hasBaseline = true): ConditionDraftNode {
  return {
    key: makeKey(),
    original: condition,
    condition,
    ...(isCompound(condition) && Array.isArray(condition.children)
      ? { children: condition.children.map(child => project(child, makeKey, hasBaseline)) }
      : {}),
    ...(hasBaseline ? { baseline: condition } : {}),
  };
}

export function fromCondition(condition: CatalogGroupCondition, makeKey: MakeConditionKey, hasBaseline = true): ConditionDraftNode {
  return project(condition, makeKey, hasBaseline);
}

export function toCondition(node: ConditionDraftNode): CatalogGroupCondition {
  if (!node.children) return node.condition;
  return {
    ...node.condition,
    children: node.children.map(toCondition),
  };
}

export function findConditionDraftNode(root: ConditionDraftNode, key: string): ConditionDraftNode | undefined {
  if (root.key === key) return root;
  for (const child of root.children ?? []) {
    const found = findConditionDraftNode(child, key);
    if (found) return found;
  }
  return undefined;
}

export function findConditionDraftParent(root: ConditionDraftNode, key: string): ConditionDraftNode | undefined {
  if ((root.children ?? []).some(child => child.key === key)) return root;
  for (const child of root.children ?? []) {
    const found = findConditionDraftParent(child, key);
    if (found) return found;
  }
  return undefined;
}

function updateNode(
  root: ConditionDraftNode,
  key: string,
  update: (node: ConditionDraftNode) => ConditionDraftNode,
): ConditionDraftNode {
  if (root.key === key) return update(root);
  if (!root.children) return root;
  let changed = false;
  const children = root.children.map(child => {
    const next = updateNode(child, key, update);
    changed ||= next !== child;
    return next;
  });
  return changed ? { ...root, children } : root;
}

export function replaceConditionDraftNode(
  root: ConditionDraftNode,
  key: string,
  condition: CatalogGroupCondition,
  makeKey: MakeConditionKey,
): ConditionDraftNode {
  return updateNode(root, key, node => ({
    ...project(condition, makeKey, false),
    key: node.key,
    baseline: node.baseline,
  }));
}

export function appendConditionDraftChild(
  root: ConditionDraftNode,
  parentKey: string,
  condition: CatalogGroupCondition,
  makeKey: MakeConditionKey,
): ConditionDraftNode {
  const parent = findConditionDraftNode(root, parentKey);
  if (!parent || !isCompound(parent.condition)) return root;
  return updateNode(root, parentKey, node => ({
    ...node,
    children: [...(node.children ?? []), project(condition, makeKey, false)],
  }));
}

export function canMoveConditionBranch(root: ConditionDraftNode, sourceKey: string, targetKey: string): boolean {
  const sourceParent = findConditionDraftParent(root, sourceKey);
  const target = findConditionDraftNode(root, targetKey);
  const source = findConditionDraftNode(root, sourceKey);
  if (!source || !sourceParent || !target || sourceKey === targetKey || sourceParent.key === target.key) return false;
  if (!isCompound(sourceParent.condition) || !isCompound(target.condition)) return false;
  const sourceCount = sourceParent.children?.length ?? 0;
  if (sourceParent.condition.operator === 'not' || sourceCount < 2) return false;
  const targetCount = target.children?.length ?? 0;
  if (target.condition.operator === 'not' && targetCount !== 0) return false;
  if (findConditionDraftNode(source, targetKey)) return false;
  return true;
}

export function removeConditionDraftChild(root: ConditionDraftNode, key: string): ConditionDraftNode {
  const parent = findConditionDraftParent(root, key);
  if (!parent?.children) return root;
  if (parent.condition.operator === 'not' && parent.children.length <= 1) return root;
  return updateNode(root, parent.key, node => ({
    ...node,
    children: node.children!.filter(child => child.key !== key),
  }));
}

export function moveConditionBranch(
  root: ConditionDraftNode,
  sourceKey: string,
  targetKey: string,
): ConditionDraftNode {
  if (!canMoveConditionBranch(root, sourceKey, targetKey)) return root;
  const target = findConditionDraftNode(root, targetKey)!;
  const source = findConditionDraftNode(root, sourceKey);
  if (!source) return root;

  const detached = removeConditionDraftChild(root, sourceKey);
  return updateNode(detached, targetKey, node => ({
    ...node,
    children: [...(node.children ?? []), source],
  }));
}
