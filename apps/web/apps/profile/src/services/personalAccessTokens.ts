import { makeAuthenticatedRequest } from '@tdn/shared';

export type PersonalAccessToken = {
  id: string;
  name: string;
  createdAt: string;
  campaignId: number | null;
  permissions: string[];
};

export type CampaignOption = { id: number; name: string };
export type Permission = 'characters.read' | 'characters.create' | 'characters.update' | 'characters.delete'
  | 'world.read' | 'world.create' | 'world.update' | 'world.delete'
  | 'system.read' | 'system.create' | 'system.update' | 'system.delete'
  | 'catalog.read' | 'catalog.create' | 'catalog.update' | 'catalog.delete';

export type CreatedPersonalAccessToken = PersonalAccessToken & { token: string };

export class PersonalAccessTokenApiError extends Error {
  constructor(readonly status: number) {
    super('Personal access token request failed');
    this.name = 'PersonalAccessTokenApiError';
  }
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await makeAuthenticatedRequest(path, init);
  if (!response.ok) throw new PersonalAccessTokenApiError(response.status);
  return response;
}

export const personalAccessTokensApi = {
  async list(): Promise<PersonalAccessToken[]> {
    return (await request('/account/pats')).json();
  },
  async create(payload: { name: string; campaignId: number | null; permissions: Permission[] }): Promise<CreatedPersonalAccessToken> {
    return (await request('/account/pats', { method: 'POST', body: JSON.stringify(payload) })).json();
  },
  async update(id: string, permissions: Permission[]): Promise<void> {
    await request(`/account/pats/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ permissions }) });
  },
  async revoke(id: string): Promise<void> {
    await request(`/account/pats/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async campaigns(): Promise<CampaignOption[]> {
    const response = await request('/api/campaigns');
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error('Invalid campaigns response');
    return data.filter((item): item is { id: number; name: string } =>
      item !== null && typeof item === 'object' && typeof item.id === 'number' && typeof item.name === 'string'
    ).map(({ id, name }) => ({ id, name }));
  },
};

export const permissions: { key: Permission; label: string }[] = [
  { key: 'characters.read', label: 'Чтение' },
  { key: 'characters.create', label: 'Создание' },
  { key: 'characters.update', label: 'Изменение' },
  { key: 'characters.delete', label: 'Удаление' },
  { key: 'world.read', label: 'Чтение' },
  { key: 'world.create', label: 'Создание' },
  { key: 'world.update', label: 'Изменение' },
  { key: 'world.delete', label: 'Удаление' },
  { key: 'system.read', label: 'Чтение' },
  { key: 'system.create', label: 'Создание' },
  { key: 'system.update', label: 'Изменение' },
  { key: 'system.delete', label: 'Удаление' },
  { key: 'catalog.read', label: 'Чтение' },
  { key: 'catalog.create', label: 'Создание' },
  { key: 'catalog.update', label: 'Изменение' },
  { key: 'catalog.delete', label: 'Удаление' },
];
