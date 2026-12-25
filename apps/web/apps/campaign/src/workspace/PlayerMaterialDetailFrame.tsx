import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ActionRow, IconButton } from '@tdn/shared';
import { MaterialDetailHeading } from './MaterialDetailPage';
import { useCampaignPortalTarget } from './CampaignPortalTarget';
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
  children,
}: {
  title: string;
  typeLabel?: string;
  titleAside?: React.ReactNode;
  mobile: boolean;
  requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  closeDisabled?: boolean;
  editAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { target, attach: attachTarget } = useCampaignPortalTarget();
  const { target: actionTarget, attach: attachActionTarget } = useCampaignPortalTarget(styles.hostAttachment);
  const focusedElement = useRef<HTMLElement | null>(null);
  const focusedClose = useRef(false);
  const focusedHost = useRef(false);
  const mobileBackRef = useRef<HTMLButtonElement>(null);
  const desktopCloseRef = useRef<HTMLButtonElement>(null);
  const desktopFrameRef = useRef<HTMLElement>(null);
  const previousMobile = useRef(mobile);
  const closeDetail = () => closeDisabled ? Promise.resolve('stayed' as const) : requestExit('close');
  const rememberFocus = (target: EventTarget | null) => {
    if (!(target instanceof HTMLElement)) return;
    focusedHost.current = true;
    focusedElement.current = target;
    focusedClose.current = ['Закрыть', 'Назад'].includes(target.getAttribute('aria-label') ?? '');
  };
  useLayoutEffect(() => {
    target.className = mobile ? styles.content : styles.desktopContent;
    target.tabIndex = -1;
    if (previousMobile.current !== mobile) {
      previousMobile.current = mobile;
      if (focusedHost.current) {
        if (focusedElement.current?.isConnected) focusedElement.current.focus();
        else if (focusedClose.current) (mobile ? mobileBackRef.current : desktopCloseRef.current)?.focus();
        else target.focus();
      }
    }
  }, [actionTarget, mobile, target]);
  useLayoutEffect(() => {
    const rememberFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement)) return;
      if (mobile || desktopFrameRef.current?.contains(event.target)) {
        focusedHost.current = true;
        focusedElement.current = event.target;
        focusedClose.current = ['Закрыть', 'Назад'].includes(event.target.getAttribute('aria-label') ?? '');
      } else {
        focusedHost.current = false;
        focusedElement.current = null;
        focusedClose.current = false;
      }
    };
    document.addEventListener('focusin', rememberFocus);
    return () => {
      document.removeEventListener('focusin', rememberFocus);
    };
  }, [mobile]);
  const content = createPortal(children, target);
  const actions = createPortal(editAction, actionTarget);

  return <>
    {mobile
      ? <CampaignModalChrome
        isOpen
        requestExit={closeDetail}
        title={title}
        showTitle={false}
        showCloseButton={false}
        mobilePresentation="fullscreen"
        dismissDisabled={closeDisabled}
      >
          <section className={styles.mobileFrame} onFocusCapture={event => rememberFocus(event.target)}>
          <div className={styles.mobileActions} onFocusCapture={event => rememberFocus(event.target)}>
          <span data-modal-dismiss style={{ display: 'contents' }}><IconButton buttonRef={mobileBackRef} icon="arrow-left" title="Назад" ariaLabel="Назад" variant="ghost" disabled={closeDisabled} onClick={() => { void closeDetail(); }} /></span>
            <div ref={attachActionTarget} className={styles.hostAttachment} />
          </div>
          <MaterialDetailHeading title={title} typeLabel={typeLabel} titleAside={titleAside} />
          <div ref={attachTarget} className={styles.hostAttachment} />
        </section>
      </CampaignModalChrome>
    : <section ref={desktopFrameRef} className={styles.desktopFrame} aria-label={title} onFocusCapture={event => rememberFocus(event.target)}>
        <MaterialDetailHeading
          title={title}
          typeLabel={typeLabel}
          titleAside={titleAside}
          actions={<ActionRow justify="end"><div ref={attachActionTarget} className={styles.hostAttachment} /><IconButton buttonRef={desktopCloseRef} icon="close" title="Закрыть" ariaLabel="Закрыть" variant="ghost" disabled={closeDisabled} onClick={() => { void closeDetail(); }} /></ActionRow>}
        />
        <div ref={attachTarget} className={styles.hostAttachment} />
      </section>}
    {content}
    {actions}
  </>;
}
