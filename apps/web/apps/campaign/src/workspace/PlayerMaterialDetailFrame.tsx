import React, { useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from '@tdn/shared';
import type { DocumentPageHost } from './DocumentPage';
import { useCampaignHostFocus, useCampaignPortalTarget } from './CampaignPortalTarget';
import { CampaignModalChrome } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';
import styles from './PlayerMaterialDetailFrame.module.css';

export function PlayerMaterialDetailFrame({
  parts,
  mobile,
  requestExit,
  active = true,
}: {
  parts: Parameters<DocumentPageHost>[0];
  mobile: boolean;
  requestExit: (reason: CampaignPageExitReason, canLeave?: () => boolean) => Promise<CampaignPageExitResult>;
  active?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { target, attach } = useCampaignPortalTarget(styles.attachment, true, scrollRef);
  const mobileBackRef = useRef<HTMLButtonElement>(null);
  const desktopCloseRef = useRef<HTMLButtonElement>(null);
  const desktopHostRef = useRef<HTMLElement>(null);
  const mobileHostRef = useRef<HTMLElement>(null);
  const closeDisabledRef = useRef(parts.closeDisabled ?? false);
  closeDisabledRef.current = parts.closeDisabled ?? false;
  const getContent = useCallback(() => scrollRef.current, []);
  const closeDetail = () => parts.closeDisabled
    ? Promise.resolve('stayed' as const)
    : requestExit('close', () => !closeDisabledRef.current);
  useCampaignHostFocus({
    active,
    mobile,
    desktopHost: desktopHostRef,
    mobileHost: mobileHostRef,
    getContent,
    mobileFallback: mobileBackRef,
    desktopFallback: desktopCloseRef,
  });
  const heading = parts.renderHeading(mobile
    ? {
      leadingAction: <span data-modal-dismiss style={{ display: 'contents' }}>
        <IconButton buttonRef={mobileBackRef} icon="arrow-left" title="Назад" ariaLabel="Назад" variant="ghost"
          disabled={parts.closeDisabled} onClick={() => { void closeDetail(); }} />
      </span>,
      actionsPlacement: 'above',
    }
    : {
      trailingAction: <IconButton buttonRef={desktopCloseRef} icon="close" title="Закрыть" ariaLabel="Закрыть"
        variant="ghost" disabled={parts.closeDisabled} onClick={() => { void closeDetail(); }} />,
    });
  const content = createPortal(
    <div className={styles.content}>
      {heading}
      <div ref={scrollRef} className={styles.scrollBody} tabIndex={-1} data-player-linked-scroll>
        {parts.body}
      </div>
    </div>,
    target,
  );
  const attachment = <div ref={attach} className={styles.attachment} />;

  return <>
    {active && (mobile
      ? <CampaignModalChrome
        isOpen
        requestExit={closeDetail}
        title={parts.title}
        showTitle={false}
        showCloseButton={false}
        mobilePresentation="fullscreen"
        dismissDisabled={parts.closeDisabled}
      >
        <section ref={mobileHostRef} className={styles.mobileFrame}>
          {attachment}
        </section>
      </CampaignModalChrome>
      : <section ref={desktopHostRef} className={styles.desktopFrame} aria-label={parts.title}>
        {attachment}
      </section>)}
    {content}
  </>;
}
