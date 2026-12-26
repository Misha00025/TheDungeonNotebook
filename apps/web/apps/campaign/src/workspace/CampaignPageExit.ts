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
  leave: () => boolean | CampaignPageExitResult | Promise<boolean | CampaignPageExitResult>;
  decision: Omit<ConfirmationOptions, 'onConfirm' | 'onCancel' | 'onInvalidate' | 'isCurrent'>;
  onStay?: () => void;
  onInvalidate?: () => void;
};

export function requestGuardedPageExit(
  confirmation: ConfirmationSink,
  request: GuardedPageExitRequest,
): Promise<CampaignPageExitResult> {
  return new Promise((resolve, reject) => {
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
      resolve('stayed');
      request.onStay?.();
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
      let result: ReturnType<GuardedPageExitRequest['leave']>;
      try {
        result = request.leave();
      } catch (error) {
        settled = true;
        reject(error);
        return;
      }
      const finish = (value: boolean | CampaignPageExitResult) => {
        if (settled) return;
        if (value === false) {
          invalidate();
          return;
        }
        settled = true;
        resolve(value === true ? 'left' : value);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      if (result instanceof Promise) result.then(finish, fail);
      else finish(result);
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
      isCurrent: request.isCurrent,
      onConfirm: leave,
      onCancel: stay,
      onInvalidate: invalidate,
    })) stay();
  });
}
