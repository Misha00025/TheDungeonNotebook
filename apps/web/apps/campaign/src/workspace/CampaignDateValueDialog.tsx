import React, { useState } from 'react';
import { ActionRow, Button } from './CampaignSheetUI';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { CalendarDatePicker, toDate } from './CalendarDateFields';
import type { DateDraft } from './CalendarDateFields';
import type { CalendarState } from './types';

type DateValueResult = {
  targetKey: string;
  openingKey: string;
  date: DateDraft;
  choicesRevision: string;
  choicesKey: string;
};

export function CampaignDateValueDialog({
  targetKey, openingKey, title, campaignId, revision, initialDate, disabled, dismissDisabled, isCurrent, canApplyResult,
  onRevisionMismatch, onForbidden, onApply, onCancel,
}: {
  targetKey: string;
  openingKey: string;
  title: string;
  campaignId: number;
  revision: CalendarState['revision'];
  initialDate: DateDraft;
  disabled?: boolean;
  dismissDisabled?: boolean;
  isCurrent: () => boolean;
  canApplyResult: () => boolean;
  onRevisionMismatch: () => void;
  onForbidden: () => void;
  onApply: (result: DateValueResult) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [choicesReady, setChoicesReady] = useState(false);
  const [monthValid, setMonthValid] = useState(false);
  const [choicesRevision, setChoicesRevision] = useState<string>();
  const [choicesKey, setChoicesKey] = useState<string>();
  const revisionKey = String(revision);
  const selectedKey = `${date.year}:${date.month}:${revisionKey}`;
  const canApply = Boolean(!disabled && toDate(date) && choicesReady && monthValid
    && choicesRevision === revisionKey && choicesKey === selectedKey && canApplyResult());
  const pageState = { date, choicesReady, monthValid, choicesRevision, choicesKey, disabled, canApply };
  const pageCommands = {
    changeDate: (next: DateDraft) => {
      if (next.year !== date.year || next.month !== date.month) {
        setChoicesReady(false);
        setMonthValid(false);
        setChoicesRevision(undefined);
        setChoicesKey(undefined);
      }
      setDate(next);
    },
    choicesReady: (ready: boolean, valid: boolean, nextRevision?: string) => {
      setChoicesReady(ready);
      setMonthValid(valid);
      setChoicesRevision(nextRevision);
      setChoicesKey(ready && valid && nextRevision ? `${date.year}:${date.month}:${nextRevision}` : undefined);
    },
  };
  const isCurrentOpening = () => isCurrent();
  const isResultValid = (result: DateValueResult) => result.targetKey === targetKey
    && result.openingKey === openingKey && isCurrentOpening()
    && Boolean(toDate(result.date))
    && JSON.stringify(result.date) === JSON.stringify(date)
    && result.choicesRevision === revisionKey && result.choicesKey === selectedKey
    && result.choicesKey === choicesKey && choicesReady && monthValid && !disabled && canApplyResult();
  const page = {
    descriptor: { key: `campaign-date-value:${targetKey}`, title },
    state: pageState,
    commands: pageCommands,
    isCurrent: isCurrentOpening,
    isResultValid,
    completionKey: (result: DateValueResult) => result.openingKey,
    resultless: false as const,
    requestExit: async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
      if (!isCurrentOpening() || dismissDisabled) return 'stayed';
      onCancel();
      return 'left';
    },
    continuation: (result: DateValueResult) => onApply(result),
    bindBody: ({ state, commands, reportResult, requestExit }) => <>
      <CalendarDatePicker value={state.date} onChange={commands.changeDate} campaignId={campaignId} revision={revision}
        choices showErrors disabled={state.disabled} onRevisionMismatch={onRevisionMismatch} onForbidden={onForbidden}
        onChoicesReady={commands.choicesReady} />
      <ActionRow justify="end">
        <Button type="button" variant="secondary" disabled={dismissDisabled} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
        <Button type="button" disabled={!state.canApply} onClick={() => {
          if (state.canApply && state.choicesRevision && state.choicesKey) {
            reportResult({ targetKey, openingKey, date: state.date, choicesRevision: state.choicesRevision, choicesKey: state.choicesKey });
          }
        }}>Применить срок</Button>
      </ActionRow>
    </>,
  } satisfies Omit<ResultCampaignPage<typeof pageState, typeof pageCommands, DateValueResult>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={title} size="compact" dismissDisabled={disabled} />;
}
