import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import App from './App';
import type { HubRemoteProps } from '@tdn/shared';

const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const campaign = { id: 12, name: 'Campaign 12', metadataRevision: 1 };
const itemId = '2a15b17c-f1b9-4eba-89dd-8123fe123456';
const item = {
  id: itemId,
  campaignId: 12,
  name: 'Starfall tonic',
  creatorUserId: 23,
  isHidden: false,
  quantityUnit: 'Whole',
  allowNegative: false,
  metadataRevision: 1,
};
const description = 'A silver-blue tonic brewed beneath the winter stars, restoring a small amount of health.';
const makeAuth = (request: (url: string) => Promise<Response>) => ({
  status: 'authenticated',
  authenticated: true,
  userId: 4,
  error: null,
  config: { BFF_BASE: '/bff', API_BASE: '/bff/api' },
  request,
  login: vi.fn(),
  logout: vi.fn(),
  refreshSession: vi.fn(),
}) as unknown as HubRemoteProps['auth'];
const CurrentAddress: React.FC = () => {
  const location = useLocation();
  return <output aria-label="Current address">{`${location.pathname}${location.search}`}</output>;
};

describe('shared campaign resource entry', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('opens the saved catalog item for a read-only recipient and returns to the player workspace address', async () => {
    const previousMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const request = vi.fn(async (url: string) => {
      if (url === '/api/campaigns') return response([campaign]);
      if (url === '/api/campaigns/12') return response(campaign);
      if (url === '/api/campaigns/12/permissions') return response({ canRead: true, canWrite: false, canManageAccess: false });
      if (url === `/api/campaigns/12/catalog/items/${itemId}`) return response(item);
      if (url === `/api/campaigns/12/catalog/items/${itemId}/content`) {
        return response({ campaignId: 12, resourceId: itemId, contentRevision: 3, data: { description, attributes: [] } });
      }
      if (url === '/api/campaigns/12/catalog/items/attributes') {
        return response({ campaignId: 12, contentRevision: 1, data: { definitions: [] } });
      }
      if (url === '/api/campaigns/12/catalog/items') return response([item]);
      if (url === '/api/campaigns/12/catalog/items/groups') {
        return response({ campaignId: 12, contentRevision: 1, groups: [] });
      }
      throw new Error(`Unexpected request: ${url}`);
    });

    try {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
          media: query,
          matches: false,
          onchange: null,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }),
      });
      render(
        <MemoryRouter initialEntries={[`/groups/12/resources?type=item&id=${itemId}`]}>
          <Routes>
            <Route path="/groups/*" element={<App auth={makeAuth(request)} />} />
          </Routes>
          <CurrentAddress />
        </MemoryRouter>,
      );

      expect(await screen.findByText(description)).toBeInTheDocument();
      expect(await screen.findByLabelText('Current address')).toHaveTextContent(/^\/groups\/12\/player\/workspace$/);
    } finally {
      if (previousMatchMedia) Object.defineProperty(window, 'matchMedia', previousMatchMedia);
      else Reflect.deleteProperty(window, 'matchMedia');
    }
  });
});
