import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { BottomNavigation, Button, Field, NavigationIcon, NavigatorPanel, Notification, SectionNav, Select, StatePanel, WorkspaceLayout } from '@tdn/shared';
import type { BottomNavigationItem, NavigationIconName } from '@tdn/shared';
import type { Campaign, Permissions } from './types';
import { useWorkspace } from './Workspace';
import { useVisitHistory } from './VisitHistory';
import { useResource } from './hooks';
import { ApiError } from './Feedback';
import { WorldLocationNavigator } from './World';
import styles from './Shell.module.css';

export type CampaignWorkspaceValue = { campaign: Campaign; permissions: Permissions; lastKnownPermissions: Permissions; permissionsLoading?: boolean; mode: 'gm' | 'player'; reloadCampaign: () => void; reloadPermissions: () => void; updateCampaign: (campaign: Campaign) => void };
const CampaignContext = createContext<CampaignWorkspaceValue | null>(null);
export const CampaignLocationNavigatorContext = createContext(false);
export const useCampaignWorkspace = () => { const value = useContext(CampaignContext); if (!value) throw new Error('useCampaignWorkspace requires campaign route'); return value; };
export const useOptionalCampaignWorkspace = () => useContext(CampaignContext);
const CampaignShell: React.FC<{ campaignHeaderTarget?: HTMLElement | null }> = ({ campaignHeaderTarget }) => {
  const { groupId = '' } = useParams();
  const id = Number(groupId);
  const { api, path, sessionKey, navigate } = useWorkspace();
  const { visitGroup } = useVisitHistory();
  const location = useLocation();
  const [navigatorSelected, setNavigatorSelected] = useState(false);
  const [mobileNavigatorOpen, setMobileNavigatorOpen] = useState(false);
  const [navigatorWidth, setNavigatorWidth] = useState(240);
  const [navigatorCollapsed, setNavigatorCollapsed] = useState(false);
  const [mobileNavigatorCollapsed, setMobileNavigatorCollapsed] = useState(false);
  const [loadedStorageKey, setLoadedStorageKey] = useState('');
  const [isMobile, setIsMobile] = useState(false);
  const campaignSelectId = React.useId();
  const modeSelectId = React.useId();
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<unknown>();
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
  const mode: 'gm' | 'player' = location.pathname.includes('/gm/') ? 'gm' : 'player';
  const locationsPath = path(`/${id}/${mode}/world/locations`);
  const isLocationRoute = location.pathname === locationsPath || location.pathname.startsWith(`${locationsPath}/`);
  const navigatorActive = navigatorSelected || isLocationRoute;
  const storageKey = `tdn:campaign-navigator:${sessionKey}:${id}:${mode}`;
  const previousPath = useRef(location.pathname);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 768px)');
    const update = () => {
      setIsMobile(query.matches);
      setMobileNavigatorOpen(query.matches && location.pathname === locationsPath);
    };
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [location.pathname, locationsPath]);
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
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    setMobileNavigatorOpen(isMobile && location.pathname === locationsPath);
    if (!isLocationRoute) setNavigatorSelected(false);
  }, [location.pathname, isLocationRoute, locationsPath, isMobile]);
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
  const keepWorldReaderOpen = location.pathname.includes(`/${id}/gm/world`);
  const systemRulesPath = path(`/${id}/gm/system/rules`);
  const keepSystemRulesReaderOpen = location.pathname === systemRulesPath || location.pathname.startsWith(`${systemRulesPath}/`);
  if (mode === 'gm' && !keepWorldReaderOpen && !keepSystemRulesReaderOpen && !permission.loading && !permission.error && !permission.data.canWrite) return <Navigate to={path(`/${id}/player/characters`)} replace />;
  const effective = permission.data;
  const canEnterGm = effective.canWrite;
  const targetMode = (next: 'gm' | 'player') => path(`/${id}/${next === 'gm' ? 'gm/overview' : 'player/characters'}`);
  const switchMode = async (target: 'gm' | 'player') => {
    if (target === mode || busy.current || permission.loading || permission.error) return;
      const sheetRoute = location.pathname.match(/\/(?:gm|player)\/characters\/([^/]+)(?:\/(page_[1-9]\d*|overview|stats|all-stats|inventory|skills|content))?$/);
    if (!sheetRoute) { navigate(targetMode(target)); return; }
    busy.current = true; const current = ++sequence.current; const pathname = location.pathname; setSwitchBusy(true); setSwitchError(undefined);
    try {
      const access = await api.characterPermissions(id, decodeURIComponent(sheetRoute[1]));
      if (mounted.current && sequence.current === current && route.current === pathname) {
        if (target === 'gm' && !canEnterGm) navigate(targetMode(target));
         else if (access.canRead || access.canWrite) {
            const page = sheetRoute[2]?.startsWith('page_') || sheetRoute[2] === 'content' ? `/${sheetRoute[2]}` : '';
           navigate(path(`/${id}/${target}/characters/${encodeURIComponent(decodeURIComponent(sheetRoute[1]))}${page}`));
         }
        else navigate(targetMode(target));
      }
    } catch (error) {
      const status = (error as { status?: number })?.status;
      if (mounted.current && sequence.current === current && route.current === pathname) {
        if (status === 403 || status === 404) navigate(targetMode(target));
        else setSwitchError(error);
      }
    } finally { if (mounted.current && sequence.current === current) { busy.current = false; setSwitchBusy(false); } }
  };
  const changeCampaign = async (next: number) => {
    if (busy.current) return;
    busy.current = true; const current = ++sequence.current; const pathname = location.pathname; setSwitchBusy(true); setSwitchError(undefined);
    try { const access = await api.campaignPermissions(next); if (mounted.current && sequence.current === current && route.current === pathname) { navigate(path(`/${next}/${mode === 'gm' && access.canWrite ? 'gm/overview' : 'player/characters'}`)); } }
    catch (error) { if (mounted.current && sequence.current === current && route.current === pathname) setSwitchError(error); }
    finally { if (mounted.current && sequence.current === current) { busy.current = false; setSwitchBusy(false); } }
  };
  const nav: [string, string][] = mode === 'gm' ? [['Обзор', 'gm/overview'], ['Мир', 'gm/world'], ['Каталог', 'gm/catalog'], ['Система', 'gm/system'], ['Управление', 'gm/settings']] : [['Мой персонаж', 'player/characters'], ['Мир', 'player/world'], ['Каталог', 'player/catalog'], ['Система', 'player/system']];
  const sectionIcons: Record<string, NavigationIconName> = {
    'gm/overview': 'home',
    'gm/world/characters': 'people',
    'gm/system': 'document',
    'gm/catalog': 'document',
    'gm/world': 'document',
    'gm/settings': 'settings',
    'player/characters': 'people',
    'player/catalog': 'document',
    'player/world': 'document',
    'player/system': 'document',
  };
  const campaignNavigation: BottomNavigationItem[] = nav.map(([label, route]) => {
    const to = path(`/${id}/${route}`);
    if (route.endsWith('/world')) return {
      id: route,
      label: 'Локации',
      icon: <NavigationIcon name={sectionIcons[route]} />,
      active: navigatorActive,
      onClick: () => { setNavigatorSelected(true); setMobileNavigatorOpen(true); },
    };
    return {
      id: route,
      label,
      icon: <NavigationIcon name={sectionIcons[route]} />,
      to,
      active: location.pathname === to || location.pathname.startsWith(`${to}/`),
    };
  });
   const mobileItems = campaignNavigation;
   const mobileNavigationKey = `${id}:${mode}:campaign`;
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
    {effective.canWrite && <Field label="Окружение" htmlFor={modeSelectId}>
      <Select variant="single-line" id={modeSelectId} value={mode} disabled={switchBusy || permission.loading || Boolean(permission.error)} aria-busy={switchBusy || undefined} onChange={event => { void switchMode(event.target.value as 'gm' | 'player'); }}>
        <option value="gm">Пространство мастера</option>
        <option value="player">Пространство игрока</option>
      </Select>
    </Field>}
  </>;
  const campaignSelectorsInHeader = campaignHeaderTarget
    ? createPortal(campaignSelectors, campaignHeaderTarget)
    : null;
  return <CampaignContext.Provider value={{ campaign: campaign.data, permissions: effective, lastKnownPermissions: permission.data, permissionsLoading: permission.loading || Boolean(permission.error), mode, reloadCampaign: campaign.reload, reloadPermissions: permission.reload, updateCampaign }}>
     <WorkspaceLayout fluid bounded className={`${styles.layout} ${campaignHeaderTarget === undefined ? styles.standalone : ''}`} navigation={
       <SectionNav aria-label="Разделы кампании" variant="rail" hideOnMobile className={styles.rail} items={nav.map(([label, route]) => {
         const to = path(`/${id}/${route}`);
         const active = route.endsWith('/world') ? navigatorActive : location.pathname === to || location.pathname.startsWith(`${to}/`);
         if (route.endsWith('/world')) return { label, icon: <NavigationIcon name={sectionIcons[route]} />, active, onClick: () => setNavigatorSelected(true) };
         return { label, icon: <NavigationIcon name={sectionIcons[route]} />, to, active, onClick: () => setNavigatorSelected(false) };
       })} />
      } mobileNavigation={<BottomNavigation key={mobileNavigationKey} aria-label="Навигация кампании на телефоне" items={mobileItems} />}>
      <CampaignLocationNavigatorContext.Provider value={navigatorActive}>
         {campaignHeaderTarget && campaignSelectorsInHeader && <div className={styles.campaignSelectors}>{campaignSelectorsInHeader}</div>}
        <div className={styles.workspace}>
          {navigatorActive && <div className={[styles.desktopNavigator, mobileNavigatorOpen && styles.mobileNavigator].filter(Boolean).join(' ')}>
            <NavigatorPanel
              title="Локации"
              width={navigatorWidth}
              collapsed={isMobile ? mobileNavigatorCollapsed : navigatorCollapsed}
              onWidthChange={setNavigatorWidth}
              onCollapsedChange={isMobile ? setMobileNavigatorCollapsed : setNavigatorCollapsed}
              actions={isMobile && mobileNavigatorOpen && location.pathname !== locationsPath ? <Button className={styles.mobileBack} size="small" variant="ghost" onClick={() => setMobileNavigatorOpen(false)}>К странице</Button> : undefined}
              compact={isMobile}
            >
              <WorldLocationNavigator />
            </NavigatorPanel>
          </div>}
          <main className={[styles.workArea, mobileNavigatorOpen && styles.hiddenOnMobile].filter(Boolean).join(' ')}>
            {Boolean(permission.error) && <ApiError error={permission.error} onRetry={permission.reload} />}{Boolean(switchError) && <ApiError error={switchError} />}<Outlet />
          </main>
        </div>
      </CampaignLocationNavigatorContext.Provider>
    </WorkspaceLayout>
  </CampaignContext.Provider>;
};
const Shell: React.FC<{ campaignHeaderTarget?: HTMLElement | null }> = ({ campaignHeaderTarget }) => { const { groupId = '' } = useParams(); return <CampaignShell key={groupId} campaignHeaderTarget={campaignHeaderTarget} />; };
export default Shell;
