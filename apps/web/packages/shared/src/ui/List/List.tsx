import React, { useId } from 'react';
import styles from './List.module.css';

export interface ListGroup {
  id: string;
  heading: React.ReactNode;
  children: React.ReactNode;
  tools?: React.ReactNode;
}

export interface ListProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  groups?: readonly ListGroup[];
  layout?: 'vertical' | 'horizontal' | 'grid' | 'start-grid';
  className?: string;
  gap?: 'small' | 'medium' | 'large';
  gridSize?: 'small' | 'medium' | 'large';
  stretch?: boolean;
  minItemWidth?: string;
  columns?: 2 | 3;
  variant?: 'plain' | 'divided' | 'selectable' | 'grouped';
}

const List: React.FC<ListProps> = ({
  children,
  groups,
  layout = 'vertical',
  className = '',
  gap = 'medium',
  gridSize = 'small',
  stretch = false,
  minItemWidth,
  columns,
  variant = 'plain',
  style,
  ...props
}) => {
  const instanceId = useId();
  const layoutClass = styles[`layout-${layout}`];
  const gapClass = styles[`gap-${gap}`];
  const gridClass = styles[`grid-${gridSize}`];
  const columnsClass = columns ? styles[`columns${columns}`] : '';
  const variantClass = styles[`variant-${variant}`] ?? '';
  const listStyle = {
    '--list-min-width': minItemWidth ?? { small: '250px', medium: '350px', large: '450px' }[gridSize],
    '--list-gap': { small: '0.5rem', medium: '1rem', large: '1.5rem' }[gap],
    ...style,
  } as React.CSSProperties;
  const isGrid = layout === 'grid' || layout === 'start-grid';
  const listClassName = `${styles.list} ${variantClass} ${layoutClass} ${gapClass} ${isGrid ? columnsClass || gridClass : ''} ${layout === 'vertical' && stretch ? styles.stretch : ''}`;
  const renderList = (content: React.ReactNode) => (
    <div style={listStyle} className={listClassName}>{content}</div>
  );
  const { id, ...containerProps } = props;

  if (groups) {
    return (
      <div {...containerProps} id={id} style={listStyle} className={`${styles.groups} ${className}`}>
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={`${instanceId}-${group.id}-heading`} className={styles.group}>
            <div className={styles.groupHeader}>
              <h3 id={`${instanceId}-${group.id}-heading`} className={styles.groupHeading}>{group.heading}</h3>
              {group.tools}
            </div>
            {renderList(group.children)}
          </section>
        ))}
      </div>
    );
  }

  return <div {...containerProps} id={id} style={listStyle} className={`${listClassName} ${className}`}>{children}</div>;
};

export default List;
