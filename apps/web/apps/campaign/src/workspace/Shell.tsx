import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { Field, NavigationIcon, Notification, SectionNav, Select, StatePanel, WorkspaceLayout } from '@tdn/shared';
import type { Campaign, MaterialKind, Permissions } from './types';
import type { CatalogKind } from './catalogTypes';
import { CatalogDirectoryActivationContext, CatalogDirectoryProvider } from './CatalogDirectory';
import { CatalogCreateProvider } from './CatalogCreate';
import { useAcceptedLocation, useWorkspace } from './Workspace';
import { useVisitHistory } from './VisitHistory';
import { useResource } from './hooks';
import { ApiError } from './Feedback';
import CampaignNavigator, { CampaignMobileNavigation, getCampaignSections } from './CampaignNavigator';
import type { CampaignSectionId } from './CampaignNavigator';
import { WorldMaterialDeletionProvider, useWorldMaterialDeletion } from './WorldMaterialDeletion';
import { CatalogDeletionProvider, useCatalogDeletion } from './CatalogDeletion';
import type { CatalogDeletionRef } from './CatalogDeletion';
import { CharacterDeletionProvider, useCharacterDeletion } from './CharacterDeletion';
import type { CharacterDeletionRef } from './CharacterDeletion';
import { MaterialMetadataChangesProvider } from './MaterialMetadataChanges';
import { campaignWorkspacePath, materialPath, sameWorldMaterialRef } from './WorldMaterialRef';
import type { WorldMaterialRef, WorldMaterialSection } from './WorldMaterialRef';
import { ViewDirectoryProvider, viewAssignmentsPath, viewCollectionPath } from './ViewDirectory';
import { ViewDeletionProvider, ViewDeletionRouteAdapter } from './ViewDeletion';
import styles from './Shell.module.css';

export type CampaignWorkspaceValue = { campaign: Campaign; permissions: Permissions; lastKnownPermissions: Permissions; permissionsLoading?: boolean; mode: 'gm' | 'player'; reloadCampaign: () => void; reloadPermissions: () => void; updateCampaign: (campaign: Campaign) => void };
const CampaignContext = createContext<CampaignWorkspaceValue | null>(null);
export const CampaignLocationNavigatorContext = createContext(false);
export const CampaignNavigatorContext = createContext(false);
export const CampaignMobileNavigatorContext = createContext(false);
export const useCampaignWorkspace = () => { const value = useContext(CampaignContext); if (!value) throw new Error('useCampaignWorkspace requires campaign route'); return value; };
export const useOptionalCampaignWorkspace = () => useContext(CampaignContext);

const WorldMaterialDeletionRouteAdapter: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { mode } = useCampaignWorkspace();
  const { path, navigate, sessionKey } = useWorkspace();
  const accepted = useAcceptedLocation();
  const deletion = useWorldMaterialDeletion();
  const handledEvent = useRef<number | undefined>(undefined);
  const findAcceptedMaterial = useCallback((): WorldMaterialRef | undefined => {
    const kinds: { kind: MaterialKind; section: WorldMaterialSection }[] = [
      { kind: 'lore', section: 'world' },
      { kind: 'locations', section: 'world' },
      { kind: 'organizations', section: 'world' },
      { kind: 'rules', section: 'system' },
    ];
    for (const { kind, section } of kinds) {
      const prefix = `${path(materialPath(campaignId, mode, section, kind))}/`;
      if (!accepted.pathname.startsWith(prefix)) continue;
      const encodedId = accepted.pathname.slice(prefix.length);
      if (!encodedId || encodedId.includes('/')) return undefined;
      try {
        return { campaignId, kind, materialId: decodeURIComponent(encodedId) };
      } catch {
        return undefined;
      }
    }
    return undefined;
  }, [accepted.pathname, campaignId, mode, path]);

  useEffect(() => {
    const event = deletion.confirmed;
    if (!event || handledEvent.current === event.id) return;
    handledEvent.current = event.id;
    if (event.scope !== `${sessionKey}:${campaignId}`) return;
    const activeMaterial = findAcceptedMaterial();
    if (activeMaterial && sameWorldMaterialRef(activeMaterial, event.ref)) {
      navigate(path(campaignWorkspacePath(event.ref.campaignId, mode)), { replace: true });
    }
  }, [campaignId, deletion.confirmed, findAcceptedMaterial, mode, navigate, path, sessionKey]);

  return null;
};

const CatalogDeletionRouteAdapter: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { mode } = useCampaignWorkspace();
  const { path, navigate, sessionKey } = useWorkspace();
  const accepted = useAcceptedLocation();
  const deletion = useCatalogDeletion();
  const handledEvent = useRef<number | undefined>(undefined);
  const activeEntry = useCallback((): CatalogDeletionRef | undefined => {
    for (const [kind, segment] of [['Item', 'items'], ['Skill', 'skills']] as const) {
      const prefix = path(`/${campaignId}/${mode}/catalog/${segment}/`);
      if (!accepted.pathname.startsWith(prefix)) continue;
      const encodedId = accepted.pathname.slice(prefix.length);
      if (!encodedId || encodedId.includes('/')) return undefined;
      try {
        return { campaignId, kind, entryId: decodeURIComponent(encodedId) };
      } catch {
        return undefined;
      }
    }
    return undefined;
  }, [accepted.pathname, campaignId, mode, path]);

  useEffect(() => {
    const event = deletion.confirmed;
    if (!event || handledEvent.current === event.id) return;
    handledEvent.current = event.id;
    if (event.scope !== `${sessionKey}:${campaignId}:${mode}`) return;
    const current = activeEntry();
    if (current && current.campaignId === event.ref.campaignId && current.kind === event.ref.kind && current.entryId === event.ref.entryId) {
      navigate(path(campaignWorkspacePath(campaignId, mode)), { replace: true });
    }
  }, [activeEntry, campaignId, deletion.confirmed, mode, navigate, path, sessionKey]);

  return null;
};

const CharacterDeletionRouteAdapter: React.FC<{ campaignId: number }> = ({ campaignId }) => {
  const { mode } = useCampaignWorkspace();
  const { path, navigate, sessionKey } = useWorkspace();
  const accepted = useAcceptedLocation();
  const deletion = useCharacterDeletion();
  const handledEvent = useRef<number | undefined>(undefined);
  const activeCharacter = useCallback((): CharacterDeletionRef | undefined => {
    const prefix = path(`/${campaignId}/${mode}/characters/`);
    if (!accepted.pathname.startsWith(prefix)) return undefined;
    const encodedId = accepted.pathname.slice(prefix.length).split('/')[0];
    if (!encodedId) return undefined;
    try {
      return { campaignId, characterId: decodeURIComponent(encodedId) };
    } catch {
      return undefined;
    }
  }, [accepted.pathname, campaignId, mode, path]);

  useEffect(() => {
    const event = deletion.confirmed;
    if (!event || handledEvent.current === event.id) return;
    handledEvent.current = event.id;
    if (event.scope !== `${sessionKey}:${campaignId}:${mode}`) return;
    const current = activeCharacter();
    if (current && current.campaignId === event.ref.campaignId && current.characterId === event.ref.characterId) {
      navigate(path(campaignWorkspacePath(campaignId, mode)), { replace: true });
    }
  }, [activeCharacter, campaignId, deletion.confirmed, mode, navigate, path, sessionKey]);

  return null;
};

const CampaignShell: React.FC<{ campaignHeaderTarget?: HTMLElement | null }> = ({ campaignHeaderTarget }) => {
  const { groupId = '' } = useParams();
  const id = Number(groupId);
  const { api, path, sessionKey, navigate } = useWorkspace();
  const { visitGroup } = useVisitHistory();
  const location = useLocation();
  const accepted = useAcceptedLocation();
  const [mobileNavigatorOpen, setMobileNavigatorOpen] = useState(false);
  const [navigatorWidth, setNavigatorWidth] = useState(240);
  const [navigatorCollapsed, setNavigatorCollapsed] = useState(false);
  const [loadedStorageKey, setLoadedStorageKey] = useState('');
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches);
  const campaignSelectId = React.useId();
  const modeSelectId = React.useId();
  const [switchBusy, setSwitchBusy] = useState(false);
  const [switchError, setSwitchError] = useState<unknown>();
  const initialMobileSetup = useRef(false);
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
  const mode: 'gm' | 'player' = accepted.pathname.includes('/gm/') ? 'gm' : 'player';
  const viewsPath = path(viewCollectionPath(id));
  const acceptedPathname = accepted.pathname.replace(/\/+$/, '') || '/';
  const viewDirectoryRouteEnabled = mode === 'gm' && (
    acceptedPathname.startsWith(`${viewsPath}/`)
    || acceptedPathname === path(viewAssignmentsPath(id))
  );
  const acceptedWorldListPath = ['lore', 'locations', 'organizations'].some(kind =>
    accepted.pathname === path(`/${id}/${mode}/world/${kind}`),
  );
  const navigationScope = `${sessionKey}:${id}:${mode}`;
  const catalogKindForPath = (pathname: string): CatalogKind | undefined => {
    const itemPath = path(`/${id}/${mode}/catalog/items`);
    const skillPath = path(`/${id}/${mode}/catalog/skills`);
    if (pathname === itemPath || pathname.startsWith(`${itemPath}/`)) return 'Item';
    if (pathname === skillPath || pathname.startsWith(`${skillPath}/`)) return 'Skill';
    return undefined;
  };
  const catalogRouteKind = catalogKindForPath(accepted.pathname);
  const [catalogActivation, setCatalogActivation] = useState<{ scope: string; kinds: Set<CatalogKind> }>({
    scope: navigationScope,
    kinds: new Set(catalogRouteKind ? [catalogRouteKind] : []),
  });
  const activeCatalogKinds = catalogActivation.scope === navigationScope
    ? new Set([...catalogActivation.kinds, ...(catalogRouteKind ? [catalogRouteKind] : [])])
    : new Set(catalogRouteKind ? [catalogRouteKind] : []);
  const activateCatalogKind = useCallback((kind: CatalogKind) => setCatalogActivation(current => {
    if (current.scope === navigationScope && current.kinds.has(kind)) return current;
    const kinds = new Set(current.scope === navigationScope ? current.kinds : []);
    kinds.add(kind);
    return { scope: navigationScope, kinds };
  }), [navigationScope]);
  const sections = getCampaignSections(mode, permission.data?.canWrite ?? false);
  const routeSection = accepted.pathname.includes(`/${id}/gm/overview`)
    ? 'overview'
    : accepted.pathname.includes(`/${id}/${mode}/characters`) || accepted.pathname.includes(`/${id}/gm/characters`)
      ? 'characters'
      : accepted.pathname.includes(`/${id}/${mode}/world`)
        ? 'world'
        : accepted.pathname.includes(`/${id}/${mode}/catalog`)
          ? 'catalog'
          : accepted.pathname.includes(`/${id}/${mode}/system`)
            ? 'system'
            : accepted.pathname.includes(`/${id}/gm/settings`)
              ? 'management'
              : mode === 'gm' ? 'overview' : 'characters';
  const [sectionState, setSectionState] = useState<{ scope: string; section: CampaignSectionId }>({ scope: navigationScope, section: routeSection });
  const selectedSection = sectionState.scope === navigationScope ? sectionState.section : routeSection;
  const storageKey = `tdn:campaign-navigator:${sessionKey}:${id}:${mode}`;
  useEffect(() => {
    const query = window.matchMedia('(max-width: 768px)');
    const update = () => {
      setIsMobile(query.matches);
      if (!initialMobileSetup.current) {
        initialMobileSetup.current = true;
        if (query.matches && acceptedWorldListPath) setMobileNavigatorOpen(true);
      }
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
    if (sectionState.scope !== navigationScope) setSectionState({ scope: navigationScope, section: routeSection });
  }, [sectionState.scope, navigationScope, routeSection]);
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
  const selectSection = (section: CampaignSectionId) => {
    setSectionState({ scope: navigationScope, section });
    setMobileNavigatorOpen(true);
  };
  const showWork = () => setMobileNavigatorOpen(false);
  return <CampaignContext.Provider value={{ campaign: campaign.data, permissions: effective, lastKnownPermissions: permission.data, permissionsLoading: permission.loading || Boolean(permission.error), mode, reloadCampaign: campaign.reload, reloadPermissions: permission.reload, updateCampaign }}>
    <MaterialMetadataChangesProvider key={`${sessionKey}:${id}:${mode}`} scope={`${sessionKey}:${id}:${mode}`}>
    <WorldMaterialDeletionProvider key={`${sessionKey}:${id}`} campaignId={id} scope={`${sessionKey}:${id}`} reloadPermissions={permission.reload}>
    <WorldMaterialDeletionRouteAdapter campaignId={id} />
    <CatalogDeletionProvider key={`${sessionKey}:${id}:${mode}:catalog-delete`} campaignId={id} scope={`${sessionKey}:${id}:${mode}`} reloadPermissions={permission.reload}>
    <CatalogDeletionRouteAdapter campaignId={id} />
    <CharacterDeletionProvider key={`${sessionKey}:${id}:${mode}:character-delete`} campaignId={id} scope={`${sessionKey}:${id}:${mode}`} reloadPermissions={permission.reload}>
    <CharacterDeletionRouteAdapter campaignId={id} />
    <CatalogDirectoryActivationContext.Provider value={activateCatalogKind}>
    <CatalogCreateProvider key={navigationScope}>
    <CatalogDirectoryProvider scope={`${sessionKey}:${id}:${mode}:Item`} campaignId={id} kind="Item" enabled={activeCatalogKinds.has('Item')}>
    <CatalogDirectoryProvider scope={`${sessionKey}:${id}:${mode}:Skill`} campaignId={id} kind="Skill" enabled={activeCatalogKinds.has('Skill')}>
      <WorkspaceLayout fluid bounded className={`${styles.layout} ${campaignHeaderTarget === undefined ? styles.standalone : ''}`} navigation={
         <SectionNav aria-label="Разделы кампании" variant="rail" rowOnMobile className={styles.rail} items={sections.map(section => ({
          label: section.label,
          icon: <NavigationIcon name={section.icon} />,
          active: selectedSection === section.id,
          onClick: () => selectSection(section.id),
        }))} />
        } mobileNavigationLayout="row" mobileNavigationVisible={mobileNavigatorOpen} mobileNavigation={<CampaignMobileNavigation mobileNavigatorOpen={mobileNavigatorOpen} onShowSections={() => setMobileNavigatorOpen(true)} onShowWork={showWork} />}>
       <CampaignLocationNavigatorContext.Provider value={selectedSection === 'world'}>
          {campaignHeaderTarget && campaignSelectorsInHeader && <div className={styles.campaignSelectors}>{campaignSelectorsInHeader}</div>}
          <ViewDirectoryProvider key={navigationScope} campaignId={id} scope={`${sessionKey}:${id}:gm`} routeEnabled={viewDirectoryRouteEnabled}>
             <ViewDeletionProvider campaignId={id}>
               <ViewDeletionRouteAdapter campaignId={id} />
              <CampaignNavigator
                campaignId={id}
                mode={mode}
                sections={sections}
                selectedSection={selectedSection}
                onSelectSection={selectSection}
                isMobile={isMobile}
                mobileNavigatorOpen={mobileNavigatorOpen}
                onShowWork={showWork}
                width={navigatorWidth}
                collapsed={navigatorCollapsed}
                onWidthChange={setNavigatorWidth}
                onCollapsedChange={setNavigatorCollapsed}
              >
                {Boolean(permission.error) && <ApiError error={permission.error} onRetry={permission.reload} />}
                {Boolean(switchError) && <ApiError error={switchError} />}
                <Outlet />
              </CampaignNavigator>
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
const Shell: React.FC<{ campaignHeaderTarget?: HTMLElement | null }> = ({ campaignHeaderTarget }) => { const { groupId = '' } = useParams(); return <CampaignShell key={groupId} campaignHeaderTarget={campaignHeaderTarget} />; };
export default Shell;
