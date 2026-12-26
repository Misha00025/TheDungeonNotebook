import React, { useState } from 'react';
import { ActionRow, Button } from './CampaignSheetUI';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultCampaignPage } from './CampaignPage';
import { CalendarDatePicker, calendarDateSelectionKey, toDate } from './CalendarDateFields';
import type { CalendarDateSelection, DateDraft } from './CalendarDateFields';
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
  const [selection, setSelection] = useState<CalendarDateSelection>();
  const revisionKey = String(revision);
  const parsedDate = toDate(date);
  const selectedKey = calendarDateSelectionKey(date, revision, parsedDate);
  const canApply = Boolean(!disabled && selection && JSON.stringify(selection.date) === JSON.stringify(date)
    && selection.choicesRevision === revisionKey && selection.choicesKey === selectedKey && canApplyResult());
  const pageState = { date, selection, disabled, canApply };
  const pageCommands = {
    changeDate: (next: DateDraft) => {
      setDate(next);
    },
    selection: setSelection,
  };
  const isCurrentOpening = () => isCurrent();
  const isResultValid = (result: DateValueResult) => result.targetKey === targetKey
    && result.openingKey === openingKey && isCurrentOpening()
    && Boolean(toDate(result.date))
    && JSON.stringify(result.date) === JSON.stringify(date)
    && JSON.stringify(result.date) === JSON.stringify(selection?.date)
    && result.choicesRevision === revisionKey && result.choicesKey === selectedKey
    && result.choicesKey === selection?.choicesKey && !disabled && canApplyResult();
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
        onSelection={commands.selection} />
      <ActionRow justify="end">
        <Button type="button" variant="secondary" disabled={dismissDisabled} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
        <Button type="button" disabled={!state.canApply} onClick={() => {
          if (state.canApply && state.selection) {
            reportResult({ targetKey, openingKey, ...state.selection });
          }
        }}>Применить срок</Button>
      </ActionRow>
    </>,
  } satisfies Omit<ResultCampaignPage<typeof pageState, typeof pageCommands, DateValueResult>, 'instance'>;

  return <CampaignModalPage page={page} isOpen openingKey={`${targetKey}:${openingKey}`} title={title} size="compact" dismissDisabled={dismissDisabled} />;
}
