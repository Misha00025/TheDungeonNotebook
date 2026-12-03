import React from 'react';
import ModalPortal from './ModalPortal';
import type { ModalPortalProps } from './ModalPortal';

export type BottomSheetProps = Omit<ModalPortalProps, 'presentation' | 'mobilePresentation' | 'drawerSide' | 'title'> & {
  title: string;
};

export function BottomSheet({ swipeToDismiss = true, ...props }: BottomSheetProps) {
  return <ModalPortal {...props} title={props.title} presentation="bottom-sheet" swipeToDismiss={swipeToDismiss} />;
}

export default BottomSheet;
