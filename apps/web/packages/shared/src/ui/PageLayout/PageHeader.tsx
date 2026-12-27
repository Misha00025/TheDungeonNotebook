import React from 'react';
import styles from './PageLayout.module.css';

export interface PageHeaderProps {
  title: React.ReactNode;
  titleLeading?: React.ReactNode;
  titleAside?: React.ReactNode;
  subtitle?: React.ReactNode;
  imageUrl?: string;
  imageAlt?: string;
  actions?: React.ReactNode;
  actionsPlacement?: 'aside' | 'above';
  headingLevel?: 1 | 2 | 3 | 4;
  id?: string;
  inset?: 'default' | 'none';
}

const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  titleLeading,
  titleAside,
  subtitle,
  imageUrl,
  imageAlt,
  actions,
  actionsPlacement = 'aside',
  headingLevel = 1,
  id,
  inset = 'default',
}) => {
  const Heading = `h${headingLevel}` as const;
  const actionRegion = actions && <div
    key="header-actions"
    className={[styles.headerActions, actionsPlacement === 'above' ? styles.headerActionsAbove : ''].filter(Boolean).join(' ')}
  >{actions}</div>;
  return (
    <header className={[styles.pageHeader, inset === 'none' ? styles.pageHeaderInsetNone : ''].filter(Boolean).join(' ')}>
      {imageUrl && (
        <img
          src={imageUrl}
          alt={imageAlt ?? (typeof title === 'string' ? title : '')}
          className={styles.headerImage}
        />
      )}
      {actionsPlacement === 'above' && actionRegion}
      <div key="header-title" className={styles.headerText}>
        {titleLeading != null || titleAside != null ? (
          <div className={styles.headerTitleRow}>
            {titleLeading}
            <Heading id={id} className={styles.headerTitle}>{title}</Heading>
            {titleAside != null && <div className={styles.headerTitleAside}>{titleAside}</div>}
          </div>
        ) : (
          <Heading id={id} className={styles.headerTitle}>{title}</Heading>
        )}
        {subtitle && <div className={styles.headerSubtitle}>{subtitle}</div>}
      </div>
      {actionsPlacement === 'aside' && actionRegion}
    </header>
  );
};

export default PageHeader;
