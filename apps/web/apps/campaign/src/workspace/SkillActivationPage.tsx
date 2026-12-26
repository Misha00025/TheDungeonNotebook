import React, { useRef, useState } from 'react';
import { CancelTool, SaveTool, ServiceParameters } from '@tdn/shared';
import type { CollectionCardTool } from '@tdn/shared';
import { CollectionCardTools } from './CampaignSheetUI';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import type { SkillActivation } from './catalogTypes';
import SkillActivationEditor from './SkillActivationEditor';
import { useDirtyDraft } from './Workspace';

type Props = {
  campaignId: number;
  targetKey: string;
  openingKey: string;
  initial: SkillActivation;
  disabled: boolean;
  isCurrent: () => boolean;
  canApply: () => boolean;
  onApply: (value: SkillActivation) => void;
  onClose: () => void;
};

const clone = (value: SkillActivation): SkillActivation => ({
  isSwitchable: value.isSwitchable,
  modifiers: value.modifiers.map(modifier => ({
    ...modifier,
    target: { ...modifier.target },
    bindings: Object.fromEntries(Object.entries(modifier.bindings).map(([name, binding]) => [name, { ...binding }])),
  })),
});

export default function SkillActivationPage({ campaignId, targetKey, openingKey, initial, disabled, isCurrent, canApply, onApply, onClose }: Props) {
  const [activation, setActivation] = useState(() => clone(initial));
  const [invalid, setInvalid] = useState(initial.isSwitchable);
  const [rowKeys, setRowKeys] = useState(() => activation.modifiers.map(() => crypto.randomUUID()));
  const done = useRef(false);
  const dirty = JSON.stringify(activation) !== JSON.stringify(initial);
  useDirtyDraft(`skill-activation-${targetKey}-${openingKey}`, dirty);
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const apply = (report: (value: SkillActivation) => boolean) => {
    if (done.current || disabled || invalid || !canApply() || !isCurrent()) return;
    if (report(clone(activation))) done.current = true;
  };
  const state = { activation, disabled, invalid };
  const commands = { setActivation, setInvalid, apply };
  const page = {
    descriptor: { key: `skill-activation:${targetKey}`, title: 'Настроить активацию' },
    state,
    commands,
    requestExit,
    isCurrent,
    resultless: false as const,
    isResultValid: (result: SkillActivation) => !done.current && !state.disabled && !state.invalid && canApply()
      && result.isSwitchable === state.activation.isSwitchable
      && JSON.stringify(result) === JSON.stringify(state.activation),
    completionKey: () => openingKey,
    continuation: (result: SkillActivation) => onApply(result),
    bindBody: ({ state, commands, requestExit: exit, reportResult }) => <>
      <ServiceParameters heading="Параметры" fields={[{
        key: 'switchable', kind: 'checked', label: 'Можно активировать',
        value: { mode: 'edit', label: 'Можно активировать', raw: state.activation.isSwitchable, disabled: state.disabled,
            change: enabled => {
              commands.setActivation(current => ({ isSwitchable: enabled, modifiers: enabled ? current.modifiers : [] }));
              if (!enabled) {
                commands.setInvalid(false);
                setRowKeys([]);
              } else {
                commands.setInvalid(true);
              }
            } },
      }]} />
      {state.activation.isSwitchable && <SkillActivationEditor
        value={state.activation}
        onChange={commands.setActivation}
        rowKeys={rowKeys}
        onModifierAdded={() => setRowKeys(keys => [...keys, crypto.randomUUID()])}
        onModifierRemoved={index => setRowKeys(keys => keys.filter((_, itemIndex) => itemIndex !== index))}
        campaignId={campaignId}
        disabled={state.disabled}
        onValidityChange={commands.setInvalid}
      />}
      <CollectionCardTools tools={[
        SaveTool(() => commands.apply(reportResult), { label: 'Применить', disabled: state.disabled || state.invalid }),
        CancelTool(() => { void exit('cancel'); }, { label: 'Отмена' }),
      ] satisfies CollectionCardTool[]} />
    </>,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, SkillActivation>, 'instance'>;
  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title="Настроить активацию" size="wide" />;
}
