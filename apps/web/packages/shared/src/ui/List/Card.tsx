import React, { forwardRef } from 'react';
import type { HTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { ObjectSummaryInternal } from './ObjectSummary';
import type { ObjectSummaryProps } from './ObjectSummary';
import type { ReadObjectSummaryModel } from './ObjectSummaryModel';
import type { CollectionEntryValue, CollectionOpen, FeedbackModel } from './CollectionViewModel';
import ParameterValue from './ParameterValue';
import type { ParameterValueModel } from './ParameterValue';
import styles from './Card.module.css';
import type { ReactNode } from 'react';
import SummaryField from './SummaryField';

export type CardProps = {
  id: string;
  summary: ReadObjectSummaryModel;
  open?: CollectionOpen;
  selected?: boolean;
  ariaBusy?: boolean;
  feedback?: FeedbackModel;
  value?: CollectionEntryValue;
  mode?: 'compact' | 'full';
  descriptionFallback?: string;
};

type CardFrameProps = HTMLAttributes<HTMLElement> & {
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

export const CardFrame = forwardRef<HTMLElement, CardFrameProps>(function CardFrame({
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

export default function Card({
  id, summary, open, selected, ariaBusy, feedback, value, mode = 'compact', descriptionFallback,
}: CardProps) {
  const title = open?.kind === 'link' && open.to !== undefined
    ? <Link className={styles.primary} to={open.to} aria-current={selected ? 'page' : undefined}><SummaryField as="span" mode="full" state={summary.title} className={styles.title} /></Link>
    : open?.kind === 'link'
      ? <a className={styles.primary} href={open.href} aria-current={selected ? 'page' : undefined}><SummaryField as="span" mode="full" state={summary.title} className={styles.title} /></a>
    : open?.kind === 'command'
      ? <button className={styles.primary} type="button" disabled={open.disabled} onClick={open.run}><SummaryField as="span" mode="full" state={summary.title} className={styles.title} /></button>
      : <SummaryField as="span" mode="full" state={summary.title} className={styles.title} />;
  const tools = feedback?.retry
    ? [...summary.tools, feedback.retry]
    : summary.tools;
  return <CardFrame id={id} mode={mode} selected={selected} ariaBusy={ariaBusy} value={value}
    descriptionFallback={descriptionFallback}
    summary={{ ...summary, tools }}
    titleContent={title}>
    {feedback && <p className={styles.feedback} role={feedback.tone === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
  </CardFrame>;
}
