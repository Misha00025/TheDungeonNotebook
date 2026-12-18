import React, { createElement } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AuthenticatedRequest } from '@tdn/shared';
import { createCampaignApi } from './api';
import { JournalRecordPage } from './Journal';
import type { JournalRecord } from './types';

const state = vi.hoisted(() => ({
  api: undefined as unknown,
  calls: [] as Array<{ url: string; options?: RequestInit }>,
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api: state.api, sessionKey: 'test-session' }),
  useDirtyDraft: () => vi.fn(),
}));
vi.mock('./Shell', () => ({
  useCampaignWorkspace: () => ({ permissions: { canRead: true, canWrite: true }, permissionsLoading: false }),
}));
vi.mock('./CharacterDirectory', () => ({
  CharacterDirectoryProvider: ({ children }: { children: React.ReactNode }) => children,
  useCharacterDirectory: () => null,
}));
vi.mock('./useConfirmation', () => ({
  useConfirmation: () => ({ confirm: vi.fn(), dialog: null }),
}));

const record = {
  id: 'record-1',
  revision: 9,
  kind: 'quest',
  title: 'Deliver the letter',
  description: 'Original description',
  parties: {
    first: [{ name: 'Unknown participant' }],
    second: [{ name: 'Requester' }],
  },
  closed: false,
  status: null,
  deadline: null,
  canManage: true,
} satisfies JournalRecord;

const jsonResponse = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200,
  headers: { 'Content-Type': 'application/json' },
});

it('preserves the untouched participant on description edits', async () => {
  state.calls = [];
  const request = vi.fn(async (url: string, options?: RequestInit) => {
    state.calls.push({ url, options });
    return options?.method === 'PATCH'
      ? jsonResponse({ ...record, revision: 10, description: 'Updated description' })
      : jsonResponse(record);
  });
  state.api = createCampaignApi(request as unknown as AuthenticatedRequest);

  render(createElement(JournalRecordPage, { campaignId: 7, sessionKey: 'test-session', mode: 'gm', recordId: record.id }));

  fireEvent.click(await screen.findByRole('button', { name: 'Изменить' }));
  fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'Updated description' } });
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

  await waitFor(() => expect(state.calls.some(call => call.options?.method === 'PATCH')).toBe(true));
  const patchCall = state.calls.find(call => call.options?.method === 'PATCH');
  expect(patchCall?.url).toBe('/api/campaigns/7/chronology/records/record-1');
  expect(JSON.parse(String(patchCall?.options?.body))).toEqual({
    expectedRevision: 9,
    description: 'Updated description',
  });
});
