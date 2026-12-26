import React, { useEffect } from 'react';
import List from './List';
import CollectionCard from './CollectionCard';
import CollectionCardTools from './CollectionCardTools';
import StatePanel from '../StatePanel/StatePanel';
import Notification from '../Notification/Notification';
import type { CollectionViewModel, FeedbackModel } from './CollectionViewModel';

export type CollectionCardListProps = {
  collection: CollectionViewModel;
};

function Feedback({ feedback }: { feedback: FeedbackModel }) {
  return <StatePanel
    kind={feedback.tone === 'error' ? 'error' : 'info'}
    actions={feedback.retry && <CollectionCardTools tools={[feedback.retry]} />}
  >
    {feedback.message}
  </StatePanel>;
}

function CollectionContent({ collection, showNoResults = true }: {
  collection: CollectionViewModel;
  showNoResults?: boolean;
}) {
  const { state } = collection;
  useEffect(() => {
    if (state.kind === 'unloaded') state.load();
  }, [state.kind, state.kind === 'unloaded' ? state.load : undefined]);

  const cards = collection.entries.map(entry => <CollectionCard
    key={entry.id}
    id={entry.id}
    summary={entry.summary}
    open={entry.open}
    selected={entry.selected}
    ariaBusy={entry.ariaBusy}
    value={entry.value}
    feedback={entry.feedback && {
      tone: entry.feedback.tone,
      message: entry.feedback.message,
      retry: entry.feedback.retry && {
        label: entry.feedback.retry.label,
        run: entry.feedback.retry.onClick,
        disabled: entry.feedback.retry.disabled || entry.feedback.retry.busy,
      },
    }}
  />);

  const statePanel = state.kind === 'unloaded'
    ? <StatePanel kind="loading">Загрузка…</StatePanel>
    : state.kind === 'loading'
      ? <StatePanel kind="loading">{state.message}</StatePanel>
      : state.kind === 'failed'
        ? <Feedback feedback={state.failure} />
        : (state.kind === 'empty' || state.kind === 'noMatches') && showNoResults
          ? <StatePanel kind="empty" aria-busy={state.refreshing || undefined}>{state.message}</StatePanel>
          : null;
  const refreshing = state.kind === 'ready' || state.kind === 'empty' || state.kind === 'noMatches'
    ? state.refreshing
    : false;

  const childGroups = collection.groups.map(group => ({
    id: group.id,
    heading: group.title,
    tools: <CollectionCardTools tools={[
      ...group.tools,
      ...group.feedback.flatMap(feedback => feedback.retry ? [feedback.retry] : []),
    ]} />,
    children: <CollectionContent
      collection={group}
      showNoResults={state.kind !== 'empty' && state.kind !== 'noMatches'}
    />,
  }));

  return <>
    {collection.feedback.map(feedback => <Notification
      key={feedback.id}
      eventKey={feedback.id}
      kind={feedback.tone === 'error' ? 'error' : feedback.tone}
    >{feedback.message}</Notification>)}
    {statePanel}
    {cards.length > 0 && <List aria-label={collection.title} aria-busy={refreshing || undefined} layout="vertical" gap="small" stretch>{cards}</List>}
    {childGroups.length > 0 && <List aria-busy={refreshing || undefined} groups={childGroups} variant="grouped" />}
  </>;
}

export default function CollectionCardList({ collection }: CollectionCardListProps) {
  return <CollectionContent collection={collection} />;
}
