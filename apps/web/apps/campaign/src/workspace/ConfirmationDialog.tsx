import React, { useLayoutEffect, useRef } from 'react';
import { ConfirmationDialog as SdkConfirmationDialog } from '@tdn/shared';
import type { ConfirmationDialogProps as SdkConfirmationDialogProps } from '@tdn/shared';
import { CampaignPageBinding } from './CampaignPageBinding';
import type { CampaignPageInstance } from './CampaignPage';
import { createCampaignPageInstance } from './CampaignPage';

export type ConfirmationDialogProps = SdkConfirmationDialogProps & {
  decisionIdentity?: object;
};

type Decision = 'accepted' | 'declined';

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  decisionIdentity,
  ...props
}) => {
  const instanceRef = useRef<CampaignPageInstance | undefined>(undefined);
  const openRef = useRef(false);
  const identityRef = useRef<object | undefined>(undefined);
  const generationRef = useRef(0);
  const consumedRef = useRef(false);
  const liveRef = useRef(false);
  const reportResultRef = useRef<((result: Decision) => void) | undefined>(undefined);

  useLayoutEffect(() => {
    liveRef.current = true;
    return () => { liveRef.current = false; };
  }, []);

  if (!props.isOpen) {
    openRef.current = false;
    identityRef.current = undefined;
    instanceRef.current = undefined;
  } else if (!openRef.current || (decisionIdentity !== undefined && identityRef.current !== decisionIdentity)) {
    openRef.current = true;
    identityRef.current = decisionIdentity;
    instanceRef.current = createCampaignPageInstance();
    consumedRef.current = false;
    generationRef.current++;
  }

  const instance = instanceRef.current;
  if (!props.isOpen || !instance) {
    return <SdkConfirmationDialog {...props} />;
  }

  const deliver = (result: Decision, reportResult: (result: Decision) => void) => {
    if (!liveRef.current || instanceRef.current !== instance || identityRef.current !== decisionIdentity || consumedRef.current) return false;
    if (result === 'accepted' && props.disabled) return false;
    consumedRef.current = true;
    reportResult(result);
    return true;
  };
  const requestExit = async () => {
    const reportResult = reportResultRef.current;
    return reportResult && deliver('declined', reportResult) ? 'left' as const : 'stayed' as const;
  };
  const page = {
    descriptor: { key: 'confirmation', title: props.title },
    instance,
    state: {},
    commands: {},
    resultless: false as const,
    requestExit,
    isCurrent: () => liveRef.current && instanceRef.current === instance && identityRef.current === decisionIdentity,
    body: (reportResult: (result: Decision) => void) => {
      reportResultRef.current = reportResult;
      const decline = () => { void requestExit(); };
      return <SdkConfirmationDialog
          {...props}
          onConfirm={() => { deliver('accepted', reportResult); }}
          onCancel={decline}
        />;
    },
    continuation: (decision: Decision) => {
      if (instanceRef.current !== instance) return;
      if (decision === 'accepted') props.onConfirm();
      else props.onCancel();
    },
  };

  return <CampaignPageBinding key={generationRef.current} page={page} />;
};

export default ConfirmationDialog;
