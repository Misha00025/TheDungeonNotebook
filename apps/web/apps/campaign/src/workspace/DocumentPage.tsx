import React from 'react';
import type { ComponentProps, ReactNode, Ref } from 'react';
import type { ReadObjectSummaryField } from '@tdn/shared';
import { ActionRow, DocumentView as SheetDocumentView, FormattedText, PageHeader, Text, ToolBar } from './CampaignSheetUI';
import type { DocumentModel } from '@tdn/shared';
import styles from './DocumentPage.module.css';

export type DocumentPageHost = (parts: {
  title: string;
  renderHeading: (options?: {
    leadingAction?: ReactNode;
    trailingAction?: ReactNode;
    actionsPlacement?: 'aside' | 'above';
  }) => ReactNode;
  body: ReactNode;
  closeDisabled?: boolean;
}) => ReactNode;

type RenderHeadingOptions = {
  leadingAction?: ReactNode;
  trailingAction?: ReactNode;
  actionsPlacement?: 'aside' | 'above';
};

export type DocumentPageProps = {
  title: string;
  titleFormat?: ReadObjectSummaryField['format'];
  subtitle?: string;
  titleAside?: ReactNode;
  actions?: ReactNode;
  document?: DocumentModel;
  documentViewProps?: Omit<ComponentProps<typeof SheetDocumentView>, 'document' | 'composition' | 'readTitle'>;
  beforeDocument?: ReactNode;
  fields?: { ref?: Ref<HTMLDivElement>; className?: string; after?: ReactNode };
  children?: ReactNode;
  closeDisabled?: boolean;
  renderHost?: DocumentPageHost;
};

export function DocumentPage({
  title, titleFormat, subtitle, titleAside, actions, document, documentViewProps, beforeDocument, fields, children, closeDisabled, renderHost,
}: DocumentPageProps) {
  const renderHeading = ({ leadingAction, trailingAction, actionsPlacement }: RenderHeadingOptions = {}) => {
    const tools = document?.summary.tools;
    const headerActions = leadingAction || trailingAction || actions || tools?.length
      ? <ActionRow justify="end">
        {leadingAction && <span className={styles.leadingAction}>{leadingAction}</span>}
        {tools && tools.length > 0 && <ToolBar tools={tools} />}
        {actions}
        {trailingAction}
      </ActionRow>
      : undefined;
    return <PageHeader
      title={titleFormat === 'markdown'
        ? <FormattedText state={{ mode: 'read', text: title }} inline />
        : <Text as="span" mode="full" text={title} />}
      subtitle={subtitle ? <Text text={subtitle} mode="compact" /> : undefined}
      titleAside={titleAside}
      actions={headerActions}
      actionsPlacement={actionsPlacement}
      headingLevel={2}
      inset="none"
    />;
  };
  const body = <div className={styles.body}>
    {beforeDocument}
    {(document || fields) && <div ref={fields?.ref} className={[styles.fieldRegion, fields?.className].filter(Boolean).join(' ')}>
      {document && <SheetDocumentView {...documentViewProps} document={document} composition="page-body" sheetFocusStyle />}
      {fields?.after}
    </div>}
    {children}
  </div>;
  const parts = { title, renderHeading, body, closeDisabled };
  if (renderHost) return <>{renderHost(parts)}</>;
  return <article className={styles.page}>
    {renderHeading()}
    {body}
  </article>;
}

export default DocumentPage;
