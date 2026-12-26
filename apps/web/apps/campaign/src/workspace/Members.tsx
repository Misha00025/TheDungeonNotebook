import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ActionRow, Button, DataTable, DataTableActions, DataTableCell, DropdownMenu, Field, IconButton, List, ListItem, Notification, Panel, Select } from '@tdn/shared';
import ConfirmationDialog from './ConfirmationDialog';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { ApiError } from './Feedback';
import { useMembersAccess } from './useMembersAccess';
import type { CharacterAccessEntry, MemberOperation } from './useMembersAccess';
import type { Member, User } from './types';
import { CampaignModalPage } from './CampaignModalPage';
import type { CampaignPageExitReason, CampaignPageExitResult, ResultlessCampaignPage } from './CampaignPage';
import styles from './Members.module.css';

const int32UserId = (value: number) => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
const errorCode = (error: unknown) => error && typeof error === 'object' && 'problem' in error && error.problem && typeof error.problem === 'object' && 'code' in error.problem ? error.problem.code : undefined;
const isMemberAssignmentsConflict = (error: unknown) => errorCode(error) === 'member_has_assignments';
const userName = (user?: User) => user?.visibleName?.trim() || user?.nickname?.trim() || 'Профиль недоступен';
const userLabel = (user?: User) => user?.nickname ? `${userName(user)} (@${user.nickname})` : userName(user);

const OperationRecovery: React.FC<{ op?: MemberOperation; onRead?: () => void; onRetry?: () => void; onDiscard?: () => void; readLabel: string; disabled?: boolean }> = ({ op, onRead, onRetry, onDiscard, readLabel, disabled = false }) => {
  if (!op || op.busy || (!op.error && op.targetValue === undefined && !op.blocked)) return null;
  return <div className={styles.operationError}>
    {Boolean(op.error) && <ApiError error={op.error} />}
    {op.blocked && onRead && <Button type="button" variant="secondary" size="small" disabled={disabled} onClick={onRead}>{readLabel}</Button>}
    {!op.blocked && onRetry && (op.targetValue !== undefined || op.kind === 'member-add' || op.kind === 'assignment-add') && <ActionRow>
      <Button type="button" variant="secondary" size="small" disabled={disabled || op.busy} onClick={onRetry}>Повторить</Button>
      {onDiscard && <Button type="button" variant="secondary" size="small" disabled={disabled || op.busy} onClick={onDiscard}>Отказаться от изменения</Button>}
    </ActionRow>}
  </div>;
};

const AssignmentLine: React.FC<{ entry: CharacterAccessEntry; userName: string; userId: number; campaignId: number; sessionKey: string; access: ReturnType<typeof useMembersAccess>; participantsLoading: boolean }> = ({ entry, userName: memberName, userId, campaignId, sessionKey, access, participantsLoading }) => {
  const characterId = entry.character.id;
  const assignment = entry.assignments.find(item => item.userId === userId);
  const identity = `${sessionKey}:${campaignId}:${characterId}:${userId}`;
  const [pendingDelete, setPendingDelete] = useState<{ identity: string; characterId: string; userId: number; revision: NonNullable<typeof assignment>['metadataRevision']; action: 'assignment-delete'; warning: string }>();
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { setPendingDelete(undefined); }, [identity]);
  if (!assignment) return null;
  const op = access.operationForAssignment(characterId, userId);
  const canWrite = op?.kind === 'access' && op.targetValue !== undefined ? op.targetValue : assignment.canWrite;
  const disabled = !access.writable || access.isBusy || participantsLoading || Boolean(access.charsError) || entry.loading || Boolean(entry.error || entry.unavailable) || !entry.permissions?.canManageAccess || Boolean(op?.blocked || op?.busy);
  const openDeleteConfirmation = () => {
    if (disabled) return;
    setPendingDelete({ identity, characterId, userId, revision: assignment.metadataRevision, action: 'assignment-delete', warning: 'Снять доступ к персонажу? Назначение будет удалено без каскада.' });
  };
  const confirmDelete = () => {
    const target = pendingDelete;
    const currentEntry = access.characters.find(item => item.character.id === characterId);
    const currentAssignment = currentEntry?.assignments.find(item => item.userId === userId);
    const currentOperation = access.operationForAssignment(characterId, userId);
    if (
      !target
      || !mountedRef.current
      || target.action !== 'assignment-delete'
      || target.identity !== identity
      || target.characterId !== characterId
      || target.userId !== userId
      || !currentEntry
      || !currentAssignment
      || String(currentAssignment.metadataRevision) !== String(target.revision)
      || !access.writable
      || access.isBusy
      || participantsLoading
      || Boolean(access.charsError)
      || currentEntry.loading
      || Boolean(currentEntry.error || currentEntry.unavailable)
      || !currentEntry.permissions?.canManageAccess
      || Boolean(currentOperation?.blocked || currentOperation?.busy)
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void access.removeAssignment(characterId, userId, target.revision);
  };
  return <>
    <ListItem className={styles.assignmentItem} density="compact">
    <span className={styles.assignmentName}>{entry.character.name}</span>
    <ActionRow className={styles.assignmentControls}>
      <Select variant="embedded" aria-label={`Уровень доступа ${entry.character.name} для ${memberName}`} value={canWrite ? 'write' : 'read'} disabled={disabled} onChange={event => void access.setAssignmentAccess(characterId, userId, event.target.value === 'write')}>
        <option value="read">Просмотр</option><option value="write">Редактирование</option>
      </Select>
      <Button type="button" size="small" variant="danger-ghost" aria-label={`Снять доступ ${memberName} к ${entry.character.name}`} disabled={disabled} onClick={openDeleteConfirmation}>Снять доступ</Button>
    </ActionRow>
    <OperationRecovery op={op} onRead={() => void access.rereadAssignment(characterId, userId)} onRetry={() => void access.retryOperation(access.assignmentOperationKey(characterId, userId))} onDiscard={() => access.discardOperation(access.assignmentOperationKey(characterId, userId))} readLabel={`Перечитать доступ ${memberName} к ${entry.character.name}`} disabled={!access.writable || access.isBusy} />
    </ListItem>
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.identity === identity)}
      decisionIdentity={pendingDelete}
      title={`Снять доступ к «${entry.character.name}»?`}
      confirmLabel="Снять доступ"
      onConfirm={confirmDelete}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
  </>;
};

const MemberRow: React.FC<{ member: Member; campaignId: number; sessionKey: string; access: ReturnType<typeof useMembersAccess>; onAssign: (member: Member, displayName: string) => void; charactersComplete: boolean; participantsLoading: boolean; onProfileState: (userId: number, state?: { loading: boolean; failed: boolean }) => void; profileRetryVersion: number }> = ({ member, campaignId, sessionKey, access, onAssign, charactersComplete, participantsLoading, onProfileState, profileRetryVersion }) => {
  const { api } = useWorkspace();
  const profile = useResource<User>(`${sessionKey}:${campaignId}:user:${member.userId}`, () => api.getUser(member.userId));
  const previousRetry = useRef(profileRetryVersion);
  useEffect(() => { onProfileState(member.userId, { loading: profile.loading, failed: Boolean(profile.error) }); }, [member.userId, onProfileState, profile.error, profile.loading]);
  useEffect(() => () => onProfileState(member.userId), [member.userId, onProfileState]);
  useEffect(() => {
    if (previousRetry.current === profileRetryVersion) return;
    previousRetry.current = profileRetryVersion;
    if (profile.error) profile.reload();
  }, [profile.error, profile.reload, profileRetryVersion]);
  const name = profile.data ? userName(profile.data) : 'Участник';
  const identity = `${sessionKey}:${campaignId}:member:${member.userId}`;
  const [pendingDelete, setPendingDelete] = useState<{ identity: string; userId: number; revision: Member['metadataRevision']; action: 'member-delete'; warning: string }>();
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => { setPendingDelete(undefined); }, [identity]);
  const visibleProfileName = profile.data ? userLabel(profile.data) : profile.error ? 'Профиль недоступен' : null;
  const assignments = access.characters.filter(entry => entry.assignments.some(item => item.userId === member.userId));
  const op = access.operationForMember(member.userId);
  const memberBlocked = Boolean(op?.blocked);
  const rowDisabled = !access.writable || access.isBusy || participantsLoading || memberBlocked;
  const openDeleteConfirmation = () => {
    if (rowDisabled || Boolean(op?.blocked || op?.busy)) return;
    setPendingDelete({ identity, userId: member.userId, revision: member.metadataRevision, action: 'member-delete', warning: 'Удалить членство в кампании? Доступы к персонажам автоматически не удаляются.' });
  };
  const confirmDelete = () => {
    const target = pendingDelete;
    const currentMember = access.members.find(item => item.userId === member.userId);
    const currentOperation = access.operationForMember(member.userId);
    if (
      !target
      || !mountedRef.current
      || target.action !== 'member-delete'
      || target.identity !== identity
      || target.userId !== member.userId
      || !currentMember
      || String(currentMember.metadataRevision) !== String(target.revision)
      || !access.writable
      || access.isBusy
      || participantsLoading
      || Boolean(currentOperation?.blocked || currentOperation?.busy)
    ) {
      setPendingDelete(undefined);
      return;
    }
    setPendingDelete(undefined);
    void access.removeMember(target.userId, target.revision);
  };
  const errorConflict = isMemberAssignmentsConflict(op?.error);
  return <tr aria-label={`Участник ${name}`}>
    <DataTableCell as="th" scope="row" sizing="content"><span>{visibleProfileName ?? name} ({member.isAdmin ? 'Мастер' : 'Игрок'})</span>
      {errorConflict && <Notification kind="error" eventKey={op?.error}>Нельзя удалить участника: сначала снимите назначения персонажей в его строке.</Notification>}
      {!errorConflict && <OperationRecovery op={op} onRead={() => void access.rereadMember(member.userId)} onRetry={() => void access.retryOperation(access.memberOperationKey(member.userId))} onDiscard={() => access.discardOperation(access.memberOperationKey(member.userId))} readLabel={`Перечитать участника ${name}`} disabled={!access.writable || access.isBusy} />}
    </DataTableCell>
    <DataTableCell><List className={styles.assignmentList} layout="vertical" gap="small" stretch>
       {assignments.map(entry => <AssignmentLine key={entry.character.id} entry={entry} userName={name} userId={member.userId} campaignId={campaignId} sessionKey={sessionKey} access={access} participantsLoading={participantsLoading} />)}
       <Button type="button" size="small" variant="secondary" disabled={rowDisabled} onClick={() => onAssign(member, name)}>Назначить персонажа</Button>
      {assignments.length === 0 && charactersComplete && <span>Персонажи не назначены.</span>}
    </List></DataTableCell>
    <DataTableCell sizing="control"><DataTableActions>
      <DropdownMenu buttonTitle={`Действия участника ${name}`} disabled={rowDisabled || Boolean(op?.blocked || op?.busy)} items={[
        { label: member.isAdmin ? 'Сделать игроком' : 'Сделать мастером', onClick: () => void access.setMemberRole(member.userId, !member.isAdmin) },
        { label: 'Удалить из кампании', onClick: openDeleteConfirmation, variant: 'danger', separatorBefore: true },
      ]} />
    </DataTableActions></DataTableCell>
    <ConfirmationDialog
      isOpen={Boolean(pendingDelete && pendingDelete.identity === identity)}
      decisionIdentity={pendingDelete}
      title={`Удалить членство участника «${name}»?`}
      confirmLabel="Удалить участника"
      onConfirm={confirmDelete}
      onCancel={() => setPendingDelete(undefined)}
    >
      {pendingDelete?.warning ?? ''}
    </ConfirmationDialog>
  </tr>;
};

const PendingAdd: React.FC<{ op: MemberOperation; access: ReturnType<typeof useMembersAccess>; memberName?: string; characterName?: string }> = ({ op, access, memberName, characterName }) => {
  if (op.busy) return null;
  const memberAdd = op.kind === 'member-add';
  const title = memberAdd ? 'Добавление участника' : 'Добавление назначения';
  const description = memberAdd ? 'Результат добавления участника не подтверждён.' : 'Результат добавления назначения не подтверждён.';
  const key = memberAdd ? access.memberAddOperationKey(op.userId) : access.assignmentAddOperationKey(op.characterId ?? '', op.userId);
  const retry = () => void access.retryOperation(key);
  const reread = () => memberAdd ? void access.rereadMember(op.userId) : op.characterId ? void access.rereadAssignment(op.characterId, op.userId) : undefined;
  return <Panel className={styles.pendingAdd} density="compact" title={title} headingLevel={3}>
    <p>{memberName ?? 'Участник'}{!memberAdd && ` — ${characterName ?? 'персонаж'}`}</p>
    {op.blocked ? <><Notification kind="warning" eventKey={key}>{description}</Notification>{Boolean(op.error) && <ApiError error={op.error} />}<Button type="button" variant="secondary" onClick={reread} disabled={!access.writable || access.isBusy}>{memberAdd ? 'Проверить добавление участника' : 'Проверить добавление назначения'}</Button></> : <>{Boolean(op.error) && <ApiError error={op.error} />}<ActionRow><Button type="button" variant="secondary" onClick={retry} disabled={!access.writable || access.isBusy}>Повторить</Button><Button type="button" variant="secondary" onClick={() => access.discardOperation(key)} disabled={access.isBusy}>Отказаться</Button></ActionRow></>}
  </Panel>;
};

const AssignmentDialog: React.FC<{ campaignId: number; sessionKey: string; member: Member; memberName: string; openingKey: string; isOpen: boolean; access: ReturnType<typeof useMembersAccess>; onClose: () => void; participantsLoading: boolean }> = ({ campaignId, sessionKey, member, memberName, openingKey, isOpen, access, onClose, participantsLoading }) => {
  const selectId = useId();
  const [characterId, setCharacterId] = useState('');
  const [canWrite, setCanWrite] = useState(false);
  const mounted = useRef(false);
  const activeRef = useRef({ isOpen, memberId: member.userId, openingKey });
  activeRef.current = { isOpen, memberId: member.userId, openingKey };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const assignedIds = new Set(access.characters.filter(entry => entry.assignments.some(row => row.userId === member.userId)).map(entry => entry.character.id));
  const currentMemberPresent = access.members.some(item => item.userId === member.userId);
  const available = access.characters.filter(entry => !access.charsError && !entry.loading && !entry.error && !entry.unavailable && entry.permissions?.canManageAccess && !assignedIds.has(entry.character.id));
  const selected = access.characters.find(entry => entry.character.id === characterId);
  const addOp = access.pendingAssignmentAdds.find(([, op]) => op.userId === member.userId && op.characterId === characterId)?.[1];
  const pendingAssignmentBlocked = access.pendingAssignmentAdds.some(([, op]) => op.blocked);
  const isCurrent = () => activeRef.current.isOpen
    && activeRef.current.memberId === member.userId
    && activeRef.current.openingKey === openingKey;
  const requestExit = async (_reason: CampaignPageExitReason): Promise<CampaignPageExitResult> => {
    if (!isCurrent() || access.isBusy) return 'stayed';
    onClose();
    return 'left';
  };
  const submit = async () => {
    if (!currentMemberPresent || assignedIds.has(characterId)) return;
    const originalMemberId = member.userId;
    const originalCharacterId = characterId;
    const result = await access.addAssignment(originalCharacterId, originalMemberId, canWrite);
    if (result && mounted.current && isCurrent() && activeRef.current.memberId === originalMemberId) onClose();
  };
  const state = { member, memberName, participantsLoading, busy: access.isBusy, access, assignedIds, currentMemberPresent, available, selected, addOp, pendingAssignmentBlocked, characterId, canWrite };
  const commands = { requestExit, submit, setCharacterId, setCanWrite };
  const page = {
    descriptor: { key: JSON.stringify([sessionKey, campaignId, member.userId]), title: `Назначить персонажа ${memberName}` },
    state,
    commands,
    requestExit,
    isCurrent,
    resultless: true as const,
    bindBody: ({ state: { member, memberName, participantsLoading, busy, access, assignedIds, currentMemberPresent, available, selected, addOp, pendingAssignmentBlocked, characterId, canWrite }, commands: { requestExit, submit, setCharacterId, setCanWrite } }) => <>
    {access.pendingAssignmentAdds.map(([key, op]) => <PendingAdd key={key} op={op} access={access} memberName={op.userId === member.userId ? memberName : 'Участник'} characterName={access.characters.find(entry => entry.character.id === op.characterId)?.character.name} />)}
    <Field label="Персонаж" htmlFor={selectId} getError={() => characterId && assignedIds.has(characterId) ? 'Участнику уже назначен этот персонаж.' : undefined}>
      {({ id, 'aria-describedby': describedBy, 'aria-invalid': invalid }) => <Select variant="single-line" id={id} aria-describedby={describedBy} aria-invalid={invalid} value={characterId} disabled={busy || Boolean(addOp?.blocked)} onChange={event => setCharacterId(event.target.value)}>
        <option value="">Выберите персонажа</option>{available.map(entry => <option key={entry.character.id} value={entry.character.id}>{entry.character.name}</option>)}
      </Select>}
    </Field>
    <Field label="Уровень доступа" htmlFor={`${selectId}-level`}>
      <Select variant="single-line" id={`${selectId}-level`} value={canWrite ? 'write' : 'read'} disabled={busy || Boolean(addOp?.blocked)} onChange={event => setCanWrite(event.target.value === 'write')}>
        <option value="read">Просмотр</option><option value="write">Редактирование</option>
      </Select>
    </Field>
    {!currentMemberPresent && <p role="alert">Участник больше не состоит в кампании.</p>}
    <ActionRow className={styles.dialogActions}>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => { void requestExit('cancel'); }}>Отмена</Button>
      <Button type="button" disabled={participantsLoading || !currentMemberPresent || !characterId || assignedIds.has(characterId) || !selected || selected.loading || Boolean(access.charsError || selected.error || selected.unavailable) || !selected.permissions?.canManageAccess || !access.writable || busy || pendingAssignmentBlocked || access.pendingAssignmentAdds.length > 0 || Boolean(addOp?.blocked)} onClick={() => void submit()}>Назначить</Button>
    </ActionRow>
    </>,
  } satisfies Omit<ResultlessCampaignPage<typeof state, typeof commands>, 'instance'>;
  return <CampaignModalPage page={page} isOpen={isOpen} openingKey={`${sessionKey}:${campaignId}:${member.userId}:${openingKey}`} dismissDisabled={access.isBusy} title={`Назначить персонажа ${memberName}`} />;
};

const MembersPage: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { api, sessionKey } = useWorkspace();
  const access = useMembersAccess(campaignId);
  const [nickname, setNickname] = useState('');
  const [searchResults, setSearchResults] = useState<User[] | undefined>();
  const [searchError, setSearchError] = useState<unknown>();
  const [searching, setSearching] = useState(false);
  const [dialogMember, setDialogMember] = useState<{ member: Member; name: string; openingKey: string }>();
  const [profileStates, setProfileStates] = useState<Record<number, { loading: boolean; failed: boolean }>>({});
  const [profileRetryVersion, setProfileRetryVersion] = useState(0);
  const profileStatesRef = useRef(profileStates);
  profileStatesRef.current = profileStates;
  const searchSequence = useRef(0);
  const mounted = useRef(false);
  const writableRef = useRef(access.writable);
  writableRef.current = access.writable;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; searchSequence.current += 1; }; }, []);
  const updateProfileState = useCallback((userId: number, next?: { loading: boolean; failed: boolean }) => {
    const current = profileStatesRef.current;
    if (!next) {
      if (!(userId in current)) return;
      const updated = Object.fromEntries(Object.entries(current).filter(([key]) => Number(key) !== userId));
      profileStatesRef.current = updated;
      setProfileStates(updated);
      return;
    }
    const previous = current[userId];
    if (previous?.loading === next.loading && previous.failed === next.failed) return;
    const updated = { ...current, [userId]: next };
    profileStatesRef.current = updated;
    setProfileStates(updated);
  }, []);
  const search = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!access.writable || access.isBusy) return;
    const sequence = ++searchSequence.current;
    setSearching(true); setSearchResults(undefined); setSearchError(undefined);
    try {
      const result = await api.searchUsers(nickname);
      if (mounted.current && writableRef.current && sequence === searchSequence.current) setSearchResults(result.filter(user => int32UserId(user.id)));
    } catch (error) {
      if (mounted.current && writableRef.current && sequence === searchSequence.current) setSearchError(error);
    } finally { if (mounted.current && sequence === searchSequence.current) setSearching(false); }
  };
  const memberIds = new Set(access.members.map(item => item.userId));
  const charactersComplete = !access.charsLoading && !access.charsError && access.characters.every(entry => !entry.loading && !entry.error && !entry.unavailable && entry.permissions?.canManageAccess);
  const profilesLoading = access.listLoading || access.members.some(member => profileStates[member.userId]?.loading ?? true);
  const assignmentsLoading = access.charsLoading || access.characters.some(entry => entry.loading);
  const participantsLoading = profilesLoading || assignmentsLoading;
  const profilesFailed = access.members.some(member => profileStates[member.userId]?.failed);
  const openAssignment = (member: Member, name: string) => setDialogMember({ member, name, openingKey: crypto.randomUUID() });
  const closeAssignment = () => setDialogMember(undefined);
  const pendingMemberAdds = access.pendingMemberAdds;
  const pendingAssignmentAdds = access.pendingAssignmentAdds;
  const processing = access.displayAllowed && (participantsLoading || access.isBusy || searching || !access.writable);
  const assignmentErrors = Boolean(access.charsError || access.characters.some(entry => Boolean(entry.error || entry.unavailable)));
  const sectionReadErrorsSettled = access.displayAllowed && !participantsLoading && !processing;
  return <section className={styles.page} aria-busy={participantsLoading || access.isBusy || searching || undefined}>
    {access.feedback ? <Notification kind={access.feedback.kind} eventKey={String(access.feedback.event)}>{access.feedback.message}</Notification> : null}
    {sectionReadErrorsSettled && (assignmentErrors || profilesFailed) && <Notification kind="warning" eventKey={`members-section-read:${sessionKey}:${campaignId}`}>{assignmentErrors && profilesFailed ? 'Не все данные списка участников доступны.' : assignmentErrors ? 'Не все назначения доступны.' : 'Не все профили доступны.'}</Notification>}
    {!access.displayAllowed && <p>Список членства доступен только управляющим доступом.</p>}
    {access.displayAllowed && <>
      <section aria-label="Добавить участника" aria-busy={searching || undefined}>
        <form className={styles.searchForm} aria-busy={searching || undefined} onSubmit={event => void search(event)}>
          <CampaignSearchToolbar
            search={{
              searchTerm: nickname,
              onSearchChange: value => { setNickname(value); searchSequence.current += 1; setSearching(false); setSearchResults(undefined); setSearchError(undefined); },
              disabled: !access.writable || access.isBusy,
              'aria-label': 'Поиск по никнейму',
            }}
            actions={<IconButton icon="search" title="Найти" ariaLabel="Найти" size="small" variant="secondary" disabled={!access.writable || access.isBusy || searching} busy={searching} onClick={() => void search()} />}
          />
        </form>
        {Boolean(searchError) && <ApiError error={searchError} />}
        {searchResults && searchResults.length === 0 && <p>Ничего не найдено.</p>}
        {searchResults && searchResults.length > 0 && <List className={styles.searchResults} layout="vertical" gap="small" stretch aria-label="Результаты поиска участников">
          {searchResults.map(user => {
            const alreadyMember = memberIds.has(user.id);
            const name = userLabel(user);
            return <Panel key={user.id} density="compact" className={styles.searchResult}>
              <div className={styles.searchCardContent}>
                <span>{name}</span>
              {!alreadyMember && <IconButton icon="add" title={`Добавить участника ${userName(user)}`} ariaLabel={`Добавить участника ${userName(user)}`} disabled={participantsLoading || !access.writable || access.isBusy || pendingMemberAdds.length > 0} onClick={() => void access.addMember(user.id)} />}
                {alreadyMember && <span>Уже в кампании</span>}
              </div>
            </Panel>;
          })}
        </List>}
      </section>
      {pendingMemberAdds.map(([key, op]) => <PendingAdd key={key} op={op} access={access} memberName={searchResults?.find(user => user.id === op.userId) ? userName(searchResults.find(user => user.id === op.userId)) : undefined} />)}
      {pendingAssignmentAdds.length > 0 && !dialogMember && pendingAssignmentAdds.map(([key, op]) => <PendingAdd key={key} op={op} access={access} memberName="Участник" characterName={access.characters.find(entry => entry.character.id === op.characterId)?.character.name} />)}
      {Boolean(access.listError) && <ApiError error={access.listError} onRetry={access.reload} />}
      {sectionReadErrorsSettled && assignmentErrors && <Button type="button" variant="secondary" size="small" disabled={!access.writable || access.isBusy} onClick={access.reload}>Повторить загрузку назначений</Button>}
      {sectionReadErrorsSettled && profilesFailed && <Button type="button" variant="secondary" size="small" disabled={!access.writable || access.isBusy} onClick={() => setProfileRetryVersion(version => version + 1)}>Повторить загрузку профилей</Button>}
      {!access.listLoading && !access.listError && access.members.length === 0 && <p>Участников нет.</p>}
      <DataTable aria-label="Участники кампании" aria-busy={participantsLoading || access.isBusy || undefined}>
        <thead><tr><DataTableCell as="th" scope="col" sizing="content">Участник</DataTableCell><DataTableCell as="th" scope="col">Персонажи</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
        <tbody>{access.members.map(member => <MemberRow key={`${campaignId}:${member.userId}`} member={member} campaignId={campaignId} sessionKey={sessionKey} access={access} onAssign={openAssignment} charactersComplete={charactersComplete} participantsLoading={participantsLoading} onProfileState={updateProfileState} profileRetryVersion={profileRetryVersion} />)}</tbody>
      </DataTable>
       {dialogMember && <AssignmentDialog campaignId={campaignId} sessionKey={sessionKey} member={dialogMember.member} memberName={dialogMember.name} openingKey={dialogMember.openingKey} isOpen access={access} onClose={closeAssignment} participantsLoading={participantsLoading} />}
    </>}
  </section>;
};

const Members: React.FC = () => {
  const { groupId = '' } = useParams();
  return <MembersPageRoute campaignId={Number(groupId)} />;
};

export const MembersPageRoute: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { sessionKey } = useWorkspace();
  return <MembersPage key={`${sessionKey}:${campaignId}`} campaignId={campaignId} />;
};

export default Members;
