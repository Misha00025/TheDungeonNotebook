import React, { forwardRef, useId } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { CollectionCardFrame } from './CollectionCard';
import type { ObjectSummaryProps } from './ObjectSummary';
import SummaryText from './SummaryText';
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
  title, titleAside, description, tags = [], expanded, onExpandedChange, actions, summaryStatus, children,
  previewLength = 160, expandable = true, className, style, ...props
}, forwardedRef) {
  const id = useId();
  const bodyId = `${id}-body`;
  const descriptionId = `${id}-description`;
  const tagAreaId = `${id}-tags`;
  const isExpanded = expandable && expanded;

  const titleContent = <span className={styles.titleGroup}>
    <SummaryText as="span" mode="full" text={title} className={[styles.title, isExpanded && styles.titleExpanded].filter(Boolean).join(' ')} />
    {titleAside != null && <span className={styles.titleAside}>{titleAside}</span>}
  </span>;
  const summary: ObjectSummaryProps = {
    summary: {
      title: { mode: 'read', value: title },
      description: { mode: 'read', value: description === undefined ? summaryStatus ?? '' : description.length > 0 ? description : 'Описание отсутствует.' },
      tags: { mode: 'read', items: tags },
      tools: [],
    },
    mode: isExpanded ? 'full' : 'compact',
  };
  const body = expandable ? <div id={bodyId} className={styles.body} hidden={!isExpanded}>
    {isExpanded && children}
  </div> : null;

  const primaryTitle = expandable ? <button
        type="button"
        className={styles.toggle}
        aria-label={title}
        aria-expanded={expanded}
        aria-controls={`${descriptionId}${tags.length > 0 ? ` ${tagAreaId}` : ''} ${bodyId}`}
        onClick={() => onExpandedChange(!expanded)}
      >{titleContent}</button> : titleContent;
  return <CollectionCardFrame {...props} ref={forwardedRef} summary={summary.summary} titleContent={primaryTitle} mode={summary.mode ?? 'compact'}
    className={className} style={style} descriptionId={descriptionId} tagsId={tags.length > 0 ? tagAreaId : undefined}
    descriptionMaxLength={previewLength} sideActions={actions}>
      {body}
    </CollectionCardFrame>;
});

export default DisclosureListItem;
