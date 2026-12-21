import type { CampaignSectionId } from './CampaignNavigator';
import type { WorkspaceMode } from './WorkspacePageRequest';

const VERSION = 1;
const sections: readonly CampaignSectionId[] = ['overview', 'characters', 'bestiary', 'world', 'calendar', 'catalog', 'system', 'management', 'adventure', 'diary', 'journal', 'reference'];
export type CampaignNavigationSnapshot = {
  lastSection?: CampaignSectionId;
  expansions: Partial<Record<CampaignSectionId, string[]>>;
  scroll: Partial<Record<CampaignSectionId, number>>;
};
const empty = (): CampaignNavigationSnapshot => ({ expansions: {}, scroll: {} });
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
export const campaignNavigationStorageKey = (sessionKey: string, campaignId: number, mode: WorkspaceMode) =>
  `tdn:campaign-navigation-state:${VERSION}:${encodeURIComponent(sessionKey)}:${campaignId}:${mode}`;

export function readCampaignNavigation(sessionKey: string, campaignId: number, mode: WorkspaceMode): CampaignNavigationSnapshot {
  try {
    const raw = window.localStorage.getItem(campaignNavigationStorageKey(sessionKey, campaignId, mode));
    if (!raw) return empty();
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.version !== VERSION) return empty();
    const result = empty();
    if (sections.includes(value.lastSection as CampaignSectionId)) result.lastSection = value.lastSection as CampaignSectionId;
    for (const section of sections) {
      const groups = record(value.expansions) ? value.expansions[section] : undefined;
      if (Array.isArray(groups)) result.expansions[section] = [...new Set(groups.filter((id): id is string => typeof id === 'string' && id.length > 0))];
      const scroll = record(value.scroll) ? value.scroll[section] : undefined;
      if (typeof scroll === 'number' && Number.isFinite(scroll) && scroll >= 0) result.scroll[section] = scroll;
    }
    return result;
  } catch { return empty(); }
}

export function patchCampaignNavigation(
  sessionKey: string, campaignId: number, mode: WorkspaceMode, patch: Partial<CampaignNavigationSnapshot>,
) {
  const key = campaignNavigationStorageKey(sessionKey, campaignId, mode);
  try {
    const current = readCampaignNavigation(sessionKey, campaignId, mode);
    const next = { ...current, ...patch, expansions: { ...current.expansions, ...patch.expansions }, scroll: { ...current.scroll, ...patch.scroll } };
    const serialized = JSON.stringify({ version: VERSION, ...next });
    if (window.localStorage.getItem(key) !== serialized) window.localStorage.setItem(key, serialized);
  } catch {}
}
