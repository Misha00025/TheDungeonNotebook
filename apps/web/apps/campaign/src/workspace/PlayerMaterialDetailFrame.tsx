import React from 'react';
import { ActionRow, IconButton, ModalPortal, PageHeader } from '@tdn/shared';
import styles from './PlayerMaterialDetailFrame.module.css';

export function PlayerMaterialDetailFrame({
  title,
  type,
  mobile,
  onClose,
  closeDisabled = false,
  editAction,
  children,
}: {
  title: string;
  type: string;
  mobile: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  editAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const closeAction = <IconButton
    icon="close"
    title="Закрыть"
    ariaLabel="Закрыть"
    variant="ghost"
    disabled={closeDisabled}
    onClick={onClose}
  />;
  const content = <div className={styles.content}>{children}</div>;

  return mobile
    ? <ModalPortal
        isOpen
        onClose={onClose}
        title={title}
        showTitle={false}
        showCloseButton={false}
        mobilePresentation="fullscreen"
        dismissDisabled={closeDisabled}
      >
        <section className={styles.mobileFrame}>
          <div className={styles.mobileActions}>
            <IconButton icon="arrow-left" title="Назад" ariaLabel="Назад" variant="ghost" disabled={closeDisabled} onClick={onClose} />
            {editAction}
          </div>
          <PageHeader title={title} subtitle={type} headingLevel={2} inset="none" />
          {content}
        </section>
      </ModalPortal>
    : <aside className={styles.aside} aria-label={title}>
        <PageHeader
          title={title}
          subtitle={type}
          headingLevel={2}
          inset="none"
          actions={<ActionRow justify="end">{editAction}{closeAction}</ActionRow>}
        />
        {content}
      </aside>;
}
