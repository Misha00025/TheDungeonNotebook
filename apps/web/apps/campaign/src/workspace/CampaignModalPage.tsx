import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import { ModalPortal } from './CampaignSheetUI';
import { CampaignPageBinding } from './CampaignPageBinding';
import { createCampaignPageInstance } from './CampaignPage';
import type { CampaignPage, CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

type WithoutInstance<T> = T extends unknown ? Omit<T, 'instance'> : never;
type ModalTaskPage<State, Commands, Result> = WithoutInstance<CampaignPage<State, Commands, Result>>;
type ModalChrome = Omit<ComponentProps<typeof ModalPortal>, 'children' | 'isOpen' | 'onClose' | 'footer'>;
type ModalFooter<Result> = React.ReactNode | ((reportResult: (result: Result) => void) => React.ReactNode);
type ResultProducingExit<Result> = (
  reason: CampaignPageExitReason,
  reportResult: (result: Result) => void,
) => Promise<CampaignPageExitResult>;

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
  exitWithResult,
}: {
  page: ModalTaskPage<State, Commands, Result>;
  chrome: ModalChrome;
  footer?: ModalFooter<Result>;
  exitWithResult?: ResultProducingExit<Result>;
}) {
  const [instance] = useState(createCampaignPageInstance);
  const live = useRef(false);
  const targetIsCurrent = useRef(page.isCurrent);
  targetIsCurrent.current = page.isCurrent;
  useLayoutEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const requestExit = async (reason: CampaignPageExitReason): Promise<CampaignPageExitResult> =>
    live.current && targetIsCurrent.current?.() !== false
      ? page.requestExit(reason)
      : 'stayed';
  const boundPage = {
    ...page,
    instance,
    isCurrent: () => live.current && targetIsCurrent.current?.() !== false,
    requestExit,
  };
  return <CampaignPageBinding
    page={boundPage}
    compose={(body, reportResult) => {
      const renderedFooter = typeof footer === 'function'
        ? reportResult ? footer(reportResult) : null
        : footer;
      const modalExit = exitWithResult && reportResult
        ? (reason: CampaignPageExitReason) => live.current && targetIsCurrent.current?.() !== false
          ? exitWithResult(reason, reportResult)
          : Promise.resolve('stayed' as const)
        : requestExit;
      return <CampaignModalChrome {...chrome} isOpen requestExit={modalExit} footer={renderedFooter}>{body}</CampaignModalChrome>;
    }}
  />;
}

export function CampaignModalPage<State, Commands, Result = never>({
  isOpen,
  openingKey,
  page,
  footer,
  exitWithResult,
  ...chrome
}: ModalChrome & {
  isOpen: boolean;
  openingKey?: string;
  footer?: ModalFooter<Result>;
  page: ModalTaskPage<State, Commands, Result>;
  exitWithResult?: ResultProducingExit<Result>;
}) {
  if (!isOpen) return null;
  return <CampaignModalTaskBinding key={openingKey ?? page.descriptor.key} page={page} chrome={chrome} footer={footer} exitWithResult={exitWithResult} />;
}
