import type { useWorkspace } from './Workspace';

type CampaignApi = ReturnType<typeof useWorkspace>['api'];

export async function loadPlayerAssignedCharacterIds(api: CampaignApi, campaignId: number, characterIds: string[]) {
  const members = await api.listMembers(campaignId);
  const playerIds = new Set(members.filter(member => !member.isAdmin).map(member => member.userId));
  const rows = await Promise.all(characterIds.map(async characterId => ({
    characterId,
    assignments: await api.listAssignments(campaignId, characterId),
  })));
  return new Set(rows
    .filter(row => row.assignments.some(assignment => assignment.canWrite && playerIds.has(assignment.userId)))
    .map(row => row.characterId));
}
