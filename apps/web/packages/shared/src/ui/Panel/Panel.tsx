import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import PanelHeader from './PanelHeader';
import styles from './Panel.module.css';

export type PanelProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  as?: 'section' | 'article' | 'div';
  title?: ReactNode;
  headingLevel?: 2 | 3 | 4;
  description?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  density?: 'default' | 'compact';
  surfaceVariant?: 'card';
  media?: ReactNode;
  workspace?: boolean;
  header?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
};

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={[styles.badge, className].filter(Boolean).join(' ')} />;
}

export default function Panel({
  as: Element = 'section',
  title,
  headingLevel = 2,
  description,
  status,
  actions,
  children,
  density = 'default',
  surfaceVariant,
  media,
  workspace = false,
  header,
  toolbar,
  footer,
  className,
  ...props
}: PanelProps) {
  const Heading = `h${headingLevel}` as const;
  const hasBody = React.Children.toArray(children).length > 0;
  const workspaceHeader =
    header ??
    (title != null || actions != null ? (
      <PanelHeader title={title ?? ''} actions={actions} />
    ) : null);

  return (
    <Element {...props} className={[styles.panel, density === 'compact' ? styles.compact : '', surfaceVariant === 'card' ? styles.cardSurface : '', workspace ? styles.workspace : '', className].filter(Boolean).join(' ')}>
      {media != null && <div className={styles.media}>{media}</div>}
      {workspace ? (
        <>
          {workspaceHeader}
          {toolbar != null && <div className={styles.workspaceToolbar}>{toolbar}</div>}
        </>
      ) : (title != null || description != null || status != null) && (
        <header className={styles.header}>
          <div className={styles.headingContent}>
            {title != null && <Heading className={styles.title}>{title}</Heading>}
            {description != null && <div className={styles.description}>{description}</div>}
          </div>
          {status != null && <div className={styles.status}>{status}</div>}
        </header>
      )}
      {hasBody && <div className={workspace ? styles.workspaceBody : styles.body}>{children}</div>}
      {workspace ? (
        footer != null && <footer className={styles.workspaceFooter}>{footer}</footer>
      ) : actions != null && <footer className={styles.actions}>{actions}</footer>}
    </Element>
  );
}
