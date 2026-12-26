import React, { useRef, useState } from 'react';
import { ActionRow, Button, FieldSet } from './CampaignSheetUI';
import { EditableField } from '@tdn/shared';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { CampaignModalPage } from './CampaignModalPage';

export type TextReferenceValueResult =
  | { kind: 'text'; text: string }
  | { kind: 'reference'; key: string };

export type TextReferenceValueDialogProps = {
  targetKey: string;
  openingKey: string;
  title: string;
  mode: 'text' | 'reference';
  onChangeMode: (mode: 'text' | 'reference') => void;
  text: string;
  selectedKey: string;
  choices: readonly { key: string; label: string }[];
  disabled?: boolean;
  canApply: boolean;
  isCurrent: () => boolean;
  isResultValid: (result: TextReferenceValueResult) => boolean;
  onChangeText: (text: string) => void;
  onChangeKey: (key: string) => void;
  onApply: (result: TextReferenceValueResult, close: () => Promise<CampaignPageExitResult>) => void;
  onCancel: () => void;
};

export function TextReferenceValueDialog(props: TextReferenceValueDialogProps) {
  const [validationAttempted, setValidationAttempted] = useState(false);
  const textRef = useRef<HTMLInputElement>(null);
  const referenceRef = useRef<HTMLSelectElement>(null);
  type State = Pick<TextReferenceValueDialogProps, 'mode' | 'text' | 'selectedKey' | 'choices' | 'disabled'>;
  type Commands = Pick<TextReferenceValueDialogProps, 'onChangeText' | 'onChangeKey' | 'onChangeMode'>;
  type Result = { targetKey: string; openingKey: string; value: TextReferenceValueResult };
  const isValid = (result: Result) => result.targetKey === props.targetKey
    && result.openingKey === props.openingKey && props.isResultValid(result.value);
  const page = {
    descriptor: { key: `text-reference-value:${props.targetKey}`, title: props.title },
    state: { mode: props.mode, text: props.text, selectedKey: props.selectedKey, choices: props.choices, disabled: props.disabled },
    commands: { onChangeText: props.onChangeText, onChangeKey: props.onChangeKey, onChangeMode: props.onChangeMode },
    isCurrent: props.isCurrent,
    isResultValid: isValid,
    completionKey: (result: { openingKey: string }) => result.openingKey,
    resultless: false as const,
    requestExit: async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
      if (!props.isCurrent()) return 'stayed';
      props.onCancel();
      return 'left';
    },
    continuation: (result: { value: TextReferenceValueResult }, requestExit) => props.onApply(result.value, () => requestExit('close')),
    bindBody: ({ state, commands, reportResult, requestExit }) => <FieldSet legend={props.title}>
      <EditableField kind="choice" state={{ mode: 'edit', label: 'Вид участника', raw: state.mode, disabled: state.disabled, change: value => commands.onChangeMode(value as 'text' | 'reference') }}
        options={[{ key: 'text', label: 'Имя' }, { key: 'reference', label: 'Персонаж' }]} />
      {state.mode === 'text'
        ? <EditableField kind="text" inputRef={textRef} state={{ mode: 'edit', label: 'Имя', raw: state.text, disabled: state.disabled,
            validation: validationAttempted && !state.text.trim() ? 'Введите имя участника.' : undefined, change: commands.onChangeText }} />
        : <EditableField kind="choice" selectRef={referenceRef} options={state.choices}
          state={{ mode: 'edit', label: 'Персонаж', raw: state.selectedKey, disabled: state.disabled,
            validation: validationAttempted && !state.choices.some(choice => choice.key && choice.key === state.selectedKey) ? 'Выберите персонажа.' : undefined, change: commands.onChangeKey }} />}
      <ActionRow justify="end">
        <Button type="button" variant="secondary" onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
        <Button type="button" disabled={state.disabled || !props.canApply}
          onClick={() => {
            const valid = state.mode === 'text' ? Boolean(state.text.trim()) : state.choices.some(choice => choice.key && choice.key === state.selectedKey);
            if (!valid) {
              setValidationAttempted(true);
              (state.mode === 'text' ? textRef : referenceRef).current?.focus();
              return;
            }
            reportResult({ targetKey: props.targetKey, openingKey: props.openingKey,
              value: state.mode === 'text' ? { kind: 'text', text: state.text } : { kind: 'reference', key: state.selectedKey } });
          }}>
          {props.title.startsWith('Заменить') ? 'Заменить' : 'Добавить'}
        </Button>
      </ActionRow>
    </FieldSet>,
  } satisfies Omit<ResultCampaignPage<State, Commands, Result>, 'instance'>;
  return <CampaignModalPage page={page} isOpen openingKey={`${props.targetKey}:${props.openingKey}`} title={props.title} size="compact" />;
}
