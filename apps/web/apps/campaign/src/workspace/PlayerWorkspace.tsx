import React from 'react';
import { StatePanel } from '@tdn/shared';
import { WorkspacePlayerLinkedDetail, WorkspacePlayerSurface, usePlayerLinkedDetails } from './WorkspaceDisplay';
import type { CampaignSection, CampaignSectionId } from './CampaignNavigator';
import styles from './PlayerWorkspace.module.css';
import PlayerReference from './PlayerReference';
import PlayerWorld from './PlayerDiary';
import { BoundPlayerCharacterCatalog, PlayerCharacterCatalogScope } from './PlayerCharacterCatalog';
import { PlayerJournal } from './Journal';
import { useCampaignWorkspace } from './Shell';
import { useWorkspace } from './Workspace';
import { CampaignPageBinding } from './CampaignPageBinding';
import { createCampaignPageInstance } from './CampaignPage';
import type { ResultlessCampaignPage } from './CampaignPage';
import type { WorkspacePageOpen } from './WorkspacePageRequest';

type BoundPlayerSection = 'reference' | 'world' | 'inventory' | 'skills' | 'journal';
const playerSectionTitles: Record<BoundPlayerSection, string> = {
  reference: 'Справочник',
  world: 'Мир',
  inventory: 'Инвентарь',
  skills: 'Навыки',
  journal: 'Задания и обещания',
};

const PlayerSectionPage: React.FC<{
  scope: string;
  section: BoundPlayerSection;
  state: { section: BoundPlayerSection; initialTab?: string; campaignId: number; kind?: 'Item' | 'Skill' };
  show?: WorkspacePageOpen;
}> = ({ scope, section, state, show }) => {
  const [instance] = React.useState(createCampaignPageInstance);
  const page: ResultlessCampaignPage<typeof state, { show?: WorkspacePageOpen }> = {
    descriptor: { key: JSON.stringify([scope, section]), title: playerSectionTitles[section] },
    instance,
    state,
    commands: { show },
    resultless: true,
    bindBody: ({ state, commands }) => {
      switch (state.section) {
        case 'reference': return <section data-player-linked-surface className={styles.reference}><PlayerReference initialTab={state.initialTab === 'items' || state.initialTab === 'skills' ? state.initialTab : 'rules'} /></section>;
        case 'world': return <section data-player-linked-surface className={styles.mainContent}><PlayerWorld initialTab={state.initialTab === 'characters' || state.initialTab === 'locations' || state.initialTab === 'organizations' ? state.initialTab : 'lore'} /></section>;
        case 'inventory':
         case 'skills': return <section className={styles.reference}><div className={styles.characterCatalog}><BoundPlayerCharacterCatalog /></div></section>;
        case 'journal': return <section data-player-linked-surface className={styles.mainContent}><PlayerJournal campaignId={state.campaignId} openPage={commands.show!} /></section>;
      }
    },
  };
  return <CampaignPageBinding page={page} />;
};

export default function PlayerWorkspace({
  sections,
  selectedSection,
  modeSwitcher,
  isMobile,
  onPlayerDetailChange,
  resourceTab,
}: {
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  modeSwitcher: React.ReactNode;
  isMobile: boolean;
  onPlayerDetailChange: (open: boolean) => void;
  resourceTab?: string;
}) {
  const { hasDetail, section, reset, show, setReturnSurface } = usePlayerLinkedDetails();
  const { campaign } = useCampaignWorkspace();
  const { sessionKey } = useWorkspace();
  const playerScope = JSON.stringify([sessionKey, campaign.id, 'player']);
  const detailOpen = hasDetail && section === selectedSection && (selectedSection === 'characters' || selectedSection === 'calendar' || selectedSection === 'world' || selectedSection === 'reference' || selectedSection === 'inventory' || selectedSection === 'skills' || selectedSection === 'journal');
  React.useLayoutEffect(() => reset(selectedSection), [reset, selectedSection]);
  React.useEffect(() => onPlayerDetailChange(detailOpen), [detailOpen, onPlayerDetailChange]);
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main ref={setReturnSurface} tabIndex={-1} className={styles.main}>
          {selectedSection === 'characters' && <section key={selectedSection} className={styles.character} data-player-linked-surface>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'calendar' && <section key={selectedSection} className={styles.character} data-player-linked-surface>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'reference' && <PlayerSectionPage key={`${playerScope}:reference`} scope={playerScope} section="reference" state={{ section: 'reference', campaignId: campaign.id, initialTab: resourceTab }} />}
          {selectedSection === 'world' && <PlayerSectionPage key={`${playerScope}:world`} scope={playerScope} section="world" state={{ section: 'world', campaignId: campaign.id, initialTab: resourceTab }} />}
          {(selectedSection === 'inventory' || selectedSection === 'skills') && <PlayerCharacterCatalogScope kind={selectedSection === 'inventory' ? 'Item' : 'Skill'}>
            <PlayerSectionPage key={`${playerScope}:${selectedSection}`} scope={playerScope} section={selectedSection} state={{ section: selectedSection, campaignId: campaign.id, kind: selectedSection === 'inventory' ? 'Item' : 'Skill' }} />
            {detailOpen && <WorkspacePlayerLinkedDetail isMobile={isMobile} />}
          </PlayerCharacterCatalogScope>}
          {selectedSection === 'journal' && <PlayerSectionPage key={`${playerScope}:journal`} scope={playerScope} section="journal" state={{ section: 'journal', campaignId: campaign.id }} show={show} />}
          {selectedSection !== 'characters' && selectedSection !== 'calendar' && selectedSection !== 'world' && selectedSection !== 'reference' && selectedSection !== 'inventory' && selectedSection !== 'skills' && selectedSection !== 'journal' && (
            <StatePanel kind="empty">
              Раздел «{sections.find(section => section.id === selectedSection)?.label}» пока не реализован.
            </StatePanel>
          )}
          {detailOpen && selectedSection !== 'inventory' && selectedSection !== 'skills' && <WorkspacePlayerLinkedDetail isMobile={isMobile} />}
        </main>
      </div>
  );
}
