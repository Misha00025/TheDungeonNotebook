import React from 'react';
import { TypedValueChoices } from '@tdn/shared';
import type { TypedValueChoice } from '@tdn/shared';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

export type TypedValueChoiceDialogProps = {
  targetKey: string;
  openingKey: string;
  title: string;
  choices: readonly TypedValueChoice[];
  status?: string;
  selectedKeys: readonly string[];
  onChange: (key: string, checked: boolean) => void;
  canApply: boolean;
  isCurrent: () => boolean;
  isResultValid: (keys: readonly string[]) => boolean;
  onApply: (keys: readonly string[], close: () => Promise<CampaignPageExitResult>) => void;
  onCancel: () => void;
};

export function TypedValueChoiceDialog({
  targetKey,
  openingKey,
  title,
  choices,
  status,
  selectedKeys,
  onChange,
  canApply,
  isCurrent,
  isResultValid,
  onApply,
  onCancel,
}: TypedValueChoiceDialogProps) {
  const resultIsValid = (result: { targetKey: string; openingKey: string; keys: readonly string[] }) =>
    result.targetKey === targetKey && result.openingKey === openingKey && isResultValid(result.keys);
  type State = { choices: readonly TypedValueChoice[]; canApply: boolean; status?: string };
  type Commands = { onChange: (key: string, checked: boolean) => void };
  type Result = { targetKey: string; openingKey: string; keys: readonly string[] };
  const page = {
    descriptor: { key: `typed-value-choice:${targetKey}`, title },
    state: { choices, canApply, status },
    commands: { onChange },
    isCurrent,
    isResultValid: resultIsValid,
    completionKey: (result: { openingKey: string }) => result.openingKey,
    resultless: false as const,
    requestExit: async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
      if (!isCurrent()) return 'stayed';
      onCancel();
      return 'left';
    },
    continuation: (result: { keys: readonly string[] }, requestExit) => onApply(result.keys, () => requestExit('close')),
    bindBody: ({ state, commands, reportResult, requestExit }) => <TypedValueChoices
      legend={title}
      choices={state.choices}
      status={state.status}
      canApply={state.canApply}
      onToggle={commands.onChange}
      onApply={() => { if (state.canApply) reportResult({ targetKey, openingKey, keys: selectedKeys }); }}
      onCancel={() => { void requestExit('cancel'); }}
    />,
  } satisfies Omit<ResultCampaignPage<State, Commands, Result>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={title} />;
}
