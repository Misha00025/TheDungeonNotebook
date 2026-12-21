import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ActionRow, Button, Checkbox, DataTable, DataTableCell, Field, FieldFeedback, IconButton, Input, ModalPortal, Notification, Panel, Select, StatePanel,
} from '@tdn/shared';
import {
  personalAccessTokensApi, permissions, PersonalAccessTokenApiError,
} from '../services/personalAccessTokens';
import type { CampaignOption, CreatedPersonalAccessToken, Permission, PersonalAccessToken } from '../services/personalAccessTokens';

type Scope = 'one' | 'all';
const permissionKeys = permissions.map(item => item.key);
const failureIsUnknown = (error: unknown) => !(error instanceof PersonalAccessTokenApiError) || error.status >= 500;
const failureText = (error: unknown) => error instanceof PersonalAccessTokenApiError && error.status < 500
  ? 'Запрос не выполнен. Проверьте данные и попробуйте снова.'
  : 'Результат операции неизвестен. Перечитайте список перед следующими действиями.';

const dateText = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
};

const PersonalAccessTokens: React.FC = () => {
  const [tokens, setTokens] = useState<PersonalAccessToken[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  const [campaignsError, setCampaignsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<PersonalAccessToken>();
  const [revoking, setRevoking] = useState<PersonalAccessToken>();
  const [secret, setSecret] = useState<CreatedPersonalAccessToken>();
  const [busy, setBusy] = useState(false);
  const [blockedCreate, setBlockedCreate] = useState(false);
  const [notice, setNotice] = useState<{ text: string; kind: 'success' | 'error'; key: number }>();
  const [noticeKey, setNoticeKey] = useState(0);
  const editingId = useRef(editing?.id);
  const revokingId = useRef(revoking?.id);
  editingId.current = editing?.id;
  revokingId.current = revoking?.id;

  const loadTokens = async () => {
    setLoading(true);
    try {
      const current = await personalAccessTokensApi.list();
      setTokens(current);
      setListError(false);
      return current;
    } catch {
      setListError(true);
      return null;
    }
    finally { setLoading(false); }
  };
  const loadCampaigns = async () => {
    setCampaignsLoading(true);
    try { setCampaigns(await personalAccessTokensApi.campaigns()); setCampaignsError(false); }
    catch { setCampaignsError(true); }
    finally { setCampaignsLoading(false); }
  };
  useEffect(() => { void loadTokens(); void loadCampaigns(); }, []);
  const feedback = (text: string, kind: 'success' | 'error') => {
    const key = noticeKey + 1;
    setNoticeKey(key);
    setNotice({ text, kind, key });
  };

  const closeCreate = () => {
    if (busy) return;
    if (blockedCreate) {
      setCreateOpen(false);
      setBlockedCreate(false);
      void loadTokens();
      return;
    }
    setCreateOpen(false);
  };
  const created = (value: CreatedPersonalAccessToken) => {
    setSecret(value);
    setCreateOpen(false);
    void loadTokens();
  };
  const rereadEditing = async () => {
    if (!editing || loading) return;
    const current = await loadTokens();
    if (!current || editingId.current !== editing.id) return;
    const refreshed = current.find(token => token.id === editing.id);
    if (!refreshed) {
      setEditing(undefined);
      feedback('Токен не найден в перечитанном списке. Черновик разрешений закрыт.', 'error');
      return;
    }
    setEditing(refreshed);
    feedback('Список перечитан. Черновик разрешений сохранён; проверьте его перед явным сохранением.', 'success');
  };
  const rereadRevoking = async () => {
    if (!revoking || loading) return;
    const current = await loadTokens();
    if (!current || revokingId.current !== revoking.id) return;
    const refreshed = current.find(token => token.id === revoking.id);
    if (!refreshed) {
      setRevoking(undefined);
      feedback('Токен отсутствует в перечитанном списке и считается уже отозванным.', 'success');
      return;
    }
    setRevoking(refreshed);
    feedback('Список перечитан. Токен всё ещё существует; подтвердите отзыв заново.', 'success');
  };
  const savePermissions = async (item: PersonalAccessToken, next: Permission[]) => {
    if (busy) return;
    setBusy(true);
    try {
      await personalAccessTokensApi.update(item.id, next);
      setEditing(undefined);
      setTokens(current => current.map(token => token.id === item.id ? { ...token, permissions: next } : token));
      feedback('Разрешения токена обновлены.', 'success');
    } catch (error) {
      if (failureIsUnknown(error)) setListError(true);
      feedback(failureText(error), 'error');
    } finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!revoking || busy) return;
    setBusy(true);
    try {
      await personalAccessTokensApi.revoke(revoking.id);
      setTokens(current => current.filter(token => token.id !== revoking.id));
      setRevoking(undefined);
      feedback('Токен отозван.', 'success');
      void loadTokens();
    } catch (error) {
      if (failureIsUnknown(error)) setListError(true);
      feedback(failureText(error), 'error');
    } finally { setBusy(false); }
  };

  return <section aria-label="Персональные токены доступа">
    {notice && <Notification kind={notice.kind} eventKey={String(notice.key)}>{notice.text}</Notification>}
    <Panel title="Персональные токены доступа" description="Токены позволяют приложениям обращаться к вашему аккаунту с выбранными разрешениями." actions={<Button type="button" disabled={busy || Boolean(editing) || Boolean(revoking) || Boolean(secret) || createOpen} onClick={() => { setBlockedCreate(false); setCreateOpen(true); }}>Создать токен</Button>}>
      {campaignsError && <StatePanel kind="error" title="Не удалось загрузить кампании" actions={<Button type="button" variant="secondary" onClick={() => void loadCampaigns()}>Повторить</Button>}>Можно выбрать все доступные кампании, не задавая одну конкретную.</StatePanel>}
      {listError && <StatePanel kind="error" title="Не удалось загрузить токены" actions={<Button type="button" variant="secondary" onClick={() => void loadTokens()}>Перечитать список</Button>}>Если результат записи неизвестен, проверьте список перед повторным действием.</StatePanel>}
      {loading ? <StatePanel kind="loading" title="Загрузка токенов">Загрузка…</StatePanel> : !listError && tokens.length === 0 ? <StatePanel kind="empty" title="Токенов пока нет">Создайте токен, чтобы предоставить приложению ограниченный доступ.</StatePanel> : null}
      {!loading && tokens.length > 0 && <DataTable aria-label="Персональные токены доступа">
        <thead><tr><DataTableCell as="th" scope="col">Название</DataTableCell><DataTableCell as="th" scope="col">Создан</DataTableCell><DataTableCell as="th" scope="col">Кампании</DataTableCell><DataTableCell as="th" scope="col" sizing="control">Действия</DataTableCell></tr></thead>
        <tbody>{tokens.map(token => <tr key={token.id}>
          <DataTableCell as="th" scope="row">{token.name}</DataTableCell>
          <DataTableCell>{dateText(token.createdAt)}</DataTableCell>
          <DataTableCell>{token.campaignId === null ? 'Все доступные кампании' : campaigns.find(item => item.id === token.campaignId)?.name ?? 'Выбранная кампания'}</DataTableCell>
          <DataTableCell sizing="control"><ActionRow>
            <IconButton icon="edit" variant="secondary" size="small" title={`Изменить разрешения токена ${token.name}`} ariaLabel={`Изменить разрешения токена ${token.name}`} disabled={busy || listError} onClick={() => setEditing(token)} />
            <IconButton icon="delete" variant="danger" size="small" title={`Отозвать токен ${token.name}`} ariaLabel={`Отозвать токен ${token.name}`} disabled={busy || listError} onClick={() => setRevoking(token)} />
          </ActionRow></DataTableCell>
        </tr>)}</tbody>
      </DataTable>}
    </Panel>

    {createOpen && <TokenForm campaigns={campaigns} campaignsLoading={campaignsLoading} campaignsError={campaignsError} busy={busy} blocked={blockedCreate} onBlocked={() => setBlockedCreate(true)} onCreated={created} onClose={closeCreate} />}
    {editing && <PermissionEditor
      item={editing}
      busy={busy}
      blocked={listError}
      rereading={loading}
      onReread={() => void rereadEditing()}
      onSave={next => void savePermissions(editing, next)}
      onClose={() => { if (!busy) setEditing(undefined); }}
    />}
    {revoking && <ModalPortal isOpen title="Отозвать токен?" dismissDisabled={busy} onClose={() => { if (!busy) setRevoking(undefined); }}>
      <p>Токен «{revoking.name}» будет отозван без возможности восстановления. Приложения, использующие его, потеряют доступ.</p>
      {listError && <StatePanel kind="error" title="Сначала перечитайте список">Результат предыдущего действия неизвестен. Перечитывание не повторяет отзыв.</StatePanel>}
      {listError && <Button type="button" variant="secondary" disabled={loading || busy} onClick={() => void rereadRevoking()}>Перечитать список</Button>}
      <ActionRow><Button type="button" variant="danger" disabled={listError} busy={busy} onClick={() => void revoke()}>Отозвать токен</Button><Button type="button" variant="secondary" disabled={busy} onClick={() => setRevoking(undefined)}>Отмена</Button></ActionRow>
    </ModalPortal>}
    {secret && <ModalPortal isOpen title="Сохраните токен" dismissDisabled={busy} onClose={() => setSecret(undefined)}>
      <p>Секрет показывается только сейчас. Скопируйте и сохраните его в безопасном месте.</p>
      <Input variant="single-line" aria-label="Секрет токена" readOnly value={secret.token} onFocus={event => event.currentTarget.select()} />
      <ActionRow>
        <Button type="button" onClick={() => {
          try {
            if (!navigator.clipboard?.writeText) throw new Error();
            void navigator.clipboard.writeText(secret.token).catch(() => feedback('Не удалось скопировать токен. Выделите и скопируйте его вручную.', 'error'));
          } catch {
            feedback('Не удалось скопировать токен. Выделите и скопируйте его вручную.', 'error');
          }
        }}>Копировать</Button>
        <Button type="button" variant="secondary" onClick={() => setSecret(undefined)}>Я сохранил токен</Button>
      </ActionRow>
    </ModalPortal>}
  </section>;
};

const PermissionChoices: React.FC<{
  value: Permission[];
  disabled: boolean;
  showValidationErrors?: boolean;
  firstCheckboxRef?: React.Ref<HTMLInputElement>;
  onChange: (value: Permission[]) => void;
}> = ({ value, disabled, showValidationErrors = false, firstCheckboxRef, onChange }) => {
  const idPrefix = useId();
  const groupNames = {
    characters: <>Персонажи<small>Герои, характеристики и инвентарь; без назначений доступа</small></>,
    world: <>Мир<small>Изменения могут публиковать материалы</small></>,
    system: <>Система<small>Шаблоны, формулы, отображения и правила; изменения правил включают публикацию</small></>,
    catalog: <>Каталог<small>Определения предметов и навыков, атрибуты и группы; без записей персонажа. Изменение заменяет схему и группы целиком, удаление определения удаляет связанные назначения</small></>,
  } as const;
  const operations = ['read', 'create', 'update', 'delete'] as const;
  const operationNames = { read: 'Чтение', create: 'Создание', update: 'Изменение', delete: 'Удаление' } as const;
  return <>
    <ActionRow><Button type="button" size="small" variant="secondary" disabled={disabled} onClick={() => onChange([...permissionKeys])}>Выбрать все разрешения</Button><Button type="button" size="small" variant="secondary" disabled={disabled} onClick={() => onChange([])}>Снять выбор</Button></ActionRow>
    <DataTable aria-label="Разрешения токена">
      <thead><tr><DataTableCell as="th" scope="col">Данные</DataTableCell>{operations.map(op => <DataTableCell key={op} as="th" scope="col">{operationNames[op]}</DataTableCell>)}</tr></thead>
      <tbody>{(Object.keys(groupNames) as (keyof typeof groupNames)[]).map(group => <tr key={group}>
        <DataTableCell as="th" scope="row">{groupNames[group]}</DataTableCell>
        {operations.map(op => {
          const permission = `${group}.${op}` as Permission;
          const id = `${idPrefix}-permission-${group}-${op}`;
          return <DataTableCell key={op}><FieldFeedback getError={() => showValidationErrors && group === 'characters' && op === 'read' && value.length === 0 ? 'Выберите хотя бы одно разрешение.' : undefined}>
            {props => <Checkbox ref={group === 'characters' && op === 'read' ? firstCheckboxRef : undefined} id={id} aria-label={`${group === 'catalog' ? 'Каталог' : group === 'system' ? 'Система' : group === 'world' ? 'Мир' : 'Персонажи'}: ${operationNames[op].toLowerCase()}`} checked={value.includes(permission)} disabled={disabled} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} onChange={event => onChange(event.target.checked ? [...value, permission] : value.filter(item => item !== permission))} />}
          </FieldFeedback></DataTableCell>;
        })}
      </tr>)}</tbody>
    </DataTable>
  </>;
};

const PermissionEditor: React.FC<{
  item: PersonalAccessToken;
  busy: boolean;
  blocked: boolean;
  rereading: boolean;
  onReread: () => void;
  onSave: (value: Permission[]) => void;
  onClose: () => void;
}> = ({ item, busy, blocked, rereading, onReread, onSave, onClose }) => {
  const [value, setValue] = useState<Permission[]>(item.permissions as Permission[]);
  return <ModalPortal isOpen title={`Разрешения: ${item.name}`} dismissDisabled={busy} onClose={onClose} footer={<ActionRow><Button type="button" disabled={busy || blocked || value.length === 0} busy={busy} onClick={() => onSave(value)}>Сохранить</Button><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Отмена</Button></ActionRow>}>
    <p>Название и область кампаний изменить нельзя.</p>
    <PermissionChoices value={value} disabled={busy} onChange={setValue} />
    {blocked && <StatePanel kind="error" title="Нужно сверить токен">Результат изменения неизвестен. Черновик сохранён локально; перечитайте список перед следующим сохранением.</StatePanel>}
    {blocked && <Button type="button" variant="secondary" disabled={rereading || busy} onClick={onReread}>Перечитать список</Button>}
  </ModalPortal>;
};

const TokenForm: React.FC<{
  campaigns: CampaignOption[]; campaignsLoading: boolean; campaignsError: boolean; busy: boolean; blocked: boolean;
  onBlocked: () => void; onCreated: (value: CreatedPersonalAccessToken) => void; onClose: () => void;
}> = ({ campaigns, campaignsLoading, campaignsError, busy, blocked, onBlocked, onCreated, onClose }) => {
  const [name, setName] = useState('');
  const [scope, setScope] = useState<Scope>('one');
  const [campaignId, setCampaignId] = useState('');
  const [value, setValue] = useState<Permission[]>([]);
  const [error, setError] = useState<{ text: string; event: number }>();
  const [showValidationErrors, setShowValidationErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const errorEvent = useRef(0);
  const nameRef = useRef<HTMLInputElement>(null);
  const campaignRef = useRef<HTMLSelectElement>(null);
  const permissionRef = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const scopeId = useId();
  const campaignIdField = useId();
  const formId = useId();
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || submitting || blocked) return;
    setShowValidationErrors(true);
    if (!name.trim() || (scope === 'one' && !campaignId) || value.length === 0) {
      if (!name.trim()) nameRef.current?.focus();
      else if (scope === 'one' && !campaignId) campaignRef.current?.focus();
      else permissionRef.current?.focus();
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const created = await personalAccessTokensApi.create({ name: name.trim(), campaignId: scope === 'all' ? null : Number(campaignId), permissions: value });
      onCreated(created);
    } catch (failure) {
      setError({ text: failureText(failure), event: ++errorEvent.current });
      if (failureIsUnknown(failure)) onBlocked();
    } finally {
      setSubmitting(false);
    }
  };
  return <ModalPortal isOpen title="Создать персональный токен" dismissDisabled={busy || submitting} onClose={onClose} footer={<ActionRow><Button form={formId} type="submit" disabled={busy || submitting || blocked || (scope === 'one' && (campaignsLoading || campaignsError || campaigns.length === 0))} busy={busy || submitting}>Выпустить токен</Button><Button type="button" variant="secondary" disabled={busy || submitting} onClick={onClose}>{blocked ? 'Закрыть и перечитать список' : 'Отмена'}</Button></ActionRow>}>
    <form id={formId} onSubmit={event => void submit(event)}>
      {blocked && <StatePanel kind="error" title="Результат выпуска неизвестен">Не повторяйте создание: токен мог быть выпущен. Закройте окно и перечитайте список; если найденный токен не нужен, отзовите его. Секрет неизвестен и повторно показан не будет.</StatePanel>}
      <Field label="Название" htmlFor={nameId} getError={() => showValidationErrors && !name.trim() ? 'Введите название токена.' : undefined}>
        {props => <Input ref={nameRef} variant="single-line" id={nameId} value={name} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={busy || submitting || blocked} onChange={event => setName(event.target.value)} />}
      </Field>
      <Field label="Область кампаний" htmlFor={scopeId}>
        <Select variant="single-line" id={scopeId} value={scope} disabled={busy || submitting || blocked} onChange={event => setScope(event.target.value as Scope)}>
          <option value="one">Одна кампания</option><option value="all">Все доступные кампании</option>
        </Select>
      </Field>
      {scope === 'one' && <Field label="Кампания" htmlFor={campaignIdField} getError={() => showValidationErrors && !campaignId && !campaignsLoading && !campaignsError && campaigns.length > 0 ? 'Выберите кампанию.' : undefined}>
        {props => <Select ref={campaignRef} variant="single-line" id={campaignIdField} value={campaignId} aria-describedby={props['aria-describedby']} aria-invalid={props['aria-invalid']} disabled={busy || submitting || blocked || campaignsLoading || campaignsError || campaigns.length === 0} onChange={event => setCampaignId(event.target.value)}>
          <option value="">Выберите кампанию</option>{campaigns.map(campaign => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
        </Select>}
      </Field>}
      {campaignsLoading && scope === 'one' && <StatePanel kind="loading">Загрузка кампаний…</StatePanel>}
      {campaignsError && scope === 'one' && <StatePanel kind="error" title="Список кампаний недоступен">Повторите загрузку кампаний в секции профиля.</StatePanel>}
      {!campaignsLoading && !campaignsError && campaigns.length === 0 && scope === 'one' && <p>Доступных кампаний нет. Можно выбрать все доступные кампании.</p>}
      {scope === 'all' && <p>Доступны все ваши текущие и будущие доступные кампании.</p>}
      <PermissionChoices value={value} disabled={busy || submitting || blocked} showValidationErrors={showValidationErrors} firstCheckboxRef={permissionRef} onChange={setValue} />
      {error && <Notification kind="error" eventKey={`token-create:${error.event}`}>{error.text}</Notification>}
    </form>
  </ModalPortal>;
};

export default PersonalAccessTokens;
