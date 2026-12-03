import React from 'react';
import { Link } from 'react-router-dom';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import styles from './PageLayout.module.css';

export interface BreadcrumbItem {
  label: string;
  path?: string;
}

interface BreadcrumbsProps {
  items: BreadcrumbItem[];
}

const Breadcrumbs: React.FC<BreadcrumbsProps> = ({ items }) => {
  return (
    <nav className={styles.breadcrumbs} aria-label="Хлебные крошки">
      <ol className={styles.breadcrumbList}>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;

          return (
            <li className={styles.breadcrumbItem} key={`${item.path ?? ''}-${index}`}>
              {index > 0 && (
                <span className={styles.separator} aria-hidden="true">
                  <UiIcon icon="arrow-left" />
                </span>
              )}
              {isLast || !item.path ? (
                <span className={styles.breadcrumbCurrent} title={item.label} aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              ) : (
                <Link to={item.path} className={styles.breadcrumbLink} title={item.label}>
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default Breadcrumbs;
