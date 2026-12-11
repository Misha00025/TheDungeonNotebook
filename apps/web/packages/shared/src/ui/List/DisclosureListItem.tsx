import React, { forwardRef, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { Badge } from '../Panel/Panel';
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

function previewText(value: string, maxLength: number): string {
  const collapsed = value.replace(/\s+/gu, ' ').trim();
  const characters = Array.from(collapsed);
  const limit = Math.max(0, maxLength);
  if (characters.length <= limit) return collapsed;
  let prefix = characters.slice(0, limit);
  const lastSpace = prefix.lastIndexOf(' ');
  if (lastSpace > 0 && characters[limit] !== undefined && !/\s/u.test(characters[limit])) {
    prefix = prefix.slice(0, lastSpace);
  }
  return `${prefix.join('').trimEnd()}…`;
}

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
  const tagAreaRef = useRef<HTMLSpanElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const tagMeasureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const counterMeasureRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [visibleTagCount, setVisibleTagCount] = useState(0);
  const [showCounter, setShowCounter] = useState(false);
  const tagSignature = useMemo(() => tags.map(tag => `${tag.key}\u0000${tag.label}`).join('\u0001'), [tags]);
  const isExpanded = expandable && expanded;
  const preview = description === undefined
    ? summaryStatus ?? ''
    : description.length === 0
      ? 'Описание отсутствует.'
      : previewText(description, previewLength);
  const shownTags = isExpanded ? tags : tags.slice(0, visibleTagCount);
  const hiddenTagCount = tags.length - visibleTagCount;

  useImperativeHandle(forwardedRef, () => rootRef.current as HTMLElement);

  useLayoutEffect(() => {
    const tagArea = tagAreaRef.current;
    if (!tagArea) return;

    const measure = () => {
      const availableWidth = tagArea.clientWidth;
      if (availableWidth <= 0 || tags.length === 0) {
        setVisibleTagCount(current => current === 0 ? current : 0);
        setShowCounter(current => current ? false : current);
        return;
      }

      const tagGap = Number.parseFloat(getComputedStyle(tagArea).columnGap) || 0;
      const tagWidths = tags.map((_, index) => tagMeasureRefs.current[index]?.getBoundingClientRect().width ?? 0);
      const allWidth = tagWidths.reduce((total, width) => total + width, 0)
        + tagGap * Math.max(0, tags.length - 1);

      if (allWidth <= availableWidth) {
        setVisibleTagCount(current => current === tags.length ? current : tags.length);
        setShowCounter(current => current ? false : current);
        return;
      }

      let bestCount = -1;
      let prefixWidth = 0;
      for (let count = 0; count < tags.length; count += 1) {
        const remaining = tags.length - count;
        const counterWidth = counterMeasureRefs.current[remaining]?.getBoundingClientRect().width ?? 0;
        const requiredWidth = prefixWidth + (count > 0 ? tagGap : 0) + counterWidth;
        if (requiredWidth <= availableWidth) bestCount = count;
        prefixWidth += tagWidths[count] + (count > 0 ? tagGap : 0);
      }

      if (bestCount < 0) {
        setVisibleTagCount(current => current === 0 ? current : 0);
        setShowCounter(true);
      } else {
        setVisibleTagCount(current => current === bestCount ? current : bestCount);
        setShowCounter(true);
      }
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(tagArea);
    if (measureRef.current) observer.observe(measureRef.current);
    return () => observer.disconnect();
  }, [tagSignature, tags.length]);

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
        <div id={descriptionId} className={[styles.description, isExpanded && styles.descriptionExpanded].filter(Boolean).join(' ')}>
          {isExpanded
            ? description === undefined ? summaryStatus ?? '' : description.length > 0 ? description : 'Описание отсутствует.'
            : preview}
        </div>
        {tags.length > 0 && <span id={tagAreaId} ref={tagAreaRef} className={[styles.tagArea, isExpanded && styles.expandedTagArea].filter(Boolean).join(' ')}>
          {shownTags.map(tag => <Badge key={tag.key} className={styles.tagBadge}>{tag.label}</Badge>)}
          {!isExpanded && showCounter && <Badge key="overflow" className={styles.tagBadge}>+{hiddenTagCount}</Badge>}
        </span>}
        {expandable && <div id={bodyId} className={styles.body} hidden={!isExpanded}>
          {isExpanded && children}
        </div>}
      </div>
      {actions != null && <div className={styles.actions}>{actions}</div>}
      <div className={styles.measurementHost} aria-hidden="true">
        <div ref={measureRef} className={styles.measure}>
          {tags.map((tag, index) => <span
            key={tag.key}
            ref={element => { tagMeasureRefs.current[index] = element; }}
            className={styles.measureBadge}
          ><Badge className={styles.tagBadge}>{tag.label}</Badge></span>)}
          {tags.map((_, index) => {
            const remaining = tags.length - index;
            return <span
              key={`counter-${remaining}`}
              ref={element => { counterMeasureRefs.current[remaining] = element; }}
              className={styles.measureBadge}
            ><Badge className={styles.tagBadge}>+{remaining}</Badge></span>;
          })}
        </div>
      </div>
    </article>
  );
});

export default DisclosureListItem;
