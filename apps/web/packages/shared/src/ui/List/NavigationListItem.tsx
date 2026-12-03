import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../Panel/Panel';
import styles from './NavigationListItem.module.css';

export type NavigationListItemTag = {
  key: string;
  label: string;
};

export type NavigationListItemProps = Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
  title: string;
  titleAside?: ReactNode;
  description?: string;
  tags?: readonly NavigationListItemTag[];
  actions?: ReactNode;
  icon?: ReactNode;
  active?: boolean;
  compact?: boolean;
  accented?: boolean;
} & ({ to: string; href?: never } | { href: string; to?: never });

const NavigationListItem: React.FC<NavigationListItemProps> = ({
  title,
  titleAside,
  description,
  tags = [],
  actions,
  icon,
  active = false,
  compact = false,
  accented = false,
  to,
  href,
  className,
  ...props
}) => <article {...props} className={[styles.item, compact && styles.compact].filter(Boolean).join(' ')}>
  <Link
    className={[styles.link, actions != null && styles.hasActions, accented && styles.accented, compact && styles.compactLink, className].filter(Boolean).join(' ')}
    to={to ?? href!}
    aria-current={active ? 'page' : undefined}
    title={title}
  >
    {icon != null && <span className={styles.icon}>{icon}</span>}
    <span className={styles.header}>
      <span className={styles.titleGroup}>
        <span className={styles.title}>{title}</span>
        {titleAside != null && <span className={styles.titleAside}>{titleAside}</span>}
      </span>
      {tags.length > 0 && <span className={styles.tagArea}>
        {tags.map(tag => <Badge key={tag.key}>{tag.label}</Badge>)}
      </span>}
    </span>
    {!compact && description !== undefined && <span className={styles.description}>
      {description.length > 0 ? description : 'Описание отсутствует.'}
    </span>}
  </Link>
  {actions != null && <div className={styles.actions}>{actions}</div>}
</article>;

export default NavigationListItem;
