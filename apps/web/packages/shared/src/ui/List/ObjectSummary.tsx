import React from 'react';
import type { ReactNode } from 'react';
import SummaryText from './SummaryText';
import Tags from './Tags';
import CollectionCardTools from './CollectionCardTools';
import type { CollectionCardTool } from './CollectionCardTools';
import type { TagSet } from './Tags';
import styles from './CollectionCard.module.css';

export type ObjectSummaryProps = {
  title: string;
  description?: { mode: 'read'; text: string };
  tags?: Extract<TagSet, { mode: 'read' }>;
  tools: readonly CollectionCardTool[];
  mode?: 'compact' | 'full';
  descriptionFallback?: string;
};

type ObjectSummaryInternalProps = ObjectSummaryProps & {
  titleContent?: ReactNode;
  descriptionId?: string;
  tagsId?: string;
  descriptionMaxLength?: number;
};

export function ObjectSummaryInternal({
  title, description, tags, tools, mode = 'full', titleContent, descriptionFallback, descriptionId, tagsId, descriptionMaxLength,
}: ObjectSummaryInternalProps) {
  return <div className={styles.summary}>
    <div className={styles.summaryText}>
      {titleContent ?? <SummaryText as="span" mode="full" text={title} className={styles.title} />}
      {(description || descriptionFallback || descriptionId) && <SummaryText
        text={description?.text ?? descriptionFallback ?? ''}
        mode={mode}
        maxLength={descriptionMaxLength}
        className={styles.description}
        id={descriptionId}
      />}
      {tags && <Tags value={tags} compact={mode === 'compact'} id={tagsId} />}
    </div>
    {tools.length > 0 && <div className={styles.tools}><CollectionCardTools tools={tools} /></div>}
  </div>;
}

export default function ObjectSummary(props: ObjectSummaryProps) {
  return <ObjectSummaryInternal {...props} />;
}
