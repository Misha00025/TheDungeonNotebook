import React from 'react';
import { List, PageHeader, Panel, StatePanel, Statistic } from '@tdn/shared';
import { useWorkspace } from './Workspace';
import { useResource } from './hooks';
import { useCampaignWorkspace } from './Shell';
import { CharactersPage } from './Characters';
import GMOverviewRoster from './GMOverviewRoster';
import { ApiError } from './Feedback';
import type { WorkspacePageOpen } from './WorkspacePageRequest';

const CampaignOverview: React.FC<{ openPage?: WorkspacePageOpen }> = ({ openPage }) => {
  const { api, sessionKey } = useWorkspace();
  const { campaign, mode } = useCampaignWorkspace();
  const characters = useResource(`${sessionKey}:${campaign.id}:overview-characters`, () => api.listCharacters(campaign.id));

  return <section><List layout="vertical" stretch>
    <PageHeader title="Обзор кампании" headingLevel={2} />
    {characters.data !== undefined
      ? <Statistic label="Персонажей в кампании" value={characters.data.length} busy={characters.loading} />
      : characters.loading ? <StatePanel kind="loading">Загрузка персонажей…</StatePanel> : null}
    {Boolean(characters.error) && <ApiError error={characters.error} onRetry={characters.reload} />}
    {mode === 'gm'
      ? characters.data !== undefined && <Panel title="Кто управляет персонажами" headingLevel={3}>
        {characters.data.length
          ? <GMOverviewRoster campaignId={campaign.id} characters={characters.data} resourceKey={`${sessionKey}:${campaign.id}:overview-roster`} openPage={openPage} />
          : <p>В кампании пока нет персонажей.</p>}
      </Panel>
      : <Panel title="Персонажи кампании" headingLevel={3}><CharactersPage campaignId={campaign.id} compact onOpenCharacter={(characterId, title) => openPage?.({ type: 'character', characterId, title })} /></Panel>}
  </List></section>;
};

export default CampaignOverview;
