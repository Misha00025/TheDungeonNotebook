import React, { useId, useRef, useState } from 'react';
import { ActionRow, Button, Field, Select } from '@tdn/shared';
import { useDirtyDraft } from './Workspace';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';

type Props = {
  groupLabel: string;
  targetKey: string;
  openingKey: string;
  initialParentKey: string | null;
  choices: { key: string; title: string }[];
  disabled: boolean;
  isCurrent: () => boolean;
  canApplyResult: (parentKey: string | null) => boolean;
  onApply: (parentKey: string | null) => void;
  onClose: () => void;
};

const CatalogGroupMoveDialog: React.FC<Props> = ({ groupLabel, targetKey, openingKey, initialParentKey, choices, disabled, isCurrent, canApplyResult, onApply, onClose }) => {
  const id = useId();
  const initialValue = useRef(initialParentKey ?? '');
  const [parentKey, setParentKey] = useState(initialParentKey ?? '');
  const parentAvailable = parentKey === '' || choices.some(choice => choice.key === parentKey);
  useDirtyDraft(`catalog-group-move-${id}`, parentKey !== initialValue.current);

  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const state = { choices, disabled, parentKey, parentAvailable };
  const commands = {
    onParentChange: setParentKey,
    onApply: (report: (parentKey: string | null) => boolean) => report(state.parentKey || null),
  };
  const page = {
    descriptor: { key: `catalog-group-move:${targetKey}`, title: `Переместить группу: ${groupLabel}` },
    state,
    commands,
    requestExit,
    isCurrent,
    isResultValid: (result: string | null) => !disabled && parentAvailable
      && result === (parentKey || null) && canApplyResult(result),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit: exit, reportResult }) => <>
      <Field label="Родительская группа" htmlFor={`${id}-parent`}>
        <Select variant="single-line" id={`${id}-parent`} value={state.parentKey} disabled={state.disabled} onChange={event => commands.onParentChange(event.target.value)}>
          <option value="">Нет родителя</option>
          {!state.choices.some(choice => choice.key === state.parentKey) && state.parentKey && <option value={state.parentKey} disabled>Недоступная родительская группа</option>}
          {state.choices.map(choice => <option key={choice.key} value={choice.key}>{choice.title}</option>)}
        </Select>
      </Field>
      <ActionRow style={{ gap: '0.5rem' }}>
        <Button type="button" disabled={state.disabled || !state.parentAvailable} onClick={() => commands.onApply(reportResult)}>Применить</Button>
        <Button type="button" variant="secondary" onClick={() => { void exit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </>,
    continuation: onApply,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, string | null>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Переместить группу: ${groupLabel}`} size="compact" />;
};

export default CatalogGroupMoveDialog;
