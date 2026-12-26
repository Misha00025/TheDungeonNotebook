import type { ConfirmationOptions } from './useConfirmation';
import type { CampaignPageExitResult } from './CampaignPage';

type ConfirmationSink = {
  confirm: (options: ConfirmationOptions) => boolean;
  hasPending: () => boolean;
  invalidate?: () => void;
};

type GuardedPageExitRequest = {
  isCurrent: () => boolean;
  isDirty: () => boolean;
  canLeave?: () => boolean;
  leave: () => boolean;
  decision: Omit<ConfirmationOptions, 'onConfirm' | 'onCancel'>;
  onStay?: () => void;
  onInvalidate?: () => void;
};

export function requestGuardedPageExit(
  confirmation: ConfirmationSink,
  request: GuardedPageExitRequest,
): Promise<CampaignPageExitResult> {
  return new Promise(resolve => {
    let settled = false;
    const invalidate = () => {
      if (settled) return;
      settled = true;
      resolve('stayed');
      request.onInvalidate?.();
    };
    const stay = () => {
      if (settled) return;
      if (!request.isCurrent()) {
        invalidate();
        return;
      }
      settled = true;
      request.onStay?.();
      resolve('stayed');
    };
    const leave = () => {
      if (settled) return;
      if (!request.isCurrent()) {
        invalidate();
        return;
      }
      if (request.canLeave && !request.canLeave()) {
        stay();
        return;
      }
      if (!request.leave()) {
        invalidate();
        return;
      }
      settled = true;
      resolve('left');
    };
    if (!request.isCurrent()) {
      invalidate();
      return;
    }
    if (request.canLeave && !request.canLeave()) {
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
      onInvalidate: invalidate,
    })) stay();
  });
}
