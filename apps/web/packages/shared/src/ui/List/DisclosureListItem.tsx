import React, { forwardRef, useId, useImperativeHandle, useRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import SummaryText from './SummaryText';
import Tags from './Tags';
import styles from './DisclosureListItem.module.css';

export type DisclosureListItemTag = {
  key: string;
  label: string;
};

export type DisclosureListItemProps = Omit<HTMLAttributes<HTMLElement>, 'title' | 'children'> & {
  title: string;
  titleAside?: ReactNode;
  description?: string;
  tags?: readonly DisclosureListItemTag[];
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  actions?: ReactNode;
  summaryStatus?: string;
  children?: ReactNode;
  previewLength?: number;
  expandable?: boolean;
};

const DisclosureListItem = forwardRef<HTMLElement, DisclosureListItemProps>(function DisclosureListItem({
  title,
  titleAside,
  description,
  tags = [],
  expanded,
  onExpandedChange,
  actions,
  summaryStatus,
  children,
  previewLength = 160,
  expandable = true,
  className,
  style,
  ...props
}, forwardedRef) {
  const id = useId();
  const bodyId = `${id}-body`;
  const descriptionId = `${id}-description`;
  const tagAreaId = `${id}-tags`;
  const rootRef = useRef<HTMLElement>(null);
  const isExpanded = expandable && expanded;

  useImperativeHandle(forwardedRef, () => rootRef.current as HTMLElement);

  const titleBlock = <span className={styles.titleGroup}>
    <span className={[styles.title, isExpanded && styles.titleExpanded].filter(Boolean).join(' ')}>{title}</span>
    {titleAside != null && <span className={styles.titleAside}>{titleAside}</span>}
  </span>;

  return (
    <article
      {...props}
      ref={rootRef}
      className={[styles.item, className].filter(Boolean).join(' ')}
      style={style}
    >
      <div className={styles.main}>
        {expandable ? <button
          type="button"
          className={styles.toggle}
          aria-label={title}
          aria-expanded={expanded}
          aria-controls={`${descriptionId}${tags.length > 0 ? ` ${tagAreaId}` : ''} ${bodyId}`}
          onClick={() => onExpandedChange(!expanded)}
        >{titleBlock}</button> : <div className={styles.staticTitle}>{titleBlock}</div>}
        <SummaryText
          id={descriptionId}
          text={description === undefined ? summaryStatus ?? '' : description.length > 0 ? description : 'Описание отсутствует.'}
          mode={isExpanded ? 'full' : 'compact'}
          maxLength={previewLength}
          className={[styles.description, isExpanded && styles.descriptionExpanded].filter(Boolean).join(' ')}
        />
        {tags.length > 0 && <Tags id={tagAreaId} compact={!isExpanded} value={{ mode: 'read', items: tags }} />}
        {expandable && <div id={bodyId} className={styles.body} hidden={!isExpanded}>
          {isExpanded && children}
        </div>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
    </article>
  );
});

export default DisclosureListItem;
