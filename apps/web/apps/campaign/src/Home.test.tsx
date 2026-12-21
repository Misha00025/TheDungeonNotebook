import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';
import { visitHistoryStorageKey } from './workspace/VisitHistory';
import type { HubRemoteProps } from '@tdn/shared';

const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const campaign = (id: number) => ({ id, name: `Campaign ${id}`, metadataRevision: 1 });
const permissions = (canWrite: boolean) => ({ canRead: true, canWrite, canManageAccess: false });
const makeAuth = (request: (url: string, options?: RequestInit) => Promise<Response>, userId = 4) => ({
  status: 'authenticated', authenticated: true, userId, error: null,
  config: { BFF_BASE: '/bff', API_BASE: '/bff/api' }, request,
  login: vi.fn(), logout: vi.fn(), refreshSession: vi.fn(),
}) as unknown as HubRemoteProps['auth'];

describe('Home recent groups', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => { vi.restoreAllMocks(); window.localStorage.clear(); });

  it('resolves accessible recent groups to their available destinations', async () => {
    window.localStorage.setItem(visitHistoryStorageKey('4'), JSON.stringify({ groupIds: [12, 13, 14] }));
    const request = vi.fn(async (url: string) => {
      if (url === '/api/campaigns/12') return response(campaign(12));
      if (url === '/api/campaigns/12/permissions') return response({ canRead: false, canWrite: false, canManageAccess: false });
      if (url === '/api/campaigns/13') return response(campaign(13));
      if (url === '/api/campaigns/13/permissions') return response(permissions(true));
      if (url === '/api/campaigns/14') return response(campaign(14));
      if (url === '/api/campaigns/14/permissions') return response({ canRead: false, canWrite: false, canManageAccess: false });
      throw new Error(`Unexpected request: ${url}`);
    });

    render(<MemoryRouter initialEntries={['/groups']}><Home auth={makeAuth(request)} /></MemoryRouter>);
    const groupLink = await screen.findByRole('link', { name: /Campaign 13/ });
    expect(groupLink).toHaveAttribute('href', '/groups/13/gm/workspace');
    await waitFor(() => expect(request.mock.calls.some(([url]) => url === '/api/campaigns/12/permissions')).toBe(true));
    expect(request.mock.calls.some(([url]) => url === '/api/campaigns/13/permissions')).toBe(true);
    expect(request.mock.calls.some(([url]) => url === '/api/campaigns/14/permissions')).toBe(true);
    expect(screen.queryByRole('link', { name: 'Campaign 12' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Campaign 14' })).not.toBeInTheDocument();
    expect(request.mock.calls.some(([url]) => url.includes('/characters'))).toBe(false);
  });
});
