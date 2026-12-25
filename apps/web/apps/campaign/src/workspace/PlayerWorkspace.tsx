import React from 'react';
import { StatePanel } from '@tdn/shared';
import { WorkspacePlayerLinkedDetail, WorkspacePlayerSurface, usePlayerLinkedDetails } from './WorkspaceDisplay';
import type { CampaignSection, CampaignSectionId } from './CampaignNavigator';
import styles from './PlayerWorkspace.module.css';
import PlayerReference from './PlayerReference';
import PlayerWorld from './PlayerDiary';
import PlayerCharacterCatalog from './PlayerCharacterCatalog';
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
  body: React.ReactNode;
  openPage: WorkspacePageOpen;
}> = ({ scope, section, body, openPage }) => {
  const [instance] = React.useState(createCampaignPageInstance);
  const page: ResultlessCampaignPage<{}, { openPage: WorkspacePageOpen }> = {
    descriptor: { key: JSON.stringify([scope, section]), title: playerSectionTitles[section] },
    instance,
    state: {},
    commands: { openPage },
    resultless: true,
    requestExit: async () => 'stayed',
    body,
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
  const detailOpen = hasDetail && section === selectedSection && (selectedSection === 'characters' || selectedSection === 'world' || selectedSection === 'reference' || selectedSection === 'inventory' || selectedSection === 'skills' || selectedSection === 'journal');
  React.useLayoutEffect(() => reset(selectedSection), [reset, selectedSection]);
  React.useEffect(() => onPlayerDetailChange(detailOpen), [detailOpen, onPlayerDetailChange]);
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main ref={setReturnSurface} tabIndex={-1} className={styles.main}>
          {selectedSection === 'characters' && <section key={selectedSection} className={styles.character}>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'calendar' && <section key={selectedSection} className={styles.character}>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'reference' && <PlayerSectionPage key={`${playerScope}:reference`} scope={playerScope} section="reference" openPage={show} body={
            <section key={selectedSection} className={styles.reference}>
              <PlayerReference initialTab={resourceTab === 'items' || resourceTab === 'skills' ? resourceTab : 'rules'} />
            </section>
          } />}
          {selectedSection === 'world' && <PlayerSectionPage key={`${playerScope}:world`} scope={playerScope} section="world" openPage={show} body={
            <section key={selectedSection} className={styles.mainContent}>
              <PlayerWorld initialTab={resourceTab === 'characters' || resourceTab === 'locations' || resourceTab === 'organizations' ? resourceTab : 'lore'} />
            </section>
          } />}
          {(selectedSection === 'inventory' || selectedSection === 'skills') && <PlayerSectionPage key={`${playerScope}:${selectedSection}`} scope={playerScope} section={selectedSection} openPage={show} body={
            <section key={selectedSection} className={styles.reference}>
              <div className={styles.characterCatalog}>
                <PlayerCharacterCatalog kind={selectedSection === 'inventory' ? 'Item' : 'Skill'} />
              </div>
            </section>
          } />}
          {selectedSection === 'journal' && <PlayerSectionPage key={`${playerScope}:journal`} scope={playerScope} section="journal" openPage={show} body={
            <section key={selectedSection} className={styles.mainContent}>
              <PlayerJournal campaignId={campaign.id} openPage={show} />
            </section>
          } />}
          {selectedSection !== 'characters' && selectedSection !== 'calendar' && selectedSection !== 'world' && selectedSection !== 'reference' && selectedSection !== 'inventory' && selectedSection !== 'skills' && selectedSection !== 'journal' && (
            <StatePanel kind="empty">
              Раздел «{sections.find(section => section.id === selectedSection)?.label}» пока не реализован.
            </StatePanel>
          )}
          {detailOpen && <WorkspacePlayerLinkedDetail isMobile={isMobile} />}
        </main>
      </div>
  );
}
