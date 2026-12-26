import type { CollectionCardOpen, CollectionCardProps } from './CollectionCard';
import type { CollectionCardTool } from './CollectionCardTools';

export type SearchModel = {
  readonly label: string;
  readonly placeholder?: string;
  readonly query: string;
  readonly change: (text: string) => void;
  readonly submit?: CollectionCardTool;
};

export type FeedbackModel = {
  readonly id: string;
  readonly tone: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly retry?: CollectionCardTool;
};

export type CollectionEntry = Readonly<Omit<CollectionCardProps, 'open' | 'feedback' | 'mode' | 'descriptionFallback'>> & {
  readonly open: CollectionCardOpen;
  readonly feedback?: FeedbackModel;
};

export type CollectionViewState =
  | { readonly kind: 'unloaded'; readonly load: () => void }
  | { readonly kind: 'loading'; readonly message: string }
  | { readonly kind: 'ready'; readonly refreshing: boolean }
  | { readonly kind: 'empty' | 'noMatches'; readonly message: string; readonly refreshing: boolean }
  | { readonly kind: 'failed'; readonly failure: FeedbackModel };

export type CollectionViewModel = {
  readonly id: string;
  readonly title: string;
  readonly search: SearchModel;
  readonly tools: readonly CollectionCardTool[];
  readonly state: CollectionViewState;
  readonly feedback: readonly FeedbackModel[];
  readonly entries: readonly CollectionEntry[];
  readonly groups: readonly CollectionViewModel[];
};
