import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VisitHistoryProvider, useVisitHistory, visitHistoryStorageKey } from './VisitHistory';

const Probe: React.FC = () => {
  const { groupIds, visitGroup } = useVisitHistory();
  return <>
    <output aria-label="Recent groups">{JSON.stringify(groupIds)}</output>
    {[12, 13].map(id => <button key={id} onClick={() => visitGroup(id)}>Visit group {id}</button>)}
  </>;
};

const view = (account: string) => <VisitHistoryProvider key={account} sessionKey={account}><Probe /></VisitHistoryProvider>;

describe('VisitHistoryProvider', () => {
  beforeEach(() => window.localStorage.clear());

  it('stores A→B→A as A,B after reload for the same account and isolates another account', async () => {
    const first = render(view('account-a'));
    fireEvent.click(screen.getByRole('button', { name: 'Visit group 12' }));
    fireEvent.click(screen.getByRole('button', { name: 'Visit group 13' }));
    fireEvent.click(screen.getByRole('button', { name: 'Visit group 12' }));
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(visitHistoryStorageKey('account-a'))!)).toEqual({ groupIds: [12, 13] }));

    first.unmount();
    const restored = render(view('account-a'));
    expect(JSON.parse(screen.getByLabelText('Recent groups').textContent!)).toEqual([12, 13]);

    restored.rerender(view('account-b'));
    expect(JSON.parse(screen.getByLabelText('Recent groups').textContent!)).toEqual([]);
    await waitFor(() => expect(JSON.parse(window.localStorage.getItem(visitHistoryStorageKey('account-b'))!)).toEqual({ groupIds: [] }));
    expect(window.localStorage.getItem(visitHistoryStorageKey('account-b'))).not.toContain('12');
    expect(window.localStorage.getItem(visitHistoryStorageKey('account-b'))).not.toContain('13');
  });
});
