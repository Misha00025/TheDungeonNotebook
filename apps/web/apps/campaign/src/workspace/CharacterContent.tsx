import React from 'react';
import { ActionRow, Button, MarkdownEditor, MarkdownViewer, StatePanel } from './CampaignSheetUI';
import type { CharacterContentEnvelope, Revision } from './types';
import { ApiError } from './Feedback';

type Props = {
  envelope?: CharacterContentEnvelope;
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  canWrite: boolean;
  entityLabel?: 'персонаже' | 'существе';
  busy: boolean;
  blocked: boolean;
  editing: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onDelete: () => void;
  serverSnapshot?: CharacterContentEnvelope;
  serverSnapshotError?: unknown;
  checking: boolean;
  onCheck: () => void;
  onUseServerAsBase: (revision: Revision) => void;
  onLoadServer: (envelope: CharacterContentEnvelope) => void;
};

const CharacterContent: React.FC<Props> = ({
  envelope, loading, error, onRetry, canWrite, busy, blocked, editing, draft, onDraftChange,
  onEdit, onSave, onCancel, onDelete, entityLabel = 'персонаже'
}) => {
  if (loading && !envelope) return <StatePanel kind="loading">Загрузка текста о {entityLabel}…</StatePanel>;
  if (error && !envelope) return <StatePanel kind="error" actions={<ActionRow><Button type="button" variant="secondary" disabled={loading} onClick={onRetry}>Повторить загрузку</Button></ActionRow>}>Не удалось загрузить текст о {entityLabel}.</StatePanel>;
  if (!envelope) return <StatePanel kind="empty">Текст о {entityLabel} пока недоступен.</StatePanel>;

  const hasBody = Boolean(envelope.body?.trim());
  const dirty = editing && draft !== (envelope.body ?? '');
  const disabled = !canWrite || busy || blocked;
  const deleteAction = hasBody && (editing || canWrite) && <Button type="button" size="small" variant="danger-ghost" disabled={disabled} onClick={onDelete}>Удалить текст</Button>;
  const actions = <>
    {!editing && canWrite && <Button type="button" size="small" disabled={disabled} onClick={onEdit}>{hasBody ? 'Изменить' : 'Добавить'}</Button>}
    {editing && <><Button type="button" size="small" disabled={disabled || !dirty || !draft.trim()} busy={busy} onClick={onSave}>Сохранить</Button><Button type="button" size="small" variant="secondary" disabled={busy} onClick={onCancel}>Отмена</Button></>}
  </>;

  const feedback = <>
    {error && <ApiError error={error} onRetry={onRetry} />}
  </>;

  if (!editing && !hasBody) {
    return <>
      <StatePanel kind="empty" actions={canWrite ? <ActionRow><Button type="button" size="small" disabled={disabled} onClick={onEdit}>Добавить</Button></ActionRow> : undefined}>
        {canWrite ? `Текст о ${entityLabel} ещё не добавлен.` : `Текст о ${entityLabel} отсутствует.`}
      </StatePanel>
      {feedback}
    </>;
  }

  return <article>
    {(canWrite || editing) && <ActionRow>{actions}</ActionRow>}
    {editing
      ? <MarkdownEditor value={draft} onChange={onDraftChange} disabled={busy} height={500} preview="edit" textareaProps={{ 'aria-label': `Текст о ${entityLabel} в Markdown` }} />
      : <MarkdownViewer value={envelope.body!} />}
    {deleteAction && <ActionRow>{deleteAction}</ActionRow>}
    {feedback}
  </article>;
};

export default CharacterContent;
