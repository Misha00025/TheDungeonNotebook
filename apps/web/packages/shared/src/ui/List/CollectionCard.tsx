import React, { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { ObjectSummaryInternal } from './ObjectSummary';
import type { ObjectSummaryProps } from './ObjectSummary';
import ParameterValue from './ParameterValue';
import type { ParameterValueModel } from './ParameterValue';
import styles from './CollectionCard.module.css';
import type { ReactNode } from 'react';
import SummaryText from './SummaryText';

export type CollectionCardOpen =
  | { kind: 'command'; run: () => void; disabled?: boolean }
  | { kind: 'link'; to: string; href?: never }
  | { kind: 'link'; href: string; to?: never };

export type CollectionCardProps = {
  id: string;
  summary: {
    title: string;
    description?: { mode: 'read'; text: string };
    tags?: Extract<import('./Tags').TagSet, { mode: 'read' }>;
    tools: ObjectSummaryProps['summary']['tools'];
  };
  open?: CollectionCardOpen;
  selected?: boolean;
  ariaBusy?: boolean;
  feedback?: { tone: 'info' | 'warning' | 'error'; message: string; retry?: { label: string; run: () => void; disabled?: boolean } };
  value?: Extract<ParameterValueModel, { mode: 'display' | 'stepper' }>;
  mode?: 'compact' | 'full';
  descriptionFallback?: string;
};

type CollectionCardFrameProps = HTMLAttributes<HTMLElement> & {
  id?: string;
  summary: ObjectSummaryProps['summary'];
  mode: 'compact' | 'full';
  selected?: boolean;
  ariaBusy?: boolean;
  value?: Extract<ParameterValueModel, { mode: 'display' | 'stepper' }>;
  descriptionFallback?: string;
  descriptionMaxLength?: number;
  children?: ReactNode;
  sideActions?: ReactNode;
  titleContent?: React.ReactNode;
  descriptionId?: string;
  tagsId?: string;
};

export const CollectionCardFrame = forwardRef<HTMLElement, CollectionCardFrameProps>(function CollectionCardFrame({
  id, summary, mode, selected, ariaBusy, value, descriptionFallback, descriptionMaxLength, children, sideActions, className,
  descriptionId, tagsId, titleContent, ...props
}, ref) {
  return <article {...props} ref={ref} className={[styles.card, selected && styles.selected, className].filter(Boolean).join(' ')} data-entry-id={id} aria-busy={ariaBusy ?? props['aria-busy']}>
    <div className={styles.content}>
      <div className={styles.mainRow}>
        <ObjectSummaryInternal summary={summary} mode={mode} titleContent={titleContent} descriptionFallback={descriptionFallback}
          descriptionId={descriptionId} tagsId={tagsId} descriptionMaxLength={descriptionMaxLength} />
        {value && <div className={styles.value}><ParameterValue value={value} /></div>}
        {sideActions && <div className={styles.sideActions}>{sideActions}</div>}
      </div>
      {children}
    </div>
  </article>;
});

export default function CollectionCard({
  id, summary, open, selected, ariaBusy, feedback, value, mode = 'compact', descriptionFallback,
}: CollectionCardProps) {
  const title = open?.kind === 'link' && open.to !== undefined
    ? <Link className={styles.primary} to={open.to} aria-current={selected ? 'page' : undefined}><SummaryText as="span" mode="full" text={summary.title} className={styles.title} /></Link>
    : open?.kind === 'link'
      ? <a className={styles.primary} href={open.href} aria-current={selected ? 'page' : undefined}><SummaryText as="span" mode="full" text={summary.title} className={styles.title} /></a>
    : open?.kind === 'command'
      ? <button className={styles.primary} type="button" disabled={open.disabled} onClick={open.run}><SummaryText as="span" mode="full" text={summary.title} className={styles.title} /></button>
      : <SummaryText as="span" mode="full" text={summary.title} className={styles.title} />;
  const tools = feedback?.retry
    ? [...summary.tools, { id: 'retry', icon: 'undo' as const, label: feedback.retry.label, disabled: feedback.retry.disabled, onClick: feedback.retry.run }]
    : summary.tools;
  return <CollectionCardFrame id={id} mode={mode} selected={selected} ariaBusy={ariaBusy} value={value}
    descriptionFallback={descriptionFallback}
    summary={{ title: { mode: 'read', value: summary.title }, description: summary.description ? { mode: 'read', value: summary.description.text } : undefined, tags: summary.tags, tools }}
    titleContent={title}>
    {feedback && <p className={styles.feedback} role={feedback.tone === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
  </CollectionCardFrame>;
}
