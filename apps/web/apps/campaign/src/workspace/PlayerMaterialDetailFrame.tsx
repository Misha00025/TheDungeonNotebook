import React from 'react';
import { ActionRow, IconButton, ModalPortal } from '@tdn/shared';
import { MaterialDetailHeading } from './MaterialDetailPage';
import styles from './PlayerMaterialDetailFrame.module.css';

export function PlayerMaterialDetailFrame({
  title,
  typeLabel,
  titleAside,
  mobile,
  onClose,
  closeDisabled = false,
  editAction,
  children,
}: {
  title: string;
  typeLabel?: string;
  titleAside?: React.ReactNode;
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
  const content = <div className={mobile ? styles.content : styles.desktopContent}>{children}</div>;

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
            <span data-modal-dismiss style={{ display: 'contents' }}><IconButton icon="arrow-left" title="Назад" ariaLabel="Назад" variant="ghost" disabled={closeDisabled} onClick={onClose} /></span>
            {editAction}
          </div>
          <MaterialDetailHeading title={title} typeLabel={typeLabel} titleAside={titleAside} />
          {content}
        </section>
      </ModalPortal>
    : <section className={styles.desktopFrame} aria-label={title}>
        <MaterialDetailHeading
          title={title}
          typeLabel={typeLabel}
          titleAside={titleAside}
          actions={<ActionRow justify="end">{editAction}{closeAction}</ActionRow>}
        />
        {content}
      </section>;
}
