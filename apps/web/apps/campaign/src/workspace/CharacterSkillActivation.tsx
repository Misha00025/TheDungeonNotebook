import React, { useEffect, useRef, useState } from 'react';
import { CollectionCardTools } from './CampaignSheetUI';
import { ApiError } from './Feedback';
import { useCharacterCatalog } from './CharacterCatalogContext';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import { useWorkspace } from './Workspace';

type Props = {
  entry: CharacterCatalogEntryEnvelope;
  audience: 'gm' | 'player';
  readOnly?: boolean;
  preview?: boolean;
};

const CharacterSkillActivation: React.FC<Props> = ({ entry, audience, readOnly = false, preview = false }) => {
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
      .then(content => {
        if (active) setSwitchable(content.data.skillActivation?.isSwitchable === true);
      }, error => { if (active) setReadError(error); })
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

  if (!canReadCapability || hiddenPlayerDefinition || preview || switchable === false) return null;
  if (readError) return <ApiError error={readError} />;
  if (loading) return <span role="status">Загрузка действия…</span>;
  if (switchable !== true) return null;
  if (typeof entry.isActive !== 'boolean') return <span role="status">Состояние навыка недоступно.</span>;

  const active = entry.isActive;
  const action = active ? 'Деактивировать' : 'Активировать';
  return <>
    <CollectionCardTools tools={[{
      id: 'activation',
      icon: 'check',
      label: `${action} навык ${entry.definition.name}`,
      pressed: active,
      variant: active ? 'primary' : 'ghost',
      disabled: !catalog.canWrite || catalog.permissionsPending || readOnly,
      busy,
      onClick: () => void activate(),
    }]} />
    {failure && <ApiError error={failure} />}
  </>;
};

export default CharacterSkillActivation;
