import React, { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { BoundCampaignPageControls, CampaignPage, CampaignPageExitReason, CampaignPageExitResult, CampaignPageInstance } from './CampaignPage';

type BoundInputs<State, Commands, Result> = {
  descriptor: CampaignPage<State, Commands, Result>['descriptor'];
  state: Readonly<State>;
  commands: Commands;
} & BoundCampaignPageControls<Result>;

export function CampaignPageBinding<State, Commands, Result = never>({
  page,
  compose,
}: {
  page: CampaignPage<State, Commands, Result>;
  compose?: (body: ReactNode, controls: BoundCampaignPageControls<Result>) => ReactNode;
}): React.ReactElement {
  const committed = useRef<{ page: CampaignPage<State, Commands, Result>; active: boolean } | undefined>(undefined);
  const completion = useRef<{ instance: CampaignPageInstance; once: boolean; keys: Set<string> } | undefined>(undefined);
  useLayoutEffect(() => {
    let record = committed.current;
    if (!record || record.page.instance !== page.instance) {
      record = { page, active: true };
      committed.current = record;
      completion.current = { instance: page.instance, once: false, keys: new Set() };
    } else {
      record.page = page;
      record.active = true;
    }
    return () => {
      if (record && committed.current === record) record.active = false;
    };
  });

  const boundFor = (instance: CampaignPageInstance) => {
    const record = committed.current;
    return record?.active && record.page.instance === instance && record.page.isCurrent?.() !== false ? record : undefined;
  };
  const reportResult = (instance: CampaignPageInstance, result: Result): boolean => {
    const record = boundFor(instance);
    if (!record || record.page.resultless || record.page.isResultValid?.(result) === false) return false;
    const tracking = completion.current;
    if (!tracking || tracking.instance !== instance) return false;
    const key = record.page.completionKey?.(result);
    if (key !== undefined) {
      if (tracking.keys.has(key)) return false;
      tracking.keys.add(key);
    } else {
      if (tracking.once) return false;
      tracking.once = true;
    }
    record.page.continuation(result, reason => requestExit(instance, reason));
    return true;
  };
  const requestExit = (instance: CampaignPageInstance, reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    const record = boundFor(instance);
    if (!record) return Promise.resolve('stayed');
    if (record.page.resultless) return record.page.requestExit?.(reason) ?? Promise.resolve('stayed');
    return record.page.requestExit?.(reason, result => reportResult(instance, result)) ?? Promise.resolve('stayed');
  };

  const report = (result: Result) => reportResult(page.instance, result);
  const controls: BoundInputs<State, Commands, Result> = {
    descriptor: page.descriptor,
    state: page.state,
    commands: page.commands,
    requestExit: reason => requestExit(page.instance, reason),
    ...(!page.resultless ? { reportResult: report } : {}),
  };
  const body: ReactNode = page.resultless
    ? page.bindBody({
      descriptor: controls.descriptor,
      state: controls.state,
      commands: controls.commands,
      requestExit: controls.requestExit,
    })
    : page.bindBody({
      descriptor: controls.descriptor,
      state: controls.state,
      commands: controls.commands,
      requestExit: controls.requestExit,
      reportResult: report,
    });
  return <>{compose ? compose(body, controls) : body}</>;
}

export function isLiveCampaignPageInstance(
  expected: CampaignPageInstance,
  current: CampaignPageInstance | undefined,
) {
  return current === expected;
}
