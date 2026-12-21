import React from 'react';
import { ActionRow, List, PageHeader } from './CampaignSheetUI';
import { DirtyScopeProvider } from './Workspace';
import { LocalCampaignTabbedScreen } from './TabbedScreen';
import type { LocalCampaignTabGroup } from './TabbedScreen';
import PresentationSurfaceFrame from './PresentationSurfaceFrame';
import styles from './CharacterSheet.module.css';

type CharacterSheetCompositionProps = {
  mode: 'gm' | 'player';
  showContentTab: boolean;
  entityLabel?: 'персонаже' | 'существе';
  pagesLabel?: 'персонажа' | 'существа';
  pages: readonly { key: string; title: string }[];
  activeTabId: string | null;
  onSelect: (id: string) => void;
  internalContentScope: string;
  content: React.ReactNode;
  title: React.ReactNode;
  titleLeading?: React.ReactNode;
  titleAside?: React.ReactNode;
  description?: React.ReactNode;
  identityActions?: React.ReactNode;
  configuredHeader?: { content: React.ReactNode };
  headerFeedback: React.ReactNode;
};

const CharacterSheetComposition: React.FC<CharacterSheetCompositionProps> = ({
  mode,
  showContentTab,
  entityLabel = 'персонаже',
  pagesLabel = 'персонажа',
  pages,
  activeTabId,
  onSelect,
  internalContentScope,
  content,
  title,
  titleLeading,
  titleAside,
  description,
  identityActions,
  configuredHeader,
  headerFeedback,
}) => {
  const pageTabs = [
    ...(showContentTab ? [{ id: 'content', label: `О ${entityLabel}` }] : []),
    ...pages.map(page => ({ id: page.key, label: page.title })),
  ];
  const toolTabs = [
    { id: 'all-stats', label: 'Все характеристики' },
    { id: 'inventory', label: 'Инвентарь' },
    { id: 'skills', label: 'Навыки' },
  ];
  const tabGroups: LocalCampaignTabGroup[] = [
    { ariaLabel: `Страницы ${pagesLabel}`, tabs: pageTabs, showLabel: mode === 'gm' },
    ...(mode === 'gm' ? [{ ariaLabel: 'Инструменты мастера', tabs: toolTabs, wrapperClassName: styles.toolTabs, showLabel: true }] : []),
  ];
  const renderHeader = (actions: React.ReactNode) => {
    const headerActions = <ActionRow justify="end">{identityActions}{actions}</ActionRow>;
    const identity = configuredHeader !== undefined
      ? <PresentationSurfaceFrame surface="header" title={title} titleLeading={titleLeading} titleAside={titleAside} description={description} actions={headerActions} headingLevel={2}>
        {configuredHeader.content}
      </PresentationSurfaceFrame>
      : <PageHeader title={title} headingLevel={2} titleLeading={titleLeading} titleAside={titleAside} subtitle={description} actions={headerActions} inset="none" />;
    return <>{identity}{headerFeedback}</>;
  };

  return <List layout="vertical" gap="medium" stretch className={styles.sheetContent}>
    <LocalCampaignTabbedScreen
      renderHeader={renderHeader}
      containerClassName={styles.tabNavigation}
      tabGroups={tabGroups}
      activeTabId={activeTabId}
      onSelect={onSelect}
      content={<DirtyScopeProvider scope={internalContentScope}>{content}</DirtyScopeProvider>}
    />
  </List>;
};

export default CharacterSheetComposition;
