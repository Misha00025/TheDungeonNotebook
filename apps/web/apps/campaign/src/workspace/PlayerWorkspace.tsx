import React from 'react';
import { StatePanel } from '@tdn/shared';
import { WorkspacePlayerSurface } from './WorkspaceDisplay';
import type { CampaignSection, CampaignSectionId } from './CampaignNavigator';
import styles from './PlayerWorkspace.module.css';

export default function PlayerWorkspace({
  sections,
  selectedSection,
  modeSwitcher,
}: {
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  modeSwitcher: React.ReactNode;
}) {
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main className={styles.main}>
          <section className={styles.character} hidden={selectedSection !== 'characters'}>
            <WorkspacePlayerSurface />
          </section>
          {selectedSection !== 'characters' && (
            <StatePanel kind="empty">
              Раздел «{sections.find(section => section.id === selectedSection)?.label}» пока не реализован.
            </StatePanel>
          )}
        </main>
      </div>
  );
}
