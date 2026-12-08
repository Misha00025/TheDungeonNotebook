import React from 'react';
import { StatePanel } from '@tdn/shared';
import { WorkspacePlayerLinkedDetail, WorkspacePlayerSurface, usePlayerLinkedDetails } from './WorkspaceDisplay';
import type { CampaignSection, CampaignSectionId } from './CampaignNavigator';
import styles from './PlayerWorkspace.module.css';
import PlayerReference from './PlayerReference';
import PlayerWorld from './PlayerDiary';

export default function PlayerWorkspace({
  sections,
  selectedSection,
  modeSwitcher,
  isMobile,
  onPlayerDetailChange,
}: {
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  modeSwitcher: React.ReactNode;
  isMobile: boolean;
  onPlayerDetailChange: (open: boolean) => void;
}) {
  const { hasDetail, section, reset } = usePlayerLinkedDetails();
  const detailOpen = hasDetail && section === selectedSection && (selectedSection === 'characters' || selectedSection === 'world' || selectedSection === 'reference');
  React.useLayoutEffect(() => reset(selectedSection), [reset, selectedSection]);
  React.useEffect(() => onPlayerDetailChange(detailOpen), [detailOpen, onPlayerDetailChange]);
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main className={styles.main}>
          {selectedSection === 'characters' && <section key={selectedSection} className={styles.character}>
            <WorkspacePlayerSurface selectedSection={selectedSection} />
          </section>}
          {selectedSection === 'reference' && <section key={selectedSection} className={styles.reference}>
            <PlayerReference />
          </section>}
          {selectedSection === 'world' && <section key={selectedSection} className={styles.world}>
            <PlayerWorld />
          </section>}
          {selectedSection !== 'characters' && selectedSection !== 'world' && selectedSection !== 'reference' && (
            <StatePanel kind="empty">
              Раздел «{sections.find(section => section.id === selectedSection)?.label}» пока не реализован.
            </StatePanel>
          )}
          {detailOpen && <WorkspacePlayerLinkedDetail isMobile={isMobile} />}
        </main>
      </div>
  );
}
