export const journalChangedEvent = 'tdn:journal-changed';

export function publishJournalChanged(sessionKey: string, campaignId: number) {
  window.dispatchEvent(new CustomEvent(journalChangedEvent, { detail: `${sessionKey}:${campaignId}` }));
}
