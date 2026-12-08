import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import PlayerCharacterCatalog from './PlayerCharacterCatalog';
import { playerSelectionKey } from './PlayerCharacterChooser';

const { api } = vi.hoisted(() => ({
  api: {
    listPlayerScreenCharacters: vi.fn(),
    listCharacterEntries: vi.fn(),
    getCatalogAttributes: vi.fn(),
    putCharacterEntryQuantity: vi.fn(),
    listCatalog: vi.fn(),
    getCatalogGroups: vi.fn(),
    getCatalogEntry: vi.fn(),
    getCatalogContent: vi.fn(),
    addCharacterEntry: vi.fn(),
  },
}));

vi.mock('@tdn/shared', async importOriginal => ({
  ...await importOriginal<typeof import('@tdn/shared')>(),
  useAuth: () => ({ userId: 4 }),
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api, sessionKey: '4' }),
  useDirtyDraft: () => {},
}));

vi.mock('./Shell', () => ({
  useCampaignWorkspace: () => ({ campaign: { id: 12 } }),
}));

vi.mock('./WorkspaceDisplay', () => ({
  usePlayerLinkedDetails: () => ({ show: vi.fn() }),
}));

const chosenId = 'abcdef01-2345-6789-abcd-ef0123456789';
const otherId = 'abcdef02-2345-6789-abcd-ef0123456789';

function entry(characterId: string, id: string, name: string, quantity: number): CharacterCatalogEntryEnvelope {
  return {
    record: { id: `${id}-record`, campaignId: 12, characterId, catalogEntryId: id, quantity, metadataRevision: 1 },
    definition: {
      id,
      campaignId: 12,
      name,
      kind: 'Item',
      creatorUserId: 9,
      isHidden: false,
      quantityUnit: 'Whole',
      allowNegative: false,
      metadataRevision: 1,
    },
    definitionDescription: '',
    effectiveAttributes: [],
    explicitAttributes: [],
    definitionContentRevision: 1,
    localContentRevision: 1,
  };
}

describe('player character catalog', () => {
  beforeEach(() => {
    window.localStorage.clear();
    api.listPlayerScreenCharacters.mockResolvedValue({
      characters: [
        { id: chosenId, campaignId: 12, name: 'Chosen', importance: 'Key', metadataRevision: 1, canWrite: true },
        { id: otherId, campaignId: 12, name: 'Other', importance: 'Key', metadataRevision: 1, canWrite: true },
      ],
    });
    api.listCharacterEntries.mockImplementation(async (_campaignId: number, _kind: string, characterId: string) =>
      characterId === chosenId
        ? [entry(chosenId, 'chosen-item', 'Chosen item', 3)]
        : [entry(otherId, 'other-item', 'Other item', 9)],
    );
    api.getCatalogAttributes.mockResolvedValue({ campaignId: 12, contentRevision: 1, data: { definitions: [] } });
    api.listCatalog.mockResolvedValue([{
      id: 'catalog-item',
      campaignId: 12,
      name: 'Полевой набор',
      kind: 'Item',
      creatorUserId: 9,
      isHidden: false,
      quantityUnit: 'Whole',
      allowNegative: false,
      metadataRevision: 1,
    }]);
    api.getCatalogGroups.mockResolvedValue({ campaignId: 12, contentRevision: 1, groups: [] });
    api.getCatalogEntry.mockResolvedValue({
      id: 'catalog-item',
      campaignId: 12,
      name: 'Полевой набор',
      kind: 'Item',
      creatorUserId: 9,
      isHidden: false,
      quantityUnit: 'Whole',
      allowNegative: false,
      metadataRevision: 1,
    });
    api.getCatalogContent.mockResolvedValue({
      campaignId: 12,
      resourceId: 'catalog-item',
      contentRevision: 1,
      data: { description: 'Набор в дорогу.', attributes: [] },
    });
    api.putCharacterEntryQuantity.mockImplementation(async (_campaignId: number, characterId: string, recordId: string, request: { quantity: number }) => ({
      ...entry(characterId, 'chosen-item', 'Chosen item', request.quantity),
      record: { ...entry(characterId, 'chosen-item', 'Chosen item', request.quantity).record, id: recordId, metadataRevision: 2 },
    }));
  });

  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('updates the stored selected character’s assigned item quantity without writing to another character', async () => {
    window.localStorage.setItem(playerSelectionKey('4', 12), chosenId);

    render(
      <MemoryRouter initialEntries={['/groups/12/player/characters']}>
        <Routes>
          <Route path="/groups/:groupId/player/characters" element={<PlayerCharacterCatalog kind="Item" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Увеличить количество: Chosen item' })).toBeInTheDocument();
    expect(screen.queryByText('Other item')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Увеличить количество: Chosen item' }));

    await waitFor(() => {
      expect(api.putCharacterEntryQuantity).toHaveBeenCalledTimes(1);
      const [campaignId, characterId, recordId, request] = api.putCharacterEntryQuantity.mock.calls[0];
      expect([campaignId, characterId, recordId]).toEqual([12, chosenId, 'chosen-item-record']);
      expect(request.expectedRevision).toBe(1);
      expect(String(request.quantity)).toBe('4');
    });
    expect(api.putCharacterEntryQuantity).toHaveBeenCalledTimes(1);
    expect(await screen.findByLabelText('Количество: Chosen item')).toHaveValue('4');
  });

  it('adds a catalog item to the stored selected player character', async () => {
    window.localStorage.setItem(playerSelectionKey('4', 12), chosenId);
    api.addCharacterEntry.mockImplementation(async (campaignId: number, kind: string, characterId: string, request: { requestId: string; quantity: number }) => ({
      requestId: request.requestId,
      entry: entry(characterId, 'catalog-item', 'Полевой набор', request.quantity),
    }));

    render(
      <MemoryRouter initialEntries={['/groups/12/player/characters']}>
        <Routes>
          <Route path="/groups/:groupId/player/characters" element={<PlayerCharacterCatalog kind="Item" />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Добавить предмет' }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить предмет' });
    const expandAll = await within(dialog).findByRole('button', { name: 'Развернуть всё' });
    await waitFor(() => expect(expandAll).toBeEnabled());
    fireEvent.click(expandAll);
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Выбрать Полевой набор' }));
    const quantity = await within(dialog).findByLabelText('Количество');
    fireEvent.change(quantity, { target: { value: '4' } });
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Добавить персонажу' }));

    await waitFor(() => expect(api.addCharacterEntry).toHaveBeenCalledTimes(1));
    const [campaignId, kind, characterId, request] = api.addCharacterEntry.mock.calls[0];
    expect([campaignId, kind, characterId]).toEqual([12, 'Item', chosenId]);
    expect(request.catalogEntryId).toBe('catalog-item');
    expect(String(request.quantity)).toBe('4');
    expect(api.addCharacterEntry).not.toHaveBeenCalledWith(
      12,
      'Item',
      otherId,
      expect.anything(),
    );
    expect(await screen.findByRole('button', { name: 'Увеличить количество: Полевой набор' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Добавить предмет' })).not.toBeInTheDocument();
  });
});
