import React, { useState } from 'react';
import { SearchableCardList, TabBar } from './CampaignSheetUI';
import { useParams } from 'react-router-dom';
import { useWorkspace } from './Workspace';
import { useCampaignWorkspace } from './Shell';
import CatalogBrowser from './CatalogBrowser';
import { useWorldMaterialList } from './World';
import styles from './PlayerReference.module.css';
import { usePlayerLinkedDetails } from './WorkspaceDisplay';
import MaterialSearchLayout from './MaterialSearchLayout';
import { worldMaterialEntry } from './WorldMaterialCollection';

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
          <SearchableCardList collection={{
            id: 'rules',
            title: 'Правила',
            search: { label: 'Поиск по правилам', placeholder: 'Найти правило', query: search, change: setSearch },
            tools: [],
            state: rules.error && !rules.data
              ? { kind: 'failed', failure: {
                  id: 'rules-load-failure',
                  tone: 'error',
                  message: 'Не удалось загрузить правила. Попробуйте ещё раз.',
                  retry: { id: 'retry-rules', icon: 'undo', label: 'Повторить загрузку', onClick: rules.reload },
                } }
              : rules.loading && !rules.data
                ? { kind: 'loading', message: 'Загрузка правил…' }
                : rules.data
                  ? rules.entries.length === 0
                    ? { kind: search ? 'noMatches' : 'empty', message: search ? 'Правила не найдены' : 'Правил пока нет.', refreshing: rules.loading }
                    : { kind: 'ready', refreshing: rules.loading }
                  : { kind: 'loading', message: 'Загрузка правил…' },
            feedback: rules.error && rules.data ? [{
              id: 'rules-refresh-failure',
              tone: 'error',
              message: 'Не удалось обновить правила. Показаны ранее загруженные данные.',
              retry: { id: 'retry-rules', icon: 'undo', label: 'Повторить загрузку', onClick: rules.reload },
            }] : [],
            entries: rules.entries.map(rule => worldMaterialEntry(rule, 'rules', {
              kind: 'command',
              run: () => linked.show({ type: 'material', kind: 'rules', materialId: rule.id, seedMaterial: rule }),
            })),
            groups: [],
          }} />
        </> : <CatalogBrowser
          campaignId={campaign.id}
          kind={tab === 'items' ? 'Item' : 'Skill'}
          searchLabel={tab === 'items' ? 'Найти предмет' : 'Найти навык'}
          audience="player"
          onOpenDefinition={entry => linked.show({ type: 'catalog-entry', kind: tab === 'items' ? 'Item' : 'Skill', entryId: entry.id })}
          onForbidden={reloadPermissions}
        />}
      </MaterialSearchLayout>
    </div>
  );
}
