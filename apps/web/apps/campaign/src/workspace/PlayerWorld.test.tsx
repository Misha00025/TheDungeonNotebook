import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlayerWorld from './PlayerDiary';

const api = vi.hoisted(() => ({
  listCharacters: vi.fn(),
  characterPermissions: vi.fn(),
  listMaterials: vi.fn(),
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api, path: (relative = '') => `/groups${relative}`, navigate: vi.fn(), sessionKey: 'session' }),
}));

vi.mock('./Shell', () => ({
  useCampaignWorkspace: () => ({
    campaign: { id: 12 },
    mode: 'player',
    permissions: { canRead: true, canWrite: false, canManageAccess: false },
    permissionsLoading: false,
    reloadPermissions: vi.fn(),
  }),
}));

vi.mock('./WorkspaceDisplay', () => ({
  usePlayerLinkedDetails: () => ({ show: vi.fn() }),
}));

describe('Player World', () => {
  beforeEach(() => {
    Object.values(api).forEach(method => method.mockReset());
    api.listCharacters.mockResolvedValue([
      { id: 'writable', campaignId: 12, name: 'Writable hero', importance: 'Key', metadataRevision: 1 },
      { id: 'denied', campaignId: 12, name: 'Denied hero', importance: 'Key', metadataRevision: 1 },
    ]);
    api.characterPermissions.mockImplementation(async (_campaignId: number, id: string) => ({
      canRead: false,
      canWrite: id === 'writable',
      canManageAccess: false,
    }));
    api.listMaterials.mockImplementation(async (_campaignId: number, kind: string) => kind === 'locations'
      ? [
          { id: 'published', campaignId: 12, kind: 'locations', title: 'Published place', description: '', tags: [], isPublished: true, metadataRevision: 1 },
          { id: 'draft', campaignId: 12, kind: 'locations', title: 'Draft place', description: '', tags: [], isPublished: false, metadataRevision: 1 },
        ]
      : []);
  });

  it('shows characters with read or write access and published world materials only', async () => {
    render(
      <MemoryRouter initialEntries={['/groups/12/player/world']}>
        <Routes>
          <Route path="/groups/:groupId/player/world" element={<PlayerWorld />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Writable hero')).toBeInTheDocument();
    expect(await screen.findByText('Published place')).toBeInTheDocument();
    expect(screen.queryByText('Denied hero')).not.toBeInTheDocument();
    expect(screen.queryByText('Draft place')).not.toBeInTheDocument();
  });
});
