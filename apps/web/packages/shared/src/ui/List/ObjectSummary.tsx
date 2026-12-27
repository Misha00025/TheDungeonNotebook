import React from 'react';
import type { ReactNode, Ref } from 'react';
import SummaryField from './SummaryField';
import Tags from './Tags';
import ToolBar from './Tools/ToolBar';
import type { ObjectSummaryModel } from './ObjectSummaryModel';
import styles from './Card.module.css';
import EditableField from '../Document/EditableField';

export type ObjectSummaryProps = {
  summary: ObjectSummaryModel;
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
  omitTools?: boolean;
};

export function ObjectSummaryInternal({
  summary, mode = 'full', titleContent, descriptionFallback, readTitle = 'show', titleAutoFocus = false, titleInputRef, textControlClassName, checkboxClassName, descriptionId, tagsId, descriptionMaxLength, omitTools = false,
}: ObjectSummaryInternalProps) {
  const { title, description, tags, tools } = summary;
  const hasTitle = titleContent != null || title.mode === 'edit' || readTitle !== 'host';
  const hasTags = tags?.mode === 'edit' || (tags?.mode === 'read' && tags.items.length > 0);
  if (!hasTitle && !description && !descriptionFallback && !hasTags && (omitTools || tools.length === 0) && !descriptionId && !tagsId) return null;
  return <div className={styles.summary}>
    <div className={styles.summaryText}>
      {titleContent ?? (title.mode === 'read'
        ? readTitle === 'host' ? null : <SummaryField as="span" mode="full" state={title} className={styles.title} />
        : <EditableField kind="text" autoFocus={titleAutoFocus} inputRef={titleInputRef} className={textControlClassName} state={title} />)}
      {(description || descriptionFallback || descriptionId) && (description?.mode === 'edit'
        ? <EditableField kind="multiline" rows={6} className={textControlClassName} state={description} />
        : description?.mode === 'read'
          ? <SummaryField state={description} mode={mode} className={styles.description} id={descriptionId} maxLength={descriptionMaxLength} />
          : <SummaryField state={{ mode: 'read', value: descriptionFallback ?? '' }} mode={mode} className={styles.description} id={descriptionId} maxLength={descriptionMaxLength} />)}
      {tags && <Tags value={tags} compact={mode === 'compact'} id={tagsId} />}
    </div>
    {!omitTools && tools.length > 0 && <div className={styles.tools}><ToolBar tools={tools} /></div>}
  </div>;
}

export default function ObjectSummary(props: ObjectSummaryProps) {
  return <ObjectSummaryInternal {...props} />;
}
