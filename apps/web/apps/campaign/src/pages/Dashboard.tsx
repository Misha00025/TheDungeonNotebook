import React from 'react';
import { Link } from 'react-router-dom';
import { EntityListItem } from '@tdn/shared';
import commonStyles from '@tdn/shared/styles/common.module.css';
import { useWorkspace } from '../workspace/Workspace';
import { useResource } from '../workspace/hooks';
import { useVisitHistory } from '../workspace/VisitHistory';
import { ApiError } from '../workspace/Feedback';
import type { Campaign, Permissions } from '../workspace/types';
import styles from './Dashboard.module.css';

type CampaignAccess = { campaign: Campaign; permissions: Permissions };
const allowed = (permissions: Permissions) => permissions.canRead || permissions.canWrite;

const RecentGroup: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { api, path, sessionKey } = useWorkspace();
  const resource = useResource<CampaignAccess>(`${sessionKey}:home-campaign:${campaignId}`, async () => {
    const [campaign, permissions] = await Promise.all([api.getCampaign(campaignId), api.campaignPermissions(campaignId)]);
    return { campaign, permissions };
  });
  if (resource.loading) return <p className={styles.loading}>Загрузка группы…</p>;
  if (resource.error) return <ApiError error={resource.error} onRetry={resource.reload} />;
  if (!resource.data || !allowed(resource.data.permissions)) return null;
  const { campaign, permissions } = resource.data;
  const role = permissions.canWrite ? 'Мастер' : 'Игрок';
  return <EntityListItem title={campaign.name} category={role} to={path(`/${campaignId}/${permissions.canWrite ? 'gm' : 'player'}/workspace`)} />;
};

const Dashboard: React.FC = () => {
  const { path, sessionKey } = useWorkspace();
  const { groupIds } = useVisitHistory();
  return <div className={commonStyles.container}>
    <section>
      <header className={styles.header}>
        <h2 className={styles.headerTitle}>Последние группы</h2>
        <Link to={path('/')}>Все группы</Link>
      </header>
      {groupIds.length
        ? <div className={styles.list}>{groupIds.map(id => <RecentGroup key={`${sessionKey}:${id}`} campaignId={id} />)}</div>
        : <div className={styles.emptyCard}><Link to={path('/')}>Перейти к группам</Link></div>}
    </section>
  </div>;
};

export default Dashboard;
