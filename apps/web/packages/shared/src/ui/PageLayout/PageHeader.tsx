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
  headingLevel = 1,
  id,
  inset = 'default',
}) => {
  const Heading = `h${headingLevel}` as const;
  return (
    <header className={[styles.pageHeader, inset === 'none' ? styles.pageHeaderInsetNone : ''].filter(Boolean).join(' ')}>
      {imageUrl && (
        <img
          src={imageUrl}
          alt={imageAlt ?? (typeof title === 'string' ? title : '')}
          className={styles.headerImage}
        />
      )}
      <div className={styles.headerText}>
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
      {actions && <div className={styles.headerActions}>{actions}</div>}
    </header>
  );
};

export default PageHeader;
