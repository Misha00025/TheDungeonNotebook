import type { MaterialKind } from './types';

export type WorldMaterialSection = 'world' | 'system';

export type WorldMaterialRef = {
  campaignId: number;
  kind: MaterialKind;
  materialId: string;
};

export const materialPath = (
  campaignId: number,
  mode: 'gm' | 'player',
  section: WorldMaterialSection,
  kind: MaterialKind,
  materialId?: string,
) => `/${campaignId}/${mode}/${section}/${kind}${materialId === undefined ? '' : `/${encodeURIComponent(materialId)}`}`;

export const campaignWorkspacePath = (campaignId: number, mode: 'gm' | 'player') =>
  `/${campaignId}/${mode}/workspace`;

export const sameWorldMaterialRef = (left: WorldMaterialRef, right: WorldMaterialRef) =>
  left.campaignId === right.campaignId
  && left.kind === right.kind
  && left.materialId === right.materialId;
