import React from 'react';
import { render, screen } from '@testing-library/react';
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
  },
}));

vi.mock('./Workspace', () => ({
  useWorkspace: () => ({ api, sessionKey: '4' }),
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
  });

  afterEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('provides only the stored selected character’s assigned item and quantity', async () => {
    window.localStorage.setItem(playerSelectionKey('4', 12), chosenId);

    render(
      <MemoryRouter initialEntries={['/groups/12/player/characters']}>
        <Routes>
          <Route path="/groups/:groupId/player/characters" element={<PlayerCharacterCatalog kind="Item" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: /Chosen item/ })).toBeInTheDocument();
    expect(await screen.findByText('Количество: 3')).toBeInTheDocument();
    expect(screen.queryByText('Other item')).not.toBeInTheDocument();
    expect(screen.queryByText('Количество: 9')).not.toBeInTheDocument();
  });
});
