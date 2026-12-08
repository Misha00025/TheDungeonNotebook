import React, { useState } from 'react';
import { Button, List, ListItem, StatePanel, TabBar } from '@tdn/shared';
import { useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import CatalogBrowser from './CatalogBrowser';
import type { CatalogMetadata } from './catalogTypes';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { useWorldMaterialList } from './World';
import { ApiError } from './Feedback';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import styles from './PlayerReference.module.css';

type ReferenceTab = 'rules' | 'items' | 'skills';
const tabs = [
  { id: 'rules', label: 'Правила' },
  { id: 'items', label: 'Предметы' },
  { id: 'skills', label: 'Навыки' },
];

export default function PlayerReference() {
  const { groupId = '' } = useParams();
  const campaignId = Number(groupId);
  const { sessionKey } = useWorkspace();
  const { campaign, reloadPermissions } = useCampaignWorkspace();
  const [tab, setTab] = useState<ReferenceTab>('rules');
  const [search, setSearch] = useState('');
  const linkedDetails = usePlayerLinkedDetails();
  const rules = useWorldMaterialList({
    campaignId,
    kind: 'rules',
    mode: 'player',
    scope: `${sessionKey}:${campaignId}:player:rules`,
    search,
    enabled: tab === 'rules',
  });

  const openMaterial = (materialId: string, title: string) => {
    linkedDetails.show({ type: 'material', kind: 'rules', materialId, title });
  };
  const openCatalogEntry = (entry: CatalogMetadata) => {
    linkedDetails.show({
      type: 'catalog-entry',
      kind: entry.kind,
      entryId: entry.id,
      title: entry.name,
    });
  };

  return (
    <div className={styles.reference}>
      <div className={styles.list}>
        <TabBar
          aria-label="Справочник"
          tabs={tabs}
          activeTabId={tab}
          onSelect={id => setTab(id as ReferenceTab)}
        />
        {tab === 'rules' ? <>
          <CampaignSearchToolbar
            search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': 'Поиск по правилам' }}
          />
          {rules.loading && !rules.data && <StatePanel kind="loading">Загрузка правил…</StatePanel>}
          {rules.error && <ApiError error={rules.error} onRetry={rules.reload} />}
          {rules.data && rules.entries.length === 0 && <StatePanel kind="empty">{search ? 'Правила не найдены' : 'Правил пока нет.'}</StatePanel>}
          {rules.entries.length > 0 && <List aria-label="Правила" layout="vertical" gap="small" stretch>
            {rules.entries.map(rule => <ListItem key={rule.id} density="compact" actions={
              <Button type="button" size="small" variant="ghost" onClick={() => openMaterial(rule.id, rule.title)}>Открыть</Button>
            }>
              {rule.title}
            </ListItem>)}
          </List>}
        </> : <CatalogBrowser
          campaignId={campaign.id}
          kind={tab === 'items' ? 'Item' : 'Skill'}
          audience="player"
          onForbidden={reloadPermissions}
          onSelectEntry={openCatalogEntry}
        />}
      </div>
    </div>
  );
}
