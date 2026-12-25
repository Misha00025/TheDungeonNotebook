import React, { useId, useRef, useState } from 'react';
import { ActionRow, Button } from '@tdn/shared';
import { useDirtyDraft } from './Workspace';
import { CatalogConditionEditor } from './CatalogConditionEditor';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult } from './CampaignPage';
import type { CatalogAttributeDefinition, CatalogGroupCondition } from './catalogTypes';
import { parseJson, stringifyJson } from './json';

type Props = {
  groupLabel: string;
  targetKey: string;
  openingKey: string;
  initialCondition: CatalogGroupCondition | null;
  definitions: CatalogAttributeDefinition[];
  disabled: boolean;
  isCurrent: () => boolean;
  canApplyResult: () => boolean;
  onApply: (condition: CatalogGroupCondition | null) => void;
  onClose: () => void;
};

const cloneCondition = (condition: CatalogGroupCondition | null): CatalogGroupCondition | null => condition
  ? parseJson(stringifyJson(condition)) as unknown as CatalogGroupCondition
  : null;

const CatalogGroupConditionDialog: React.FC<Props> = ({ groupLabel, targetKey, openingKey, initialCondition, definitions, disabled, isCurrent, canApplyResult, onApply, onClose }) => {
  const id = useId();
  const initialValue = useRef(stringifyJson(initialCondition));
  const [condition, setCondition] = useState(() => cloneCondition(initialCondition));
  const [invalid, setInvalid] = useState(false);
  const [touched, setTouched] = useState(false);
  const dirty = stringifyJson(condition) !== initialValue.current || (touched && invalid);
  useDirtyDraft(`catalog-group-condition-${id}`, dirty);
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!isCurrent()) return 'stayed';
    onClose();
    return 'left';
  };
  const page = {
    descriptor: { key: `catalog-group-condition:${targetKey}`, title: `Условие: ${groupLabel}` },
    state: { groupLabel, initialCondition, definitions, disabled, condition, invalid },
    commands: { onApply, requestExit },
    requestExit,
    isCurrent,
    isResultValid: (result: CatalogGroupCondition | null) => !disabled && !invalid && canApplyResult()
      && stringifyJson(result) === stringifyJson(condition),
    resultless: false as const,
    body: (reportResult: (condition: CatalogGroupCondition | null) => void) => <>
      <CatalogConditionEditor
        definitions={definitions}
        condition={condition}
        disabled={disabled}
        onChange={setCondition}
        onValidityChange={setInvalid}
        onInteraction={() => setTouched(true)}
      />
      <ActionRow style={{ gap: '0.5rem' }}>
        <Button type="button" disabled={disabled || invalid} onClick={() => reportResult(condition)}>Применить</Button>
        <Button type="button" variant="secondary" onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </>,
    continuation: onApply,
  };

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Условие: ${groupLabel}`} size="wide" />;
};

export default CatalogGroupConditionDialog;
