import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorldMaterialDetail } from './WorldManagement';
import { CampaignApiError } from './api';
import type { WorldMaterial } from './types';

const state = vi.hoisted(() => ({
  api: {
    getMaterial: vi.fn(),
    getMaterialBody: vi.fn(),
    getMaterialSecrets: vi.fn(),
    updateMaterial: vi.fn(),
    updateMaterialBody: vi.fn(),
    updateMaterialSecrets: vi.fn(),
  },
  deletion: {
    observe: vi.fn(() => () => {}),
    cancel: vi.fn(),
    registerOpenRequest: vi.fn(() => () => {}),
    statusFor: vi.fn(() => undefined),
    request: vi.fn(),
  },
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api: state.api, sessionKey: 'account-a' }),
  useDirtyDraft: () => vi.fn(),
}));
vi.mock('./Shell', async importOriginal => {
  const actual = await importOriginal<typeof import('./Shell')>();
  return { ...actual, useCampaignWorkspace: () => ({ reloadPermissions: vi.fn() }) };
});
vi.mock('./WorldMaterialDeletion', async importOriginal => {
  const actual = await importOriginal<typeof import('./WorldMaterialDeletion')>();
  return { ...actual, useWorldMaterialDeletion: () => state.deletion };
});
vi.mock('./MaterialMetadataChanges', () => ({
  useMaterialMetadataChanges: () => ({ publishMetadataChanged: vi.fn() }),
}));
vi.mock('@tdn/shared', async importOriginal => {
  const actual = await importOriginal<typeof import('@tdn/shared')>();
  return {
    ...actual,
    MarkdownEditor: ({ value, onChange, textareaProps }: { value: string; onChange: (value: string) => void; textareaProps?: React.TextareaHTMLAttributes<HTMLTextAreaElement> }) =>
      <textarea {...textareaProps} value={value} onChange={event => onChange(event.target.value)} />,
  };
});

const initialMaterial: WorldMaterial = {
  id: 'material-1',
  campaignId: 4,
  kind: 'lore',
  title: 'Old title',
  description: 'Old description',
  tags: [],
  isPublished: true,
  metadataRevision: 7,
};
const initialBody = { body: 'Old public text', bodyVersion: 'body-v3' };
const initialSecret = { body: 'Old private secret', bodyVersion: 'secret-v2' };

describe('WorldMaterialDetail coordinated save', () => {
  beforeEach(() => {
    Object.values(state.api).forEach(method => method.mockReset());
    Object.values(state.deletion).forEach(method => method.mockClear());
    state.api.getMaterial.mockResolvedValue(initialMaterial);
    state.api.getMaterialBody.mockResolvedValue(initialBody);
    state.api.getMaterialSecrets.mockResolvedValue(initialSecret);
    state.api.updateMaterial.mockImplementation(async (_campaignId, _kind, _id, input) => ({
      ...initialMaterial,
      title: input.title,
      description: input.description,
      metadataRevision: 8,
    }));
    state.api.updateMaterialBody.mockResolvedValue({ body: 'Updated public text', bodyVersion: 'body-v4' });
    state.api.updateMaterialSecrets
      .mockRejectedValueOnce(new CampaignApiError(400, { code: 'invalid', title: 'Invalid', detail: 'Rejected' }))
      .mockResolvedValueOnce({ body: 'Corrected private secret', bodyVersion: 'secret-v3' });
  });

  it('keeps confirmed public writes and the private draft after a rejected secret, then saves only the corrected secret', async () => {
    let storedMaterial = initialMaterial;
    let storedBody = initialBody;
    state.api.updateMaterial.mockImplementation(async (_campaignId, _kind, _id, input) => {
      storedMaterial = { ...storedMaterial, title: input.title, description: input.description, metadataRevision: 8 };
      return storedMaterial;
    });
    state.api.updateMaterialBody.mockImplementation(async (_campaignId, _kind, _id, input) => {
      storedBody = { body: input.body, bodyVersion: 'body-v4' };
      return storedBody;
    });
    render(<WorldMaterialDetail
      material={{ campaignId: 4, kind: 'lore', materialId: 'material-1' }}
      mode="gm"
      scope="4"
      canWrite
      permissionsLoading={false}
      onBack={vi.fn()}
      initialMaterial={initialMaterial}
      initialBody={initialBody}
      renderMaterialHost={parts => <>{parts.actions}{parts.children}</>}
    />);

    fireEvent.click(await screen.findByRole('button', { name: 'Изменить материал' }));
    fireEvent.change(await screen.findByLabelText('Название'), { target: { value: 'New title' } });
    fireEvent.change(screen.getByLabelText('Текст: Лор'), { target: { value: 'Updated public text' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Изменить' }));
    fireEvent.change(await screen.findByLabelText('Секрет для ГМ'), { target: { value: 'Corrected private secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(state.api.updateMaterialSecrets).toHaveBeenCalledTimes(1));
    expect(state.api.updateMaterial).toHaveBeenCalledTimes(1);
    expect(state.api.updateMaterialBody).toHaveBeenCalledTimes(1);
    expect(storedMaterial.title).toBe('New title');
    expect(storedBody.body).toBe('Updated public text');
    expect(screen.getByLabelText('Секрет для ГМ')).toHaveValue('Corrected private secret');

    fireEvent.change(screen.getByLabelText('Секрет для ГМ'), { target: { value: 'Corrected private secret!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => expect(state.api.updateMaterialSecrets).toHaveBeenCalledTimes(2));
    expect(state.api.updateMaterial).toHaveBeenCalledTimes(1);
    expect(state.api.updateMaterialBody).toHaveBeenCalledTimes(1);
    expect(state.api.updateMaterialSecrets.mock.calls[1][3]).toEqual({
      body: 'Corrected private secret!',
      expectedVersion: 'secret-v2',
    });
  });
});
