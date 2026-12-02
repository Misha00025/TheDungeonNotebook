import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthenticatedRequest } from '@tdn/shared';
import { createCampaignApi } from './api';
import { WorldCreatePage } from './World';
import { CreateWorldMaterialPage as CreateWorldMaterialForm } from './WorldManagement';
import type { WorldMaterial } from './types';

const shared = vi.hoisted(() => ({
  api: { createMaterial: vi.fn(), updateMaterial: vi.fn() },
  onCreated: vi.fn(),
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api: shared.api, sessionKey: 'test-session' }),
  useDirtyDraft: () => vi.fn(),
}));
vi.mock('./Shell', () => ({
  useCampaignWorkspace: () => ({ mode: 'gm', reloadPermissions: vi.fn() }),
}));

const createdMaterial = {
  id: 'material-1',
  campaignId: 4,
  kind: 'lore' as const,
  title: 'The Old Keep',
  description: 'A forgotten stronghold',
  tags: [],
  isPublished: false,
  metadataRevision: 7,
};
const publishedMaterial = { ...createdMaterial, isPublished: true, metadataRevision: 8 };
const requestId = 'fixed-request-id';

describe('CreateWorldMaterialPage', () => {
  beforeEach(() => {
    Object.values(shared.api).forEach(method => method.mockReset());
    shared.onCreated.mockReset();
    shared.api.createMaterial.mockResolvedValue({ material: createdMaterial, bodyVersion: 'body-v3' });
    shared.api.updateMaterial.mockResolvedValue(publishedMaterial);
  });

  it('creates a material and opens it to players', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(requestId);
    render(
      <CreateWorldMaterialForm
        campaignId={4}
        kind="lore"
        scope="4"
        canWrite
        permissionsLoading={false}
        onCancel={vi.fn()}
        onCreated={shared.onCreated}
      />,
    );

    const openToPlayers = screen.getByLabelText('Открыть игрокам');
    expect(openToPlayers).not.toBeChecked();
    fireEvent.click(openToPlayers);
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'The Old Keep' } });
    fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'A forgotten stronghold' } });
    fireEvent.change(screen.getByLabelText('Текст: Лор'), { target: { value: 'Its halls are silent.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(shared.onCreated).toHaveBeenCalledTimes(1));
    expect(shared.api.createMaterial).toHaveBeenCalledTimes(1);
    expect(shared.api.createMaterial).toHaveBeenCalledWith(4, 'lore', {
      requestId,
      title: 'The Old Keep',
      description: 'A forgotten stronghold',
      tags: [],
      body: 'Its halls are silent.',
    });
    expect(shared.api.createMaterial.mock.calls[0][2]).not.toHaveProperty('isPublished');
    expect(shared.api.updateMaterial).toHaveBeenCalledWith(4, 'lore', 'material-1', {
      title: 'The Old Keep',
      description: 'A forgotten stronghold',
      tags: [],
      isPublished: true,
      expectedRevision: 7,
    });
    expect(shared.api.updateMaterial).toHaveBeenCalledTimes(1);
    expect(shared.onCreated).toHaveBeenCalledWith(publishedMaterial, {
      body: 'Its halls are silent.',
      bodyVersion: 'body-v3',
    });
    vi.restoreAllMocks();
  });

  it('creates and publishes a rule with the stored Markdown and successive revisions', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(requestId);
    const rulePath = '/api/campaigns/4/system/materials/rules';
    const initialRule: WorldMaterial = {
      id: 'rule-1',
      campaignId: 4,
      kind: 'rules' as const,
      title: 'The Oath',
      description: 'A binding promise',
      tags: [],
      isPublished: false,
      metadataRevision: 7,
    };
    let storedRule: WorldMaterial = initialRule;
    let storedBody = '';
    const request = vi.fn(async (url: string, options?: RequestInit) => {
      if (url === rulePath && options?.method === 'POST') {
        const input = JSON.parse(String(options.body)) as { title: string; description: string; tags: string[]; body: string };
        storedRule = { ...initialRule, title: input.title, description: input.description, tags: input.tags };
        storedBody = input.body;
        return new Response(JSON.stringify({ material: storedRule, bodyVersion: 'rule-body-v1' }), { status: 201 });
      }
      if (url === `${rulePath}/rule-1` && options?.method === 'PUT') {
        const input = JSON.parse(String(options.body)) as { title: string; description: string; tags: string[]; isPublished: boolean; expectedRevision: number };
        if (input.expectedRevision !== storedRule.metadataRevision) return new Response('{}', { status: 409 });
        storedRule = {
          ...storedRule,
          title: input.title,
          description: input.description,
          tags: input.tags,
          isPublished: input.isPublished,
          metadataRevision: Number(storedRule.metadataRevision) + 1,
        };
        return new Response(JSON.stringify(storedRule), { status: 200 });
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    const api = createCampaignApi(request as unknown as AuthenticatedRequest);
    shared.api.createMaterial.mockImplementation(api.createMaterial);
    shared.api.updateMaterial.mockImplementation(api.updateMaterial);

    render(
      <WorldCreatePage
        campaignId={4}
        kind="rules"
        sessionKey="test-session"
        canWrite
        permissionsLoading={false}
        onCancel={vi.fn()}
        onCreated={shared.onCreated}
      />,
    );
    fireEvent.click(screen.getByLabelText('Открыть игрокам'));
    fireEvent.change(screen.getByLabelText('Название'), { target: { value: 'The Oath' } });
    fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'A binding promise' } });
    fireEvent.change(screen.getByLabelText('Текст: Правило'), { target: { value: '## The Oath\n\nA promise binds.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(shared.onCreated).toHaveBeenCalledTimes(1));
    expect(request.mock.calls.map(([url, options]) => [url, options?.method ?? 'GET'])).toEqual([
      [rulePath, 'POST'],
      [`${rulePath}/rule-1`, 'PUT'],
    ]);
    expect(storedRule).toEqual({
      ...initialRule,
      title: 'The Oath',
      description: 'A binding promise',
      isPublished: true,
      metadataRevision: 8,
    });
    expect(storedRule.kind).toBe('rules');
    expect(storedBody).toBe('## The Oath\n\nA promise binds.');
    expect(String(request.mock.calls[1][1]?.body)).toContain('"expectedRevision":7');
    expect(shared.onCreated).toHaveBeenCalledWith(storedRule, {
      body: storedBody,
      bodyVersion: 'rule-body-v1',
    });
    vi.restoreAllMocks();
  });
});
