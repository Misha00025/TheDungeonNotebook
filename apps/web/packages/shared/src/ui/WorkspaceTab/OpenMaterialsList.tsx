import React from 'react';
import type { ReactNode } from 'react';
import Button from '../Buttons/Button';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import IconButton from '../Buttons/IconButton/IconButton';
import List from '../List/List';
import ListItem from '../List/ListItem';
import StatePanel from '../StatePanel/StatePanel';
import styles from './OpenMaterialsList.module.css';

export type OpenMaterialItem = {
  id: string;
  title: string;
  icon: ReactNode;
  context?: string;
  dirty?: boolean;
};

export type OpenMaterialsListProps = {
  items: readonly OpenMaterialItem[];
  activeId?: string;
  onActivate: (id: string) => void;
  onRequestClose: (id: string) => void;
  onAdd: () => void;
  className?: string;
};

export function OpenMaterialsList({
  items,
  activeId,
  onActivate,
  onRequestClose,
  onAdd,
  className,
}: OpenMaterialsListProps) {
  return (
    <div className={[styles.openMaterials, className].filter(Boolean).join(' ')}>
      <div className={styles.addAction}>
        <Button leadingIcon={<UiIcon icon="add" />} onClick={onAdd}>Открыть материал</Button>
      </div>
      {items.length === 0 ? (
        <StatePanel kind="empty" title="Нет открытых материалов">
          Добавьте материал, чтобы начать работу.
        </StatePanel>
      ) : (
        <List className={styles.list} gap="small" stretch>
          {items.map((item) => {
            const active = item.id === activeId;
            return (
              <ListItem
                key={item.id}
                className={[styles.item, item.context && styles.itemTwoLine].filter(Boolean).join(' ')}
                selected={active}
                leading={<span className={styles.typeIcon} aria-hidden="true">{item.icon}</span>}
                actions={
                  <IconButton
                    icon="close"
                    title={`Закрыть: ${item.title}`}
                    ariaLabel={`Закрыть: ${item.title}`}
                    size="medium"
                    className={styles.closeButton}
                    onClick={() => onRequestClose(item.id)}
                  />
                }
              >
                <Button
                  variant="ghost"
                  className={styles.activate}
                  onClick={() => onActivate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={`${item.title}${active ? ', текущий материал' : ''}${item.dirty ? ', есть несохранённые изменения' : ''}`}
                  title={item.title}
                >
                  <span className={styles.activateContent}>
                    <span className={styles.primaryLine}>
                      <span className={styles.title}>{item.title}</span>
                      {item.dirty && (
                        <span className={styles.dirty} aria-hidden="true" />
                      )}
                    </span>
                    {item.context && <span className={styles.context}>{item.context}</span>}
                  </span>
                </Button>
              </ListItem>
            );
          })}
        </List>
      )}
    </div>
  );
}
