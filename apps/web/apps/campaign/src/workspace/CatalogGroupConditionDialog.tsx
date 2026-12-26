import React, { useId, useRef, useState } from 'react';
import { ActionRow, Button } from '@tdn/shared';
import { useDirtyDraft } from './Workspace';
import { CatalogConditionEditor } from './CatalogConditionEditor';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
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
  const state = { definitions, disabled, condition, invalid };
  const commands = {
    onChange: setCondition,
    onValidityChange: setInvalid,
    onInteraction: () => setTouched(true),
    onApply: (report: (condition: CatalogGroupCondition | null) => boolean) => report(state.condition),
  };
  const page = {
    descriptor: { key: `catalog-group-condition:${targetKey}`, title: `Условие: ${groupLabel}` },
    state,
    commands,
    requestExit,
    isCurrent,
    isResultValid: (result: CatalogGroupCondition | null) => !disabled && !invalid && canApplyResult()
      && stringifyJson(result) === stringifyJson(condition),
    resultless: false as const,
    bindBody: ({ state, commands, requestExit: exit, reportResult }) => <>
      <CatalogConditionEditor
        definitions={state.definitions}
        condition={state.condition}
        disabled={state.disabled}
        onChange={commands.onChange}
        onValidityChange={commands.onValidityChange}
        onInteraction={commands.onInteraction}
      />
      <ActionRow style={{ gap: '0.5rem' }}>
        <Button type="button" disabled={state.disabled || state.invalid} onClick={() => commands.onApply(reportResult)}>Применить</Button>
        <Button type="button" variant="secondary" onClick={() => { void exit('cancel'); }}>Отмена</Button>
      </ActionRow>
    </>,
    continuation: onApply,
  } satisfies Omit<ResultCampaignPage<typeof state, typeof commands, CatalogGroupCondition | null>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={`Условие: ${groupLabel}`} size="wide" />;
};

export default CatalogGroupConditionDialog;
