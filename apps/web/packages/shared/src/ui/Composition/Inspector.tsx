import React from 'react';
import type { ReactNode } from 'react';
import Panel from '../Panel/Panel';
import PanelHeader from '../Panel/PanelHeader';
import StatePanel from '../StatePanel/StatePanel';
import Accordion from './Accordion';
import { PropertyList } from './PropertyList';
import type { PropertyListItem } from './PropertyList';
import { Section } from './Section';
import styles from './Inspector.module.css';

export type InspectorGroup = {
  id: string;
  title: string;
  properties?: readonly PropertyListItem[];
  children?: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
};

export type InspectorProps = {
  title: string;
  selection?: { label: string; count?: number; readOnly?: boolean };
  groups?: readonly InspectorGroup[];
  actions?: ReactNode;
  error?: ReactNode;
  emptyMessage?: ReactNode;
  className?: string;
};

export function Inspector({
  title,
  selection,
  groups = [],
  actions,
  error,
  emptyMessage = 'Выберите объект для просмотра свойств.',
  className,
}: InspectorProps) {
  const context = selection == null
    ? undefined
    : (
      <>
        <span>{selection.label}{selection.count !== undefined ? ` (${selection.count})` : ''}</span>
        {selection.readOnly && <span>Только чтение</span>}
      </>
    );

  const content = error != null
    ? <StatePanel kind="error" title="Не удалось загрузить свойства">{error}</StatePanel>
    : selection == null
      ? <StatePanel kind="empty">{emptyMessage}</StatePanel>
      : (
        <div className={styles.groups}>
          {groups.map((group) => {
            const properties = group.properties?.length
              ? <PropertyList items={group.properties} variant={selection.readOnly ? 'horizontal' : 'editable'} />
              : null;
            const children = selection.readOnly ? null : group.children;
            const body = properties || children
              ? <div className={styles.groupContent}>{properties}{children}</div>
              : null;

            if (group.collapsible) {
              return (
                <div className={styles.group} key={group.id}>
                  <Accordion title={group.title} defaultOpen={group.defaultOpen}>
                    {body}
                  </Accordion>
                </div>
              );
            }

            return (
              <div className={styles.group} key={group.id}>
                <Section title={group.title}>{body}</Section>
              </div>
            );
          })}
        </div>
      );

  return (
    <Panel
      workspace
      className={[styles.inspector, className].filter(Boolean).join(' ')}
      header={<PanelHeader title={title} context={context} actions={actions} />}
    >
      <div className={styles.body}>{content}</div>
    </Panel>
  );
}
