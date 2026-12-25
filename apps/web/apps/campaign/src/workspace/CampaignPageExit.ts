import type { ConfirmationOptions } from './useConfirmation';
import type { CampaignPageExitResult } from './CampaignPage';

type ConfirmationSink = {
  confirm: (options: ConfirmationOptions) => boolean;
  hasPending: () => boolean;
};

type GuardedPageExitRequest = {
  isCurrent: () => boolean;
  isDirty: () => boolean;
  leave: () => boolean;
  decision: Omit<ConfirmationOptions, 'onConfirm' | 'onCancel'>;
  onStay?: () => void;
};

export function requestGuardedPageExit(
  confirmation: ConfirmationSink,
  request: GuardedPageExitRequest,
): Promise<CampaignPageExitResult> {
  return new Promise(resolve => {
    let settled = false;
    const stay = () => {
      if (settled) return;
      settled = true;
      request.onStay?.();
      resolve('stayed');
    };
    const leave = () => {
      if (settled) return;
      if (!request.isCurrent() || !request.leave()) {
        stay();
        return;
      }
      settled = true;
      resolve('left');
    };
    if (!request.isCurrent()) {
      stay();
      return;
    }
    if (!request.isDirty()) {
      if (confirmation.hasPending()) {
        stay();
        return;
      }
      leave();
      return;
    }
    if (!confirmation.confirm({
      ...request.decision,
      onConfirm: leave,
      onCancel: stay,
    })) stay();
  });
}
