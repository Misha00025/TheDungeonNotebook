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
export type BoundCampaignPageControls<Result = never> = {
  readonly requestExit: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  readonly reportResult?: (result: Result) => boolean;
};

type CampaignPageBase<State, Commands> = {
  readonly descriptor: CampaignPageDescriptor;
  readonly instance: CampaignPageInstance;
  readonly state: Readonly<State>;
  readonly commands: Commands;
  readonly isCurrent?: () => boolean;
};

export type ResultlessCampaignPage<State, Commands> = CampaignPageBase<State, Commands> & {
  readonly resultless: true;
  readonly requestExit?: (reason: CampaignPageExitReason) => Promise<CampaignPageExitResult>;
  readonly bindBody: (inputs: { descriptor: CampaignPageDescriptor; state: Readonly<State>; commands: Commands; requestExit: BoundCampaignPageControls['requestExit'] }) => ReactNode;
};

export type ResultCampaignPage<State, Commands, Result> = CampaignPageBase<State, Commands> & {
  readonly resultless: false;
  readonly requestExit?: (reason: CampaignPageExitReason, reportResult: (result: Result) => boolean) => Promise<CampaignPageExitResult>;
  readonly continuation: (result: Result, requestExit: BoundCampaignPageControls['requestExit']) => void;
  readonly isResultValid?: (result: Result) => boolean;
  readonly completionKey?: (result: Result) => string;
  readonly bindBody: (inputs: { descriptor: CampaignPageDescriptor; state: Readonly<State>; commands: Commands; requestExit: BoundCampaignPageControls['requestExit']; reportResult: (result: Result) => boolean }) => ReactNode;
};

export type CampaignPage<State, Commands, Result = never> =
  | ResultlessCampaignPage<State, Commands>
  | ResultCampaignPage<State, Commands, Result>;
