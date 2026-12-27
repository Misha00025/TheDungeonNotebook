import React, { useId, useMemo, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import Button from '../Buttons/Button';
import LinkButton from '../Buttons/LinkButton';
import IconButton from '../Buttons/IconButton/IconButton';
import SummaryField from '../List/SummaryField';
import buttonStyles from '../../styles/components/Button.module.css';
import styles from './NavigationTree.module.css';

export type NavigationTreeNode = {
  id: string;
  label: string;
  labelFormat?: 'plain' | 'markdown';
  labelId?: string;
  state?: 'loading' | 'empty' | 'info';
  icon?: ReactNode;
  indicator?: ReactNode;
  actions?: ReactNode;
  disabled?: boolean;
  to?: string;
  href?: string;
  children?: readonly NavigationTreeNode[];
};

export type NavigationTreeProps = {
  label: string;
  nodes: readonly NavigationTreeNode[];
  expandedIds: readonly string[];
  selectedId?: string;
  onExpandedChange: (ids: string[]) => void;
  onSelect: (id: string) => void;
  onOpen?: (id: string) => void;
  toggleBranchesOnLabel?: boolean;
  hideTooltips?: boolean;
  className?: string;
};

type VisibleNode = { node: NavigationTreeNode; parentId?: string };

export function NavigationTree({
  label,
  nodes,
  expandedIds,
  selectedId,
  onExpandedChange,
  onSelect,
  onOpen,
  toggleBranchesOnLabel = false,
  hideTooltips = false,
  className,
}: NavigationTreeProps) {
  const instanceId = useId();
  const buttonRefs = useRef(new Map<string, HTMLElement>());
  const expanded = useMemo(() => new Set(expandedIds), [expandedIds]);
  const visibleNodes = useMemo(() => {
    const result: VisibleNode[] = [];
    const visit = (items: readonly NavigationTreeNode[], parentId?: string) => {
      items.forEach(node => {
        result.push({ node, parentId });
        if (node.children?.length && expanded.has(node.id)) visit(node.children, node.id);
      });
    };
    visit(nodes);
    return result;
  }, [nodes, expanded]);

  const toggleExpanded = (id: string) => {
    const next = new Set(expandedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onExpandedChange([...next]);
  };

  const isBranch = (node: NavigationTreeNode) => toggleBranchesOnLabel
    ? node.children !== undefined
    : Boolean(node.children?.length);

  const openNode = (node: NavigationTreeNode) => {
    if (node.disabled) return;
    if (toggleBranchesOnLabel && isBranch(node)) {
      toggleExpanded(node.id);
      return;
    }
    onSelect(node.id);
    onOpen?.(node.id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>, node: NavigationTreeNode, parentId?: string) => {
    const navigable = visibleNodes.filter(item => !item.node.disabled && !item.node.state);
    const index = navigable.findIndex(item => item.node.id === node.id);
    let targetId: string | undefined;

    switch (event.key) {
      case 'ArrowDown':
        targetId = navigable[Math.min(index + 1, navigable.length - 1)]?.node.id;
        break;
      case 'ArrowUp':
        targetId = navigable[Math.max(index - 1, 0)]?.node.id;
        break;
      case 'Home':
        targetId = navigable[0]?.node.id;
        break;
      case 'End':
        targetId = navigable[navigable.length - 1]?.node.id;
        break;
      case 'ArrowRight':
        if (isBranch(node)) {
          if (!expanded.has(node.id)) toggleExpanded(node.id);
          else targetId = node.children?.find(child => !child.disabled)?.id;
        }
        break;
      case 'ArrowLeft':
        if (isBranch(node) && expanded.has(node.id)) toggleExpanded(node.id);
        else targetId = parentId;
        break;
      default:
        return;
    }

    event.preventDefault();
    if (targetId) buttonRefs.current.get(targetId)?.focus();
  };

  const renderNodes = (items: readonly NavigationTreeNode[], depth: number, parentId?: string): ReactNode => (
    <ul className={styles.list}>
      {items.map(node => {
        const hasChildren = isBranch(node);
        const isExpanded = expanded.has(node.id);
        const contentId = `${instanceId}-${encodeURIComponent(node.id)}-children`;
        return (
          <li key={node.id} className={styles.item}>
            {node.state ? (
              <div
                className={styles.status}
                style={{ '--tree-depth': depth } as React.CSSProperties}
                role="status"
                aria-live={node.state === 'loading' ? 'polite' : undefined}
                aria-atomic={node.state === 'loading' ? true : undefined}
              >
                {node.label}
              </div>
            ) : <div className={styles.row} style={{ '--tree-depth': depth } as React.CSSProperties}>
              {node.labelFormat === 'markdown' && node.labelId && node.actions != null && (
                <span className={styles.visuallyHidden} id={`${node.labelId}-actions-prefix`}>Действия:</span>
              )}
              {hasChildren ? (
                <IconButton
                  icon={isExpanded ? 'chevron-down' : 'chevron-right'}
                  title={isExpanded ? `Свернуть: ${node.label}` : `Раскрыть: ${node.label}`}
                  ariaLabel={isExpanded ? `Свернуть: ${node.label}` : `Раскрыть: ${node.label}`}
                  aria-expanded={isExpanded}
                  aria-controls={contentId}
                  size="small"
                  hideTooltip={hideTooltips}
                  className={styles.expand}
                  onClick={() => toggleExpanded(node.id)}
                  disabled={node.disabled}
                />
              ) : <span className={styles.expandPlaceholder} aria-hidden="true" />}
              {node.to !== undefined && !node.disabled
                ? <LinkButton
                  ref={element => {
                    if (element) buttonRefs.current.set(node.id, element);
                    else buttonRefs.current.delete(node.id);
                  }}
                  to={node.to}
                  variant="ghost"
                  size="small"
                  className={[styles.mainAction, selectedId === node.id && styles.selected].filter(Boolean).join(' ')}
                  aria-current={selectedId === node.id ? 'page' : undefined}
                  aria-expanded={toggleBranchesOnLabel && hasChildren ? isExpanded : undefined}
                  aria-controls={hasChildren ? contentId : undefined}
                  onClick={() => onSelect(node.id)}
                  onKeyDown={event => handleKeyDown(event, node, parentId)}
                >
                  {node.icon != null && <span className={styles.icon} aria-hidden="true">{node.icon}</span>}
                  {node.labelFormat === 'markdown'
                    ? <SummaryField as="span" mode="compact" state={{ mode: 'read', value: node.label, format: 'markdown' }} id={node.labelId} className={styles.label} />
                    : <span className={styles.label} title={hideTooltips ? undefined : node.label}>{node.label}</span>}
                  {node.indicator != null && <span className={styles.indicator}>{node.indicator}</span>}
                </LinkButton>
                : node.href !== undefined && !node.disabled
                  ? <a
                    ref={element => {
                      if (element) buttonRefs.current.set(node.id, element);
                      else buttonRefs.current.delete(node.id);
                    }}
                    href={node.href}
                    className={[buttonStyles.control, buttonStyles.compact, buttonStyles.ghost, styles.link, styles.mainAction, selectedId === node.id && styles.selected].filter(Boolean).join(' ')}
                    aria-current={selectedId === node.id ? 'page' : undefined}
                    aria-expanded={toggleBranchesOnLabel && hasChildren ? isExpanded : undefined}
                    aria-controls={hasChildren ? contentId : undefined}
                    onClick={() => onSelect(node.id)}
                    onKeyDown={event => handleKeyDown(event, node, parentId)}
                  >
                    {node.icon != null && <span className={styles.icon} aria-hidden="true">{node.icon}</span>}
                    {node.labelFormat === 'markdown'
                      ? <SummaryField as="span" mode="compact" state={{ mode: 'read', value: node.label, format: 'markdown' }} id={node.labelId} className={styles.label} />
                      : <span className={styles.label} title={hideTooltips ? undefined : node.label}>{node.label}</span>}
                    {node.indicator != null && <span className={styles.indicator}>{node.indicator}</span>}
                  </a>
                  : <Button
                    ref={element => {
                      if (element) buttonRefs.current.set(node.id, element);
                      else buttonRefs.current.delete(node.id);
                    }}
                    variant="ghost"
                    size="small"
                    className={[styles.mainAction, selectedId === node.id && styles.selected].filter(Boolean).join(' ')}
                    aria-current={selectedId === node.id ? 'page' : undefined}
                    aria-expanded={toggleBranchesOnLabel && hasChildren ? isExpanded : undefined}
                    aria-controls={hasChildren ? contentId : undefined}
                    disabled={node.disabled}
                    onClick={() => openNode(node)}
                    onKeyDown={event => handleKeyDown(event, node, parentId)}
                  >
                    {node.icon != null && <span className={styles.icon} aria-hidden="true">{node.icon}</span>}
                    {node.labelFormat === 'markdown'
                      ? <SummaryField as="span" mode="compact" state={{ mode: 'read', value: node.label, format: 'markdown' }} id={node.labelId} className={styles.label} />
                      : <span className={styles.label} title={hideTooltips ? undefined : node.label}>{node.label}</span>}
                    {node.indicator != null && <span className={styles.indicator}>{node.indicator}</span>}
                  </Button>}
              {node.actions != null && <div className={styles.actions}>{node.actions}</div>}
            </div>}
            {hasChildren && (
              <div id={contentId} hidden={!isExpanded}>
                {isExpanded && renderNodes(node.children!, depth + 1, node.id)}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav aria-label={label} className={[styles.tree, className].filter(Boolean).join(' ')}>
      {renderNodes(nodes, 0)}
    </nav>
  );
}
