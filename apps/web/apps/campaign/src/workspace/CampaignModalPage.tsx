import React, { useState } from 'react';
import type { ComponentProps } from 'react';
import { ModalPortal } from './CampaignSheetUI';
import { CampaignPageBinding } from './CampaignPageBinding';
import { createCampaignPageInstance } from './CampaignPage';
import type { BoundCampaignPageControls, CampaignPage, CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

type WithoutInstance<T> = T extends unknown ? Omit<T, 'instance'> : never;
type ModalTaskPage<State, Commands, Result> = WithoutInstance<CampaignPage<State, Commands, Result>>;
type ModalChrome = Omit<ComponentProps<typeof ModalPortal>, 'children' | 'isOpen' | 'onClose' | 'footer'>;
type ModalFooter<Result> = React.ReactNode | ((reportResult: (result: Result) => boolean, requestExit: BoundCampaignPageControls['requestExit']) => React.ReactNode);
export function CampaignModalChrome({
  isOpen,
  requestExit,
  children,
  footer,
  ...chrome
}: ModalChrome & {
  isOpen: boolean;
  requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!isOpen) return null;
  return <ModalPortal {...chrome} isOpen footer={footer} onClose={() => { void requestExit('close'); }}>{children}</ModalPortal>;
}

function CampaignModalTaskBinding<State, Commands, Result>({
  page,
  chrome,
  footer,
}: {
  page: ModalTaskPage<State, Commands, Result>;
  chrome: ModalChrome;
  footer?: ModalFooter<Result>;
}) {
  const [instance] = useState(createCampaignPageInstance);
  const boundPage = { ...page, instance };
  return <CampaignPageBinding
    page={boundPage}
    compose={(body, controls) => {
      const renderedFooter = typeof footer === 'function'
        ? controls.reportResult ? footer(controls.reportResult, controls.requestExit) : null
        : footer;
      return <CampaignModalChrome {...chrome} isOpen requestExit={controls.requestExit} footer={renderedFooter}>{body}</CampaignModalChrome>;
    }}
  />;
}

export function CampaignModalPage<State, Commands, Result = never>({
  isOpen,
  openingKey,
  page,
  footer,
  ...chrome
}: ModalChrome & {
  isOpen: boolean;
  openingKey?: string;
  footer?: ModalFooter<Result>;
  page: ModalTaskPage<State, Commands, Result>;
}) {
  if (!isOpen) return null;
  return <CampaignModalTaskBinding key={openingKey ?? page.descriptor.key} page={page} chrome={chrome} footer={footer} />;
}
