import React, { useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import type { CampaignPage, CampaignPageInstance } from './CampaignPage';

export function CampaignPageBinding<State, Commands, Result = never>({
  page,
  compose,
}: {
  page: CampaignPage<State, Commands, Result>;
  compose?: (body: ReactNode, reportResult?: (result: Result) => void) => ReactNode;
}): React.ReactElement {
  const consumed = useRef(new Set<string>());
  const consumedOnce = useRef(false);
  const reportResult = useCallback((result: Result) => {
    if (page.resultless) return;
    if (page.isCurrent?.() === false || page.isResultValid?.(result) === false) return;
    const completionKey = page.completionKey?.(result);
    if (completionKey !== undefined) {
      if (consumed.current.has(completionKey)) return;
      consumed.current.add(completionKey);
    } else {
      if (consumedOnce.current) return;
      consumedOnce.current = true;
    }
    page.continuation(result);
  }, [page]);

  const body = page.resultless ? page.body : page.body(reportResult);
  return <>{compose ? compose(body, page.resultless ? undefined : reportResult) : body}</>;
}

export function isLiveCampaignPageInstance(
  expected: CampaignPageInstance,
  current: CampaignPageInstance | undefined,
) {
  return current === expected;
}
