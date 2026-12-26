import React from 'react';
import type { ReactNode, Ref } from 'react';
import SummaryText from './SummaryText';
import Tags from './Tags';
import CollectionCardTools from './CollectionCardTools';
import type { CollectionCardTool } from './CollectionCardTools';
import type { TagSet } from './Tags';
import styles from './CollectionCard.module.css';
import EditableField from '../Document/EditableField';
import type { EditableFieldState } from '../Document/EditableField';

export type ObjectSummaryProps = {
  summary: {
    title: EditableFieldState<string>;
    description?: EditableFieldState<string>;
    tags?: TagSet;
    tools: readonly CollectionCardTool[];
  };
  mode?: 'compact' | 'full';
  descriptionFallback?: string;
  readTitle?: 'show' | 'host';
  titleAutoFocus?: boolean;
  titleInputRef?: Ref<HTMLInputElement>;
  textControlClassName?: string;
  checkboxClassName?: string;
};

type ObjectSummaryInternalProps = ObjectSummaryProps & {
  titleContent?: ReactNode;
  descriptionId?: string;
  tagsId?: string;
  descriptionMaxLength?: number;
};

export function ObjectSummaryInternal({
  summary, mode = 'full', titleContent, descriptionFallback, readTitle = 'show', titleAutoFocus = false, titleInputRef, textControlClassName, checkboxClassName, descriptionId, tagsId, descriptionMaxLength,
}: ObjectSummaryInternalProps) {
  const { title, description, tags, tools } = summary;
  return <div className={styles.summary}>
    <div className={styles.summaryText}>
      {titleContent ?? (title.mode === 'read'
        ? readTitle === 'host' ? null : <SummaryText as="span" mode="full" text={title.value} className={styles.title} />
        : <EditableField kind="text" autoFocus={titleAutoFocus} inputRef={titleInputRef} className={textControlClassName} state={title} />)}
      {(description || descriptionFallback || descriptionId) && (description?.mode === 'edit'
        ? <EditableField kind="multiline" rows={6} className={textControlClassName} state={description} />
        : <SummaryText
        text={description?.mode === 'read' ? description.value : descriptionFallback ?? ''}
        mode={mode}
        maxLength={descriptionMaxLength}
        className={styles.description}
        id={descriptionId}
      />)}
      {tags && <Tags value={tags} compact={mode === 'compact'} id={tagsId} />}
    </div>
    {tools.length > 0 && <div className={styles.tools}><CollectionCardTools tools={tools} /></div>}
  </div>;
}

export default function ObjectSummary(props: ObjectSummaryProps) {
  return <ObjectSummaryInternal {...props} />;
}
