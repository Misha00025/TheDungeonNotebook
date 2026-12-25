import React, { useId, useRef, useState } from 'react';
import { ActionRow, Button, Field, Select } from '@tdn/shared';
import { useDirtyDraft } from './Workspace';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';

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
  const page = {
    descriptor: { key: `catalog-group-move:${targetKey}`, title: `Переместить группу: ${groupLabel}` },
    state: { groupLabel, initialParentKey, choices, disabled },
    commands: { onApply, requestExit },
    requestExit,
    isCurrent,
    isResultValid: (result: string | null) => !disabled && parentAvailable
      && result === (parentKey || null) && canApplyResult(result),
    resultless: false as const,
    body: (reportResult: (parentKey: string | null) => void) => <>
      <Field label="Родительская группа" htmlFor={`${id}-parent`}>
        <Select variant="single-line" id={`${id}-parent`} value={parentKey} disabled={disabled} onChange={event => setParentKey(event.target.value)}>
          <option value="">Нет родителя</option>
          {!choices.some(choice => choice.key === parentKey) && parentKey && <option value={parentKey} disabled>Недоступная родительская группа</option>}
          {choices.map(choice => <option key={choice.key} value={choice.key}>{choice.title}</option>)}
        </Select>
      </Field>
      <ActionRow style={{ gap: '0.5rem' }}>
        <Button type="button" disabled={disabled || !parentAvailable} onClick={() => reportResult(parentKey || null)}>Применить</Button>
        <Button type="button" variant="secondary" onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </>,
    continuation: onApply,
  };

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Переместить группу: ${groupLabel}`} size="compact" />;
};

export default CatalogGroupMoveDialog;
