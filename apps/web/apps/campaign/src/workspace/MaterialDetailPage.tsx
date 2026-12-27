import React from 'react';
import type { Tools } from '@tdn/shared';
import { ActionRow, PageHeader, Text, ToolBar } from './CampaignSheetUI';
import styles from './MaterialDetailPage.module.css';

export type MaterialDetailParts = {
  title: string;
  typeLabel?: string;
  titleAside?: React.ReactNode;
  actions?: React.ReactNode;
  tools?: Tools;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeDisabled?: boolean;
  onDismiss?: () => void;
};

export type MaterialDetailHost = (parts: MaterialDetailParts) => React.ReactNode;

export function MaterialDetailHeading({ title, typeLabel, titleAside, actions }: Pick<MaterialDetailParts, 'title' | 'typeLabel' | 'titleAside' | 'actions'>) {
  return <div className={styles.heading}>
    <PageHeader title={<Text as="span" mode="full" text={title} />} subtitle={typeLabel ? <Text text={typeLabel} mode="compact" /> : undefined} titleAside={titleAside} headingLevel={2} inset="none" />
    {actions && <div className={styles.headingActions}>{actions}</div>}
  </div>;
}

export function MaterialDetailPage({ title, typeLabel, titleAside, actions, tools, children, footer, closeDisabled, onDismiss, renderHost }: MaterialDetailParts & {
  renderHost?: MaterialDetailHost;
}) {
  const headerActions = tools?.length
    ? actions
      ? <ActionRow justify="end"><ToolBar tools={tools} />{actions}</ActionRow>
      : <ToolBar tools={tools} />
    : actions;
  const content = <div className={styles.sections}>{children}{footer}</div>;
  const parts = { title, typeLabel, titleAside, actions: headerActions, children: content, footer, closeDisabled, onDismiss };
  if (renderHost) return <>{renderHost(parts)}</>;

  return <article className={styles.page}>
    <MaterialDetailHeading title={title} typeLabel={typeLabel} titleAside={titleAside} actions={headerActions} />
    {content}
  </article>;
}
