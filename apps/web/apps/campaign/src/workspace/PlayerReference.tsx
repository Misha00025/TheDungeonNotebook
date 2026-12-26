import React, { useState } from 'react';
import { CollectionCard, List, StatePanel, TabBar } from './CampaignSheetUI';
import { useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import CatalogBrowser from './CatalogBrowser';
import CampaignSearchToolbar from './CampaignSearchToolbar';
import { useWorldMaterialList } from './World';
import { ApiError } from './Feedback';
import styles from './PlayerReference.module.css';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import MaterialSearchLayout from './MaterialSearchLayout';

type ReferenceTab = 'rules' | 'items' | 'skills';
const tabs = [
  { id: 'rules', label: 'Правила' },
  { id: 'items', label: 'Предметы' },
  { id: 'skills', label: 'Навыки' },
];

export default function PlayerReference({ initialTab = 'rules' }: { initialTab?: ReferenceTab }) {
  const { groupId = '' } = useParams();
  const campaignId = Number(groupId);
  const { sessionKey } = useWorkspace();
  const { campaign, reloadPermissions } = useCampaignWorkspace();
  const linked = usePlayerLinkedDetails();
  const [tab, setTab] = useState<ReferenceTab>(initialTab);
  const [search, setSearch] = useState('');
  const rules = useWorldMaterialList({
    campaignId,
    kind: 'rules',
    mode: 'player',
    scope: `${sessionKey}:${campaignId}:player:rules`,
    search,
    enabled: tab === 'rules',
  });

  return (
    <div className={styles.reference}>
      <MaterialSearchLayout className={styles.list}>
        <TabBar
          aria-label="Справочник"
          tabs={tabs}
          activeTabId={tab}
          onSelect={id => setTab(id as ReferenceTab)}
        />
        {tab === 'rules' ? <>
          <CampaignSearchToolbar
            variant="presentation"
            search={{ searchTerm: search, onSearchChange: setSearch, 'aria-label': 'Поиск по правилам', placeholder: 'Найти правило' }}
          />
          {rules.loading && !rules.data && <StatePanel kind="loading">Загрузка правил…</StatePanel>}
          {rules.error && <ApiError error={rules.error} onRetry={rules.reload} />}
          {rules.data && rules.entries.length === 0 && <StatePanel kind="empty">{search ? 'Правила не найдены' : 'Правил пока нет.'}</StatePanel>}
          {rules.entries.length > 0 && <List aria-label="Правила" layout="vertical" gap="small" stretch>
            {rules.entries.map(rule => <CollectionCard key={rule.id} id={`rules:${rule.id}`} summary={{
              title: rule.title,
              description: { mode: 'read', text: rule.description },
              tags: { mode: 'read', items: rule.tags.map((label, index) => ({ key: `${index}:${label}`, label })) },
              tools: [],
            }} open={{ kind: 'command', run: () => linked.show({ type: 'material', kind: 'rules', materialId: rule.id, seedMaterial: rule }) }} />)}
          </List>}
        </> : <CatalogBrowser
          campaignId={campaign.id}
          kind={tab === 'items' ? 'Item' : 'Skill'}
          searchLabel={tab === 'items' ? 'Найти предмет' : 'Найти навык'}
          audience="player"
          presentationOnly
          onSelectEntry={entry => linked.show({ type: 'catalog-entry', kind: tab === 'items' ? 'Item' : 'Skill', entryId: entry.id })}
          onForbidden={reloadPermissions}
        />}
      </MaterialSearchLayout>
    </div>
  );
}
