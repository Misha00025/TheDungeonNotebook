import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { BottomNavigation, Field, NavigationIcon, Notification, SectionNav, Select, StatePanel, WorkspaceLayout } from '@tdn/shared';
import type { BottomNavigationItem, HubRemoteProps, NavigationIconName } from '@tdn/shared';
import type { Campaign, Permissions } from './types';
import type { CatalogKind } from './catalogTypes';
import { CatalogDirectoryActivationContext, CatalogDirectoryProvider } from './CatalogDirectory';
import { CatalogCreateProvider } from './CatalogCreate';
import { useWorkspace } from './Workspace';
import { useVisitHistory } from './VisitHistory';
import { useResource } from './hooks';
import { ApiError } from './Feedback';
import CampaignNavigator, { CampaignMobileNavigation, getCampaignSections } from './CampaignNavigator';
import type { CampaignSectionId } from './CampaignNavigator';
import { WorldMaterialDeletionProvider } from './WorldMaterialDeletion';
import { CatalogDeletionProvider } from './CatalogDeletion';
import { CharacterDeletionProvider } from './CharacterDeletion';
import { MaterialMetadataChangesProvider } from './MaterialMetadataChanges';
import { ViewDirectoryProvider } from './ViewDirectory';
import { ViewDeletionProvider } from './ViewDeletion';
import { WorkspaceDisplayProvider, WorkspaceDisplaySurface } from './WorkspaceDisplay';
import PlayerWorkspace from './PlayerWorkspace';
import { patchCampaignNavigation, readCampaignNavigation } from './CampaignNavigationStorage';
import CampaignModeSwitcher from './CampaignModeSwitcher';
import styles from './Shell.module.css';

export type CampaignWorkspaceValue = { campaign: Campaign; permissions: Permissions; lastKnownPermissions: Permissions; permissionsLoading?: boolean; mode: 'gm' | 'player'; reloadCampaign: () => void; reloadPermissions: () => void; updateCampaign: (campaign: Campaign) => void };
const CampaignContext = createContext<CampaignWorkspaceValue | null>(null);
export const CampaignLocationNavigatorContext = createContext(false);
export const CampaignNavigatorContext = createContext(false);
export const CampaignMobileNavigatorContext = createContext(false);
export const useCampaignWorkspace = () => { const value = useContext(CampaignContext); if (!value) throw new Error('useCampaignWorkspace requires campaign route'); return value; };
export const useOptionalCampaignWorkspace = () => useContext(CampaignContext);

const CampaignShell: React.FC<{ mode: 'gm' | 'player'; campaignHeaderTarget?: HTMLElement | null; mobileChromeTargets?: HubRemoteProps['mobileChromeTargets'] }> = ({ mode, campaignHeaderTarget, mobileChromeTargets }) => {
  const { groupId = '' } = useParams();
  const id = Number(groupId);
  const { api, path, sessionKey, navigate } = useWorkspace();
  const { visitGroup } = useVisitHistory();
  const location = useLocation();
  const [mobileNavigationMode, setMobileNavigationMode] = useState<'sections' | 'work' | 'open'>('work');
  const [navigatorWidth, setNavigatorWidth] = useState(240);
  const [navigatorCollapsed, setNavigatorCollapsed] = useState(false);
  const [loadedStorageKey, setLoadedStorageKey] = useState('');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches);
  const campaignSelectId = React.useId();
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<unknown>();
  const [playerDetailOpen, setPlayerDetailOpen] = useState(false);
  const busy = useRef(false);
  const sequence = useRef(0);
  const mounted = useRef(true);
  const route = useRef(location.pathname);
  const scope = useRef(`${sessionKey}:${id}`);
  const recordedGroup = useRef<string | null>(null);
  const valid = Boolean(groupId.trim()) && Number.isInteger(id) && id >= -2147483648 && id <= 2147483647;
  const campaign = useResource(`${sessionKey}:${id}:campaign`, () => valid ? api.getCampaign(id) : Promise.reject(new Error('Invalid campaign id')));
  const permission = useResource(`${sessionKey}:${id}:permissions`, () => valid ? api.campaignPermissions(id) : Promise.reject(new Error('Invalid campaign id')));
  const campaigns = useResource(`${sessionKey}:campaign-list`, () => api.listCampaigns());
  const navigationScope = `${sessionKey}:${id}:${mode}`;
  const [catalogActivation, setCatalogActivation] = useState<{ scope: string; kinds: Set<CatalogKind> }>({ scope: navigationScope, kinds: new Set() });
  const activeCatalogKinds = catalogActivation.scope === navigationScope
    ? catalogActivation.kinds
    : new Set<CatalogKind>();
  const activateCatalogKind = useCallback((kind: CatalogKind) => setCatalogActivation(current => {
    if (current.scope === navigationScope && current.kinds.has(kind)) return current;
    const kinds = new Set(current.scope === navigationScope ? current.kinds : []);
    kinds.add(kind);
    return { scope: navigationScope, kinds };
  }), [navigationScope]);
  const sections = getCampaignSections(mode, permission.data?.canWrite ?? false);
  const initialSection: CampaignSectionId = mode === 'gm' ? 'overview' : 'characters';
  const savedSection = readCampaignNavigation(sessionKey, id, mode).lastSection;
  const normalizedSavedSection = mode === 'player'
    ? savedSection === 'diary' ? 'world' : savedSection === 'adventure' ? 'characters' : savedSection
    : savedSection;
  const restoredSection = mode === 'player'
    ? sections.some(section => section.id === normalizedSavedSection) ? normalizedSavedSection! : initialSection
    : savedSection ?? initialSection;
  const [sectionState, setSectionState] = useState<{ scope: string; section: CampaignSectionId }>(() => {
    return { scope: navigationScope, section: restoredSection };
  });
  const selectedSection = sectionState.scope === navigationScope ? sectionState.section : restoredSection;
  const navigationSnapshot = readCampaignNavigation(sessionKey, id, mode);
  const storageKey = `tdn:campaign-navigator:${sessionKey}:${id}:${mode}`;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 768px)');
    const update = () => {
      setIsMobile(query.matches);
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    setNavigatorWidth(240);
    setNavigatorCollapsed(false);
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const value = JSON.parse(saved) as { width?: number; collapsed?: boolean };
        if (typeof value.width === 'number' && Number.isFinite(value.width)) setNavigatorWidth(Math.min(420, Math.max(180, value.width)));
        if (typeof value.collapsed === 'boolean') setNavigatorCollapsed(value.collapsed);
      }
    } catch {}
    setLoadedStorageKey(storageKey);
  }, [storageKey]);
  useEffect(() => {
    if (loadedStorageKey !== storageKey) return;
    try { window.localStorage.setItem(storageKey, JSON.stringify({ width: navigatorWidth, collapsed: navigatorCollapsed })); } catch {}
  }, [loadedStorageKey, storageKey, navigatorWidth, navigatorCollapsed]);
  useEffect(() => {
    if (mode === 'player' && savedSection && savedSection !== restoredSection) {
      patchCampaignNavigation(sessionKey, id, mode, { lastSection: restoredSection });
    }
    if (sectionState.scope !== navigationScope) {
      setSectionState({ scope: navigationScope, section: restoredSection });
      if (mode === 'player' && savedSection !== restoredSection) {
        patchCampaignNavigation(sessionKey, id, mode, { lastSection: restoredSection });
      }
    } else if (!permission.loading && !permission.error && permission.data) {
      const available = getCampaignSections(mode, permission.data.canWrite);
      if (!available.some(section => section.id === sectionState.section)) {
        setSectionState({ scope: navigationScope, section: initialSection });
        if (mode === 'player') patchCampaignNavigation(sessionKey, id, mode, { lastSection: initialSection });
      }
    }
  }, [sectionState.scope, sectionState.section, navigationScope, initialSection, restoredSection, savedSection, sessionKey, id, mode, permission.loading, permission.error, permission.data]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; sequence.current += 1; busy.current = false; }; }, []);
  useLayoutEffect(() => { if (route.current !== location.pathname) { route.current = location.pathname; sequence.current += 1; busy.current = false; setSwitchBusy(false); setSwitchError(undefined); } }, [location.pathname]);
  useLayoutEffect(() => { const next = `${sessionKey}:${id}`; if (scope.current !== next) { scope.current = next; sequence.current += 1; busy.current = false; setSwitchBusy(false); setSwitchError(undefined); } }, [sessionKey, id]);
  const updateCampaign = (saved: Campaign) => {
    if (saved.id !== campaign.data?.id) return;
    campaign.setData(saved);
    if (campaigns.data) campaigns.setData(campaigns.data.map(item => item.id === saved.id ? { ...item, name: saved.name } : item));
  };
  useEffect(() => {
    const identity = `${sessionKey}:${id}`;
    if (!valid || !campaign.data || campaign.loading || campaign.error || !permission.data || permission.loading || permission.error || (!permission.data.canRead && !permission.data.canWrite) || recordedGroup.current === identity) return;
    recordedGroup.current = identity;
    visitGroup(id);
  }, [sessionKey, id, valid, campaign.data, campaign.loading, campaign.error, permission.data, permission.loading, permission.error, visitGroup]);
  if (!valid) return <Notification kind="error" eventKey={groupId}>Некорректный идентификатор кампании.</Notification>;
  if (campaign.loading && !campaign.data) return <StatePanel kind="loading">Загрузка кампании…</StatePanel>;
  if (campaign.error && !campaign.data) return <ApiError error={campaign.error} onRetry={campaign.reload} />;
  if (!campaign.data) return <Notification kind="error" eventKey={campaign.error}>Данные кампании недоступны.</Notification>;
  if (permission.loading && !permission.data) return <StatePanel kind="loading">Загрузка прав кампании…</StatePanel>;
  if (permission.error && !permission.data) return <ApiError error={permission.error} onRetry={permission.reload} />;
  if (!permission.data) return <Notification kind="error" eventKey={permission.error}>Права кампании недоступны.</Notification>;
  if (!permission.data.canRead && !permission.data.canWrite) return <StatePanel kind="empty">Нет доступа к кампании.</StatePanel>;
  if (mode === 'gm' && !permission.loading && !permission.error && !permission.data.canWrite) return <Navigate to={path(`/${id}/player/workspace`)} replace />;
  const effective = permission.data;
  const canEnterGm = effective.canWrite;
  const targetMode = (next: 'gm' | 'player') => path(`/${id}/${next}/workspace`);
  const switchMode = (target: 'gm' | 'player') => {
    if (target === mode || busy.current || permission.loading || permission.error) return false;
    if (target === 'gm' && !canEnterGm) { navigate(targetMode('player')); return false; }
    navigate(targetMode(target));
    return true;
  };
  const changeCampaign = async (next: number) => {
    if (busy.current) return;
    busy.current = true; const current = ++sequence.current; const pathname = location.pathname; setSwitchBusy(true); setSwitchError(undefined);
    try { const access = await api.campaignPermissions(next); if (mounted.current && sequence.current === current && route.current === pathname) { navigate(path(`/${next}/${mode === 'gm' && access.canWrite ? 'gm' : 'player'}/workspace`)); } }
    catch (error) { if (mounted.current && sequence.current === current && route.current === pathname) setSwitchError(error); }
    finally { if (mounted.current && sequence.current === current) { busy.current = false; setSwitchBusy(false); } }
  };
  const campaignItems = campaigns.data ?? [];
  const campaignOptions = campaignItems.some(item => item.id === id)
    ? campaignItems
    : [{ id, name: campaign.data.name }, ...campaignItems];
  const campaignSelectors = <>
    <Field label="Кампания" htmlFor={campaignSelectId}>
      <Select variant="single-line" id={campaignSelectId} value={String(id)} disabled={switchBusy || (campaigns.loading && !campaigns.data)} aria-busy={campaigns.loading || undefined} onChange={event => { void changeCampaign(Number(event.target.value)); }}>
        {campaignOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </Field>
    {Boolean(campaigns.error) && <ApiError error={campaigns.error} onRetry={campaigns.reload} />}
  </>;
  const modeSwitcher = effective.canWrite
    ? <CampaignModeSwitcher mode={mode} disabled={switchBusy || permission.loading || Boolean(permission.error)} busy={switchBusy} onChange={switchMode} />
    : null;
  const playerModeInHeader = mode === 'player' && !isMobile && Boolean(campaignHeaderTarget) && modeSwitcher
    ? createPortal(<CampaignModeSwitcher mode={mode} compact disabled={switchBusy || permission.loading || Boolean(permission.error)} busy={switchBusy} onChange={switchMode} />, campaignHeaderTarget!)
    : null;
  const playerMobileHeading = mode === 'player' && isMobile && mobileChromeTargets?.heading
    ? createPortal(<div className={styles.mobileHeading}>
        <span className={styles.mobileCampaignName}>{campaign.data.name}</span>
        <strong className={styles.mobileSectionName}>{sections.find(section => section.id === selectedSection)?.label}</strong>
      </div>, mobileChromeTargets.heading)
    : null;
  const playerMobileMode = mode === 'player' && isMobile && modeSwitcher && mobileChromeTargets?.menu
    ? createPortal(<CampaignModeSwitcher mode={mode} disabled={switchBusy || permission.loading || Boolean(permission.error)} busy={switchBusy} onChange={target => {
        if (switchMode(target)) mobileChromeTargets?.closeMenu();
      }} />, mobileChromeTargets.menu)
    : null;
  const campaignSelectorsInHeader = mode === 'gm' && campaignHeaderTarget
    ? createPortal(campaignSelectors, campaignHeaderTarget)
    : null;
  const showSections = () => setMobileNavigationMode('sections');
  const selectSection = (section: CampaignSectionId) => {
    setSectionState({ scope: navigationScope, section });
    patchCampaignNavigation(sessionKey, id, mode, { lastSection: section });
    showSections();
  };
  const showWork = () => setMobileNavigationMode('work');
  const showOpen = () => setMobileNavigationMode('open');
  return <CampaignContext.Provider value={{ campaign: campaign.data, permissions: effective, lastKnownPermissions: permission.data, permissionsLoading: permission.loading || Boolean(permission.error), mode, reloadCampaign: campaign.reload, reloadPermissions: permission.reload, updateCampaign }}>
    {playerMobileHeading}
    {playerMobileMode}
    <MaterialMetadataChangesProvider key={`${sessionKey}:${id}:${mode}`} scope={`${sessionKey}:${id}:${mode}`}>
    <WorldMaterialDeletionProvider key={`${sessionKey}:${id}`} campaignId={id} scope={`${sessionKey}:${id}`} reloadPermissions={permission.reload}>
     <CatalogDeletionProvider key={`${sessionKey}:${id}:${mode}:catalog-delete`} campaignId={id} scope={`${sessionKey}:${id}:${mode}`} reloadPermissions={permission.reload}>
     <CharacterDeletionProvider key={`${sessionKey}:${id}:${mode}:character-delete`} campaignId={id} scope={`${sessionKey}:${id}:${mode}`} reloadPermissions={permission.reload}>
     <CatalogDirectoryActivationContext.Provider value={activateCatalogKind}>
    <CatalogCreateProvider key={navigationScope}>
    <CatalogDirectoryProvider scope={`${sessionKey}:${id}:${mode}:Item`} campaignId={id} kind="Item" enabled={activeCatalogKinds.has('Item')}>
    <CatalogDirectoryProvider scope={`${sessionKey}:${id}:${mode}:Skill`} campaignId={id} kind="Skill" enabled={activeCatalogKinds.has('Skill')}>
        <WorkspaceLayout fluid bounded className={`${styles.layout} ${mode === 'player' ? styles.playerLayout : ''} ${campaignHeaderTarget === undefined ? styles.standalone : ''}`} navigation={
          mode === 'player'
            ? <SectionNav aria-label="Разделы игрока" variant="rail" hideOnMobile items={sections.map(section => ({
                label: section.label,
                icon: <NavigationIcon name={section.icon as NavigationIconName} />,
                active: selectedSection === section.id,
                onClick: () => selectSection(section.id),
              }))} />
            : <SectionNav aria-label="Разделы кампании" variant="rail" rowOnMobile className={styles.rail} items={sections.map(section => ({
                label: section.label,
                icon: <NavigationIcon name={section.icon} />,
                active: selectedSection === section.id,
                onClick: () => selectSection(section.id),
              }))} />
          } mobileNavigationLayout={mode === 'player' ? undefined : 'row'} mobileNavigationVisible={mode === 'player' ? false : mobileNavigationMode === 'sections'} mobileNavigation={mode === 'player'
               ? !(isMobile && playerDetailOpen) && <BottomNavigation aria-label="Разделы игрока" layout="equal" items={sections.map(section => ({
                 id: section.id,
                 label: section.label,
                 icon: <NavigationIcon name={section.icon as NavigationIconName} />,
                 active: section.id === selectedSection,
                 onClick: () => selectSection(section.id),
               } satisfies BottomNavigationItem))} />
            : <CampaignMobileNavigation mobileNavigationMode={mobileNavigationMode} onShowSections={showSections} onShowWork={showWork} onShowOpen={showOpen} />}>
       <CampaignLocationNavigatorContext.Provider value={selectedSection === 'world'}>
           {mode === 'gm' && campaignHeaderTarget && campaignSelectorsInHeader && <div className={styles.campaignSelectors}>{campaignSelectorsInHeader}</div>}
           <ViewDirectoryProvider key={navigationScope} campaignId={id} scope={`${sessionKey}:${id}:gm`} routeEnabled={false}>
             <ViewDeletionProvider campaignId={id}>
              <WorkspaceDisplayProvider campaignId={id} mode={mode} leaveCampaign={() => navigate(path('/'))} onShowWork={showWork}>
                 {mode === 'player' ? (
                   <>
                     {Boolean(permission.error) && <ApiError error={permission.error} onRetry={permission.reload} />}
                    {Boolean(switchError) && <ApiError error={switchError} />}
                    <PlayerWorkspace
                       sections={sections}
                       selectedSection={selectedSection}
                         modeSwitcher={playerModeInHeader || playerMobileMode ? null : modeSwitcher}
                       isMobile={isMobile}
                        onPlayerDetailChange={setPlayerDetailOpen}
                     />
                  </>
                ) : (
                  <CampaignNavigator
                    campaignId={id}
                    mode={mode}
                    sections={sections}
                    selectedSection={selectedSection}
                    onSelectSection={selectSection}
                    navigationSnapshot={navigationSnapshot}
                    isMobile={isMobile}
                    mobileNavigatorOpen={mobileNavigationMode === 'sections'}
                    onShowWork={showWork}
                    mobileModeSwitcher={isMobile ? modeSwitcher : null}
                    width={navigatorWidth}
                    collapsed={navigatorCollapsed}
                    onWidthChange={setNavigatorWidth}
                    onCollapsedChange={setNavigatorCollapsed}
                  >
                    {Boolean(permission.error) && <ApiError error={permission.error} onRetry={permission.reload} />}
                    {Boolean(switchError) && <ApiError error={switchError} />}
                    <WorkspaceDisplaySurface isMobile={isMobile} mobileNavigationMode={mobileNavigationMode} onShowWork={showWork} onShowSections={showSections} modeSwitcher={!isMobile ? modeSwitcher : null} />
                  </CampaignNavigator>
                )}
              </WorkspaceDisplayProvider>
             </ViewDeletionProvider>
          </ViewDirectoryProvider>
       </CampaignLocationNavigatorContext.Provider>
      </WorkspaceLayout>
    </CatalogDirectoryProvider>
    </CatalogDirectoryProvider>
    </CatalogCreateProvider>
    </CatalogDirectoryActivationContext.Provider>
    </CharacterDeletionProvider>
    </CatalogDeletionProvider>
    </WorldMaterialDeletionProvider>
    </MaterialMetadataChangesProvider>
  </CampaignContext.Provider>;
};
const Shell: React.FC<{ mode: 'gm' | 'player'; campaignHeaderTarget?: HTMLElement | null; mobileChromeTargets?: HubRemoteProps['mobileChromeTargets'] }> = ({ mode, campaignHeaderTarget, mobileChromeTargets }) => { const { groupId = '' } = useParams(); return <CampaignShell key={`${groupId}:${mode}`} mode={mode} campaignHeaderTarget={campaignHeaderTarget} mobileChromeTargets={mobileChromeTargets} />; };
export default Shell;
