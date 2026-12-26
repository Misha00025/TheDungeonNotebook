import React, { useState } from 'react';
import { ConfirmationDialog as SdkConfirmationDialog } from '@tdn/shared';
import type { ConfirmationDialogProps as SdkConfirmationDialogProps } from '@tdn/shared';
import { CampaignPageBinding } from './CampaignPageBinding';
import { createCampaignPageInstance } from './CampaignPage';
import type { ResultCampaignPage } from './CampaignPage';

export type ConfirmationDialogProps = SdkConfirmationDialogProps & {
  decisionIdentity?: object;
};

type Decision = 'accepted' | 'declined';
type DecisionState = {
  confirmLabel: SdkConfirmationDialogProps['confirmLabel'];
  message: SdkConfirmationDialogProps['children'];
  confirmVariant: SdkConfirmationDialogProps['confirmVariant'];
  disabled: SdkConfirmationDialogProps['disabled'];
};

const OpenDecision: React.FC<ConfirmationDialogProps> = ({ decisionIdentity, ...props }) => {
  const [opening, setOpening] = useState(() => ({
    identity: decisionIdentity,
    instance: createCampaignPageInstance(),
  }));
  if (decisionIdentity !== undefined && opening.identity !== decisionIdentity) {
    setOpening({ identity: decisionIdentity, instance: createCampaignPageInstance() });
  }
  const page: ResultCampaignPage<DecisionState, undefined, Decision> = {
    descriptor: { key: 'confirmation', title: props.title },
    instance: opening.instance,
    state: { confirmLabel: props.confirmLabel, message: props.children, confirmVariant: props.confirmVariant, disabled: props.disabled },
    commands: undefined,
    resultless: false as const,
    isResultValid: (result: Decision) => result !== 'accepted' || !props.disabled,
    requestExit: async (_reason: 'back' | 'cancel' | 'close', reportResult?: (result: Decision) => boolean) =>
      reportResult?.('declined') ? 'left' as const : 'stayed' as const,
    bindBody: ({ descriptor, state, requestExit, reportResult }) => (
      <SdkConfirmationDialog
        isOpen
        title={descriptor.title}
        confirmLabel={state.confirmLabel}
        children={state.message}
        confirmVariant={state.confirmVariant}
        disabled={state.disabled}
        onCancel={() => { void requestExit('cancel'); }}
        onConfirm={() => { reportResult('accepted'); }}
      />
    ),
    continuation: (decision: Decision) => {
      if (decision === 'accepted') props.onConfirm();
      else props.onCancel();
    },
  };
  return <CampaignPageBinding page={page} />;
};

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = props =>
  props.isOpen ? <OpenDecision {...props} /> : null;

export default ConfirmationDialog;
