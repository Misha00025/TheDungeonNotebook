import React, { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import IconButton from '../Buttons/IconButton/IconButton';
import modalStyles from '../../styles/modal.module.css';
import styles from './ModalPortal.module.css';

export type ModalPortalProps = {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
  showTitle?: boolean;
  'aria-label'?: string;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'small' | 'default' | 'large' | 'extra-large' | 'compact' | 'wide';
  mobilePresentation?: 'sheet' | 'fullscreen';
  presentation?: 'dialog' | 'bottom-sheet' | 'fullscreen' | 'drawer';
  drawerSide?: 'start' | 'end';
  headerLeading?: React.ReactNode;
  headerActions?: React.ReactNode;
  dismissDisabled?: boolean;
  showCloseButton?: boolean;
  swipeToDismiss?: boolean;
};

function NativeModal({ title, showTitle = true, 'aria-label': ariaLabel, subtitle, footer, size = 'default', mobilePresentation, presentation = 'dialog', drawerSide = 'end', headerLeading, headerActions, dismissDisabled = false, showCloseButton = true, swipeToDismiss = false, onClose, children }: Omit<ModalPortalProps, 'isOpen'>) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const dismissDisabledRef = useRef(dismissDisabled);
  const swipeStartRef = useRef<{ pointerId: number; y: number } | null>(null);
  const openerRef = useRef<HTMLElement | null>(typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const previousOverflowRef = useRef('');
  const titleId = useId();
  const resolvedSize = size === 'compact' ? 'small' : size === 'wide' ? 'large' : size;
  const responsivePresentation = mobilePresentation ?? (title !== undefined ? 'sheet' : undefined);
  const presentationClass = presentation === 'dialog'
    ? responsivePresentation === 'sheet' ? 'responsiveSheet' : responsivePresentation === 'fullscreen' ? 'responsiveFullscreen' : undefined
    : presentation === 'bottom-sheet'
      ? 'bottomSheet'
      : presentation;
  onCloseRef.current = onClose;
  dismissDisabledRef.current = dismissDisabled;

  const requestClose = () => {
    if (!dismissDisabledRef.current) onCloseRef.current();
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!swipeToDismiss || dismissDisabled || !event.isPrimary || (event.pointerType !== 'touch' && event.pointerType !== 'pen') || event.button !== 0) return;
    swipeStartRef.current = { pointerId: event.pointerId, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || start.pointerId !== event.pointerId || event.clientY - start.y < 72) return;
    requestClose();
  };

  const clearSwipe = () => {
    swipeStartRef.current = null;
  };

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    previousOverflowRef.current = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    const activeElement = document.activeElement;
    if (activeElement instanceof Element
      && dialog.contains(activeElement)
      && activeElement.closest('[data-modal-dismiss]')) {
      (titleRef.current ?? bodyRef.current)?.focus();
    }
    return () => {
      clearSwipe();
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflowRef.current;
      if (openerRef.current?.isConnected) openerRef.current.focus();
    };
  }, []);

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    requestClose();
  };

  const handleClick = (event: React.MouseEvent<HTMLDialogElement>) => {
    if (dismissDisabled || event.target !== event.currentTarget) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) requestClose();
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`${styles.dialog} ${styles[resolvedSize]}${presentationClass ? ` ${styles[presentationClass]}` : ''}${presentationClass === 'drawer' ? ` ${styles[`drawer-${drawerSide}`]}` : ''}${title === undefined ? ` ${modalStyles.modal}` : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title !== undefined && showTitle ? titleId : undefined}
      aria-label={title !== undefined && !showTitle ? title : title === undefined ? ariaLabel : undefined}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      {title !== undefined ? (
        <>
          {presentation === 'bottom-sheet' && (
            <div
              className={styles.sheetHandle}
              aria-hidden="true"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={clearSwipe}
              onLostPointerCapture={clearSwipe}
            />
          )}
          {(showTitle || subtitle != null || headerLeading != null || headerActions != null || (showCloseButton && !dismissDisabled)) && <header className={styles.header}>
            {headerLeading != null && <div className={styles.headerLeading}>{headerLeading}</div>}
            <div className={styles.heading}>{showTitle && <h2 ref={titleRef} id={titleId} className={styles.title} tabIndex={-1}>{title}</h2>}{subtitle != null && <div className={styles.subtitle}>{subtitle}</div>}</div>
            {headerActions != null && <div className={styles.headerActions}>{headerActions}</div>}
            {showCloseButton && !dismissDisabled && <span data-modal-dismiss style={{ display: 'contents' }}><IconButton icon="close" title="Закрыть" ariaLabel="Закрыть" size="small" onClick={requestClose} /></span>}
          </header>}
          <div ref={bodyRef} className={styles.body} tabIndex={-1}>{children}</div>
          {footer != null && <footer className={styles.footer}>{footer}</footer>}
        </>
      ) : (
        <>{children}{footer}</>
      )}
    </dialog>,
    document.body
  );
}

const ModalPortal: React.FC<ModalPortalProps> = ({ isOpen, onClose, children, title, showTitle, 'aria-label': ariaLabel, subtitle, footer, size, mobilePresentation, presentation, drawerSide, headerLeading, headerActions, dismissDisabled, showCloseButton, swipeToDismiss }) => {
  if (!isOpen) return null;
  return <NativeModal title={title} showTitle={showTitle} aria-label={ariaLabel} subtitle={subtitle} footer={footer} size={size} mobilePresentation={mobilePresentation} presentation={presentation} drawerSide={drawerSide} headerLeading={headerLeading} headerActions={headerActions} dismissDisabled={dismissDisabled} showCloseButton={showCloseButton} swipeToDismiss={swipeToDismiss} onClose={onClose}>{children}</NativeModal>;
};

export default ModalPortal;
