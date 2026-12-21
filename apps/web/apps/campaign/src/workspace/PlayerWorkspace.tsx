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
  const { hasDetail, section, reset, show } = usePlayerLinkedDetails();
  const { campaign } = useCampaignWorkspace();
  const detailOpen = hasDetail && section === selectedSection && (selectedSection === 'characters' || selectedSection === 'world' || selectedSection === 'reference' || selectedSection === 'inventory' || selectedSection === 'skills' || selectedSection === 'journal');
  React.useLayoutEffect(() => reset(selectedSection), [reset, selectedSection]);
  React.useEffect(() => onPlayerDetailChange(detailOpen), [detailOpen, onPlayerDetailChange]);
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main className={styles.main}>
          {selectedSection === 'characters' && <section key={selectedSection} className={styles.character}>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'calendar' && <section key={selectedSection} className={styles.character}>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'reference' && <section key={selectedSection} className={styles.reference}>
            <PlayerReference initialTab={resourceTab === 'items' || resourceTab === 'skills' ? resourceTab : 'rules'} />
          </section>}
          {selectedSection === 'world' && <section key={selectedSection} className={styles.mainContent}>
            <PlayerWorld initialTab={resourceTab === 'characters' || resourceTab === 'locations' || resourceTab === 'organizations' ? resourceTab : 'lore'} />
          </section>}
          {(selectedSection === 'inventory' || selectedSection === 'skills') && <section key={selectedSection} className={styles.reference}>
            <div className={styles.characterCatalog}>
              <PlayerCharacterCatalog kind={selectedSection === 'inventory' ? 'Item' : 'Skill'} />
            </div>
          </section>}
          {selectedSection === 'journal' && <section key={selectedSection} className={styles.mainContent}>
            <PlayerJournal campaignId={campaign.id} openPage={show} />
          </section>}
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
