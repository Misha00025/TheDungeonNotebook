import type { JournalCreateRecord, JournalParticipant, JournalParticipantChange, JournalRecord } from './types';

export type JournalPartyDraftEntry = {
  key: string;
  originalIndex?: number;
  participant: JournalParticipant;
  displayName?: string;
};

export function journalParticipantInput(entry: JournalPartyDraftEntry): JournalCreateRecord['parties']['first'][number] {
  return 'characterId' in entry.participant
    ? { characterId: entry.participant.characterId }
    : { name: entry.participant.name.trim() };
}

export function buildJournalParticipantChanges(
  record: JournalRecord,
  parties: { first: JournalPartyDraftEntry[]; second: JournalPartyDraftEntry[] },
): JournalParticipantChange[] {
  const changes: JournalParticipantChange[] = [];
  for (const side of ['first', 'second'] as const) {
    const original = record.parties[side];
    const retained = new Set<number>();
    for (const entry of parties[side]) {
      if (entry.originalIndex === undefined) {
        changes.push({ op: 'add', side, participant: journalParticipantInput(entry) });
        continue;
      }
      retained.add(entry.originalIndex);
      const before = original[entry.originalIndex];
      const beforeId = before?.characterId;
      const changed = 'characterId' in entry.participant
        ? beforeId !== entry.participant.characterId
        : beforeId !== undefined || before?.name !== entry.participant.name;
      if (before && changed) {
        changes.push({ op: 'replace', side, index: entry.originalIndex, participant: 'characterId' in entry.participant
          ? { characterId: entry.participant.characterId }
          : { name: entry.participant.name.trim() } });
      }
    }
    original.forEach((_, index) => {
      if (!retained.has(index)) changes.push({ op: 'remove', side, index });
    });
  }
  return changes;
}
