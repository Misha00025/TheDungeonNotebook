import React, { useCallback, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ActionRow, IconButton } from '@tdn/shared';
import { MaterialDetailHeading } from './MaterialDetailPage';
import { useCampaignHostFocus, useCampaignPortalTarget } from './CampaignPortalTarget';
import { CampaignModalChrome } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';
import styles from './PlayerMaterialDetailFrame.module.css';

export function PlayerMaterialDetailFrame({
  title,
  typeLabel,
  titleAside,
  mobile,
  requestExit,
  closeDisabled = false,
  editAction,
  active = true,
  children,
}: {
  title: string;
  typeLabel?: string;
  titleAside?: React.ReactNode;
  mobile: boolean;
  requestExit: (reason: CampaignPageExitReason, canLeave?: () => boolean) => Promise<CampaignPageExitResult>;
  closeDisabled?: boolean;
  editAction?: React.ReactNode;
  active?: boolean;
  children: React.ReactNode;
}) {
  const { target, attach: attachTarget } = useCampaignPortalTarget(undefined, true);
  const { target: actionTarget, attach: attachActionTarget } = useCampaignPortalTarget(styles.hostAttachment);
  const mobileBackRef = useRef<HTMLButtonElement>(null);
  const desktopCloseRef = useRef<HTMLButtonElement>(null);
  const desktopFrameRef = useRef<HTMLElement>(null);
  const mobileFrameRef = useRef<HTMLElement>(null);
  const getContent = useCallback(() => target, [target]);
  const closeDisabledRef = useRef(closeDisabled);
  closeDisabledRef.current = closeDisabled;
  const closeDetail = () => closeDisabled ? Promise.resolve('stayed' as const)
    : requestExit('close', () => !closeDisabledRef.current);
  useCampaignHostFocus({
    active,
    mobile,
    desktopHost: desktopFrameRef,
    mobileHost: mobileFrameRef,
    getContent,
    mobileFallback: mobileBackRef,
    desktopFallback: desktopCloseRef,
  });
  useLayoutEffect(() => {
    target.className = mobile ? styles.content : styles.desktopContent;
    target.tabIndex = -1;
  }, [actionTarget, mobile, target]);
  const content = createPortal(children, target);
  const actions = createPortal(editAction, actionTarget);

  return <>
    {active && (mobile
      ? <CampaignModalChrome
        isOpen
        requestExit={closeDetail}
        title={title}
        showTitle={false}
        showCloseButton={false}
        mobilePresentation="fullscreen"
        dismissDisabled={closeDisabled}
      >
          <section ref={mobileFrameRef} className={styles.mobileFrame}>
          <div className={styles.mobileActions}>
          <span data-modal-dismiss style={{ display: 'contents' }}><IconButton buttonRef={mobileBackRef} icon="arrow-left" title="Назад" ariaLabel="Назад" variant="ghost" disabled={closeDisabled} onClick={() => { void closeDetail(); }} /></span>
            <div ref={attachActionTarget} className={styles.hostAttachment} />
          </div>
          <MaterialDetailHeading title={title} typeLabel={typeLabel} titleAside={titleAside} />
          <div ref={attachTarget} className={styles.hostAttachment} />
        </section>
      </CampaignModalChrome>
      : <section ref={desktopFrameRef} className={styles.desktopFrame} aria-label={title}>
        <MaterialDetailHeading
          title={title}
          typeLabel={typeLabel}
          titleAside={titleAside}
          actions={<ActionRow justify="end"><div ref={attachActionTarget} className={styles.hostAttachment} /><IconButton buttonRef={desktopCloseRef} icon="close" title="Закрыть" ariaLabel="Закрыть" variant="ghost" disabled={closeDisabled} onClick={() => { void closeDetail(); }} /></ActionRow>}
        />
        <div ref={attachTarget} className={styles.hostAttachment} />
      </section>)}
    {content}
    {actions}
  </>;
}
