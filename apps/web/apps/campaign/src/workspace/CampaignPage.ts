import type { ReactNode } from 'react';

export type CampaignPageDescriptor = {
  readonly key: string;
  readonly title: string;
};

const instanceBrand: unique symbol = Symbol();
export type CampaignPageInstance = { readonly [instanceBrand]: true };
export const createCampaignPageInstance = (): CampaignPageInstance => Object.freeze({ [instanceBrand]: true as const });

export type CampaignPageExitReason = 'back' | 'cancel' | 'close';
export type CampaignPageExitResult = 'stayed' | 'left';

type CampaignPageBase<State, Commands> = {
  readonly descriptor: CampaignPageDescriptor;
  readonly instance: CampaignPageInstance;
  readonly state: Readonly<State>;
  readonly commands: Commands;
  readonly requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  readonly isCurrent?: () => boolean;
};

export type ResultlessCampaignPage<State, Commands> = CampaignPageBase<State, Commands> & {
  readonly resultless: true;
  readonly body: ReactNode;
};

export type ResultCampaignPage<State, Commands, Result> = CampaignPageBase<State, Commands> & {
  readonly resultless: false;
  readonly body: (reportResult: (result: Result) => void) => ReactNode;
  readonly continuation: (result: Result) => void;
  readonly isResultValid?: (result: Result) => boolean;
  readonly completionKey?: (result: Result) => string;
};

export type CampaignPage<State, Commands, Result = never> =
  | ResultlessCampaignPage<State, Commands>
  | ResultCampaignPage<State, Commands, Result>;
