import React from 'react';
import { StatePanel } from '@tdn/shared';
import { WorkspacePlayerLinkedDetail, WorkspacePlayerSurface, usePlayerLinkedDetails } from './WorkspaceDisplay';
import type { CampaignSection, CampaignSectionId } from './CampaignNavigator';
import styles from './PlayerWorkspace.module.css';
import PlayerReference from './PlayerReference';

export default function PlayerWorkspace({
  sections,
  selectedSection,
  modeSwitcher,
  isMobile,
  onReferenceDetailChange,
}: {
  sections: CampaignSection[];
  selectedSection: CampaignSectionId;
  modeSwitcher: React.ReactNode;
  isMobile: boolean;
  onReferenceDetailChange: (open: boolean) => void;
}) {
  const { hasDetail } = usePlayerLinkedDetails();
  const detailOpen = hasDetail && (selectedSection === 'characters' || selectedSection === 'reference');
  React.useEffect(() => onReferenceDetailChange(detailOpen), [detailOpen, onReferenceDetailChange]);
  return (
      <div className={styles.content}>
        {modeSwitcher && <header className={styles.header}>{modeSwitcher}</header>}
        <main className={styles.main}>
          <section className={`${styles.character} ${isMobile && hasDetail ? styles.sourceHidden : ''}`} hidden={selectedSection !== 'characters'}>
            <WorkspacePlayerSurface />
          </section>
          <section className={`${styles.reference} ${isMobile && hasDetail ? styles.sourceHidden : ''}`} hidden={selectedSection !== 'reference'}>
            <PlayerReference />
          </section>
          {selectedSection !== 'characters' && selectedSection !== 'reference' && (
            <StatePanel kind="empty">
              Раздел «{sections.find(section => section.id === selectedSection)?.label}» пока не реализован.
            </StatePanel>
          )}
          {detailOpen && <WorkspacePlayerLinkedDetail />}
        </main>
      </div>
  );
}
