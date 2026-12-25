import React from 'react';
import { Link } from 'react-router-dom';
import buttonStyles from '@tdn/shared/styles/components/Button.module.css';
import commonStyles from '@tdn/shared/styles/common.module.css';
import { useWorkspace } from '../workspace/Workspace';
import { useResource } from '../workspace/hooks';
import { useVisitHistory } from '../workspace/VisitHistory';
import { ApiError } from '../workspace/Feedback';
import type { Campaign, Permissions } from '../workspace/types';
import styles from './Dashboard.module.css';

type CampaignAccess = { campaign: Campaign; permissions: Permissions };

const allowed = (permissions: Permissions) => permissions.canRead || permissions.canWrite;
const inaccessible = (error: unknown) => Boolean(error && typeof error === 'object' && 'status' in error && [403, 404].includes(Number(error.status)));

const RecentCampaignCard: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { api, path, sessionKey } = useWorkspace();
  const resource = useResource<CampaignAccess>(`${sessionKey}:home-campaign:${campaignId}`, async () => {
    const [campaign, permissions] = await Promise.all([api.getCampaign(campaignId), api.campaignPermissions(campaignId)]);
    return { campaign, permissions };
  });
  if (resource.loading) return <p className={styles.loading}>Загрузка группы…</p>;
  if (resource.error) return <>{inaccessible(resource.error) && <p>Последняя группа недоступна.</p>}<ApiError error={resource.error} onRetry={resource.reload} /></>;
  if (!resource.data || !allowed(resource.data.permissions)) return <div className={styles.emptyCard}><p className={styles.emptyText}>Последняя группа недоступна.</p></div>;
  const destination = resource.data.permissions.canWrite ? 'gm' : 'player';
  return <Link aria-label="Продолжить кампанию" className={styles.card} to={path(`/${campaignId}/${destination}/workspace`)}><span className={styles.avatarPlaceholder}>G</span><div className={styles.info}><h3 className={styles.title}>{resource.data.campaign.name}</h3></div><span className={`${buttonStyles.button} ${styles.action}`}>→</span></Link>;
};

const Dashboard: React.FC = () => {
  const { path, sessionKey } = useWorkspace();
  const { groupIds } = useVisitHistory();
  const recentGroupIds = groupIds.slice(0, 5);
  return <div className={commonStyles.container}>
    <div className={styles.grid}>
      <section>
        <div className={styles.header}><h2 className={styles.headerTitle}>Последние группы</h2><p className={styles.headerSubtitle}>Быстрый доступ к последним просмотренным группам</p></div>
        {recentGroupIds.length === 0 ? <div className={styles.emptyCard}><p className={styles.emptyText}>Посетите группы, чтобы они отображались здесь</p><Link className={buttonStyles.button} to={path('/')}>Перейти к группам</Link></div> : <div className={styles.list}>{recentGroupIds.map(campaignId => <RecentCampaignCard key={`${sessionKey}:campaign:${campaignId}`} campaignId={campaignId} />)}</div>}
      </section>
    </div>
  </div>;
};

export default Dashboard;
