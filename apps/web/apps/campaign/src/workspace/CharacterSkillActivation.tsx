import React, { useEffect, useRef, useState } from 'react';
import { CollectionCardTools } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { useCharacterCatalog } from './CharacterCatalogContext';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import { useWorkspace } from './Workspace';
import type { ToggleTool } from '@tdn/shared';

type Props = {
  entry: CharacterCatalogEntryEnvelope;
  audience: 'gm' | 'player';
  readOnly?: boolean;
  preview?: boolean;
};

export function useCharacterSkillActivationViewModel({ entry, audience, readOnly = false, preview = false }: Props) {
  const catalog = useCharacterCatalog();
  const { api } = useWorkspace();
  const [switchable, setSwitchable] = useState<boolean>();
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState<unknown>();
  const [failure, setFailure] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(false);
  const busyRef = useRef(false);
  const hiddenPlayerDefinition = audience === 'player' && entry.definition.isHidden;
  const canReadCapability = entry.definition.kind === 'Skill'
    && catalog.canRead
    && !preview
    && !hiddenPlayerDefinition;

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setSwitchable(undefined);
    setReadError(undefined);
    setLoading(canReadCapability);
    if (!canReadCapability) return () => { active = false; };
    api.getCatalogContent(catalog.campaignId, 'Skill', entry.definition.id)
      .then(content => { if (active) setSwitchable(content.data.skillActivation?.isSwitchable === true); },
        error => { if (active) setReadError(error); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [api, catalog.campaignId, canReadCapability, entry.definition.id]);

  const activate = async () => {
    if (busyRef.current || !catalog.canWrite || catalog.permissionsPending || readOnly || preview || typeof entry.isActive !== 'boolean') return;
    busyRef.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await catalog.runWrite(() => api.setSkillActive(catalog.campaignId, catalog.characterId, {
        command: 'SetSkillActive',
        skillEntryId: entry.record.id,
        active: !entry.isActive,
        expectedContentRevision: entry.localContentRevision,
      }));
      if (!mountedRef.current) return;
      if (result.skillEntryId !== entry.record.id) throw new Error('Skill activation response did not match the requested entry.');
      catalog.upsert({ ...entry, isActive: result.isActive, localContentRevision: result.localContentRevision });
      catalog.onSkillActivationChanged?.();
    } catch (error) {
      if (mountedRef.current) setFailure(error);
    } finally {
      busyRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const toggle: ToggleTool | undefined = canReadCapability && !hiddenPlayerDefinition && !preview
    && switchable === true && typeof entry.isActive === 'boolean'
    ? {
      id: 'activation',
      icon: 'check',
      label: `${entry.isActive ? 'Деактивировать' : 'Активировать'} навык ${entry.definition.name}`,
      pressed: entry.isActive,
      variant: entry.isActive ? 'primary' : 'ghost',
      disabled: !catalog.canWrite || catalog.permissionsPending || readOnly,
      busy,
      onClick: () => { void activate(); },
    }
    : undefined;
  const safeFeedback = !canReadCapability || hiddenPlayerDefinition || preview || switchable === false
    ? undefined
    : readError
      ? { tone: 'error' as const, message: 'Действие навыка недоступно.' }
      : loading
        ? { tone: 'info' as const, message: 'Загрузка действия…' }
        : switchable === true && typeof entry.isActive !== 'boolean'
          ? { tone: 'warning' as const, message: 'Состояние навыка недоступно.' }
          : failure
            ? { tone: 'error' as const, message: 'Не удалось изменить состояние навыка.' }
            : undefined;
  return { toggle, safeFeedback, loading, readError, failure, busy };
}

const CharacterSkillActivation: React.FC<Props> = props => {
  const activation = useCharacterSkillActivationViewModel(props);
  if (activation.readError) return <ApiError error={activation.readError} />;
  if (activation.loading) return <span role="status">Загрузка действия…</span>;
  if (!activation.toggle) {
    if (activation.safeFeedback?.message === 'Состояние навыка недоступно.') return <span role="status">{activation.safeFeedback.message}</span>;
    return null;
  }
  return <>
    <CollectionCardTools tools={[activation.toggle]} />
    {activation.failure && <ApiError error={activation.failure} />}
  </>;
};

export default CharacterSkillActivation;
