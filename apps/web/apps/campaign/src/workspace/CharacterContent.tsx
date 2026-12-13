import React from 'react';
import { ActionRow, Button, MarkdownEditor, MarkdownViewer, Notification, Panel, StatePanel } from './CampaignSheetUI';
import type { CharacterContentEnvelope, Revision } from './types';
import { ApiError } from './Feedback';

type Props = {
  envelope?: CharacterContentEnvelope;
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  canWrite: boolean;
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
  onEdit, onSave, onCancel, onDelete, serverSnapshot, serverSnapshotError, checking, onCheck,
  onUseServerAsBase, onLoadServer
}) => {
  if (loading && !envelope) return <StatePanel kind="loading">Загрузка текста о персонаже…</StatePanel>;
  if (error && !envelope) return <StatePanel kind="error" actions={<ActionRow><Button type="button" variant="secondary" disabled={loading} onClick={onRetry}>Повторить загрузку</Button></ActionRow>}>Не удалось загрузить текст о персонаже.</StatePanel>;
  if (!envelope) return <StatePanel kind="empty">Текст о персонаже пока недоступен.</StatePanel>;

  const hasBody = Boolean(envelope.body?.trim());
  const dirty = editing && draft !== (envelope.body ?? '');
  const disabled = !canWrite || busy || blocked;
  const actions = <ActionRow justify="end">
    {!editing && canWrite && <Button type="button" size="small" disabled={disabled} onClick={onEdit}>{hasBody ? 'Изменить' : 'Добавить'}</Button>}
    {!editing && canWrite && hasBody && <Button type="button" size="small" variant="danger" disabled={disabled} onClick={onDelete}>Удалить текст</Button>}
    {editing && <Button type="button" size="small" disabled={disabled || !dirty || !draft.trim()} busy={busy} onClick={onSave}>Сохранить</Button>}
    {editing && <Button type="button" size="small" variant="secondary" disabled={busy} onClick={onCancel}>Отменить</Button>}
    {editing && hasBody && <Button type="button" size="small" variant="danger" disabled={disabled} onClick={onDelete}>Удалить текст</Button>}
  </ActionRow>;

  const feedback = <>
    {error && <ApiError error={error} onRetry={onRetry} />}
    {blocked && <StatePanel kind="info" actions={<ActionRow><Button type="button" size="small" variant="secondary" disabled={checking || busy} onClick={onCheck}>Проверить текст</Button></ActionRow>}>
      Сохранение не подтверждено. Черновик сохранён; повторная запись не выполняется.
    </StatePanel>}
    {serverSnapshotError && <ApiError error={serverSnapshotError} onRetry={onCheck} />}
    {serverSnapshot && <div>
      <Notification kind="warning" eventKey={String(serverSnapshot.contentRevision)}>Текст или общая ревизия листа изменились. Черновик сохранён и не отправлен.</Notification>
      <ActionRow>
        <Button type="button" size="small" disabled={checking || busy} onClick={() => onUseServerAsBase(serverSnapshot.contentRevision)}>Использовать актуальную ревизию, сохранив черновик</Button>
        <Button type="button" size="small" variant="secondary" disabled={checking || busy} onClick={() => onLoadServer(serverSnapshot)}>Заменить черновик серверным текстом</Button>
      </ActionRow>
    </div>}
  </>;

  if (!editing && !hasBody) {
    return <>
      <StatePanel kind="empty" actions={canWrite ? <ActionRow><Button type="button" size="small" disabled={disabled} onClick={onEdit}>Добавить</Button></ActionRow> : undefined}>
        {canWrite ? 'Текст о персонаже ещё не добавлен.' : 'Текст о персонаже отсутствует.'}
      </StatePanel>
      {feedback}
    </>;
  }

  return <Panel as="article" actions={actions}>
    <>
      {editing
        ? <MarkdownEditor value={draft} onChange={onDraftChange} disabled={busy} height={500} preview="edit" textareaProps={{ 'aria-label': 'Текст о персонаже в Markdown' }} />
        : <MarkdownViewer value={envelope.body!} />}
      {feedback}
    </>
  </Panel>;
};

export default CharacterContent;
