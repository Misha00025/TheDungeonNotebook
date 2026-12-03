import React from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import Button from '../Buttons/Button';
import { Badge } from '../Panel/Panel';
import ListItem from './ListItem';
import styles from './EntityListItem.module.css';

type EntityListItemBaseProps = {
  title: string;
  leading?: ReactNode;
  category?: ReactNode;
  description?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  density?: 'compact' | 'normal';
  selected?: boolean;
  className?: string;
};

export type EntityListItemProps = EntityListItemBaseProps & (
  | { to: To; onOpen?: never }
  | { to?: never; onOpen: () => void }
  | { to?: never; onOpen?: never }
);

const EntityListItem: React.FC<EntityListItemProps> = ({
  title,
  leading,
  category,
  description,
  meta,
  actions,
  density = 'normal',
  selected = false,
  className,
  to,
  onOpen
}) => {
  const content = <>
    <span className={styles.heading}>
      <span className={styles.title}>{title}</span>
      {category != null && <Badge className={styles.category}>{category}</Badge>}
    </span>
    {description !== undefined && <span className={styles.description}>{description}</span>}
  </>;

  return (
    <ListItem
      className={`${styles.entityListItem} ${className ?? ''}`}
      leading={leading}
      meta={meta}
      actions={actions}
      density={density === 'compact' ? 'compact' : undefined}
      selected={selected}
    >
      {to !== undefined
        ? <Link className={styles.mainAction} to={to}>{content}</Link>
        : onOpen !== undefined
          ? <Button className={styles.mainAction} variant="ghost" onClick={onOpen}>{content}</Button>
          : <span className={styles.mainAction}>{content}</span>}
    </ListItem>
  );
};

export default EntityListItem;
