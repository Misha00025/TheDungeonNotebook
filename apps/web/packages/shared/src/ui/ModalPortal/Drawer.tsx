import React from 'react';
import ModalPortal from './ModalPortal';
import type { ModalPortalProps } from './ModalPortal';

export type DrawerProps = Omit<
  ModalPortalProps,
  'presentation' | 'mobilePresentation' | 'drawerSide' | 'size' | 'swipeToDismiss' | 'title'
> & {
  title: string;
  side?: 'start' | 'end';
};

export function Drawer({ side = 'end', ...props }: DrawerProps) {
  return <ModalPortal {...props} title={props.title} presentation="drawer" drawerSide={side} />;
}

export default Drawer;
