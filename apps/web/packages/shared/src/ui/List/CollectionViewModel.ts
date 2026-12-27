import type { Tool, Tools } from './ToolModel';
import type { ParameterValueModel } from './ParameterValue';
import type { ReadObjectSummaryModel } from './ObjectSummaryModel';

export type SearchModel = {
  readonly label: string;
  readonly placeholder?: string;
  readonly query: string;
  readonly change: (text: string) => void;
  readonly submit?: Tool;
};

export type FeedbackModel = {
  readonly id: string;
  readonly tone: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly retry?: Tool;
};

export type CollectionOpen =
  | { readonly kind: 'command'; readonly run: () => void; readonly disabled?: boolean }
  | { readonly kind: 'link'; readonly to: string; readonly href?: never }
  | { readonly kind: 'link'; readonly href: string; readonly to?: never };

export type CollectionEntryValue = Readonly<Extract<ParameterValueModel, { mode: 'display' | 'stepper' }>>;

export type CollectionEntry = {
  readonly id: string;
  readonly summary: ReadObjectSummaryModel;
  readonly open: CollectionOpen;
  readonly selected?: boolean;
  readonly ariaBusy?: boolean;
  readonly feedback?: FeedbackModel;
  readonly value?: CollectionEntryValue;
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
  readonly tools: Tools;
  readonly state: CollectionViewState;
  readonly feedback: readonly FeedbackModel[];
  readonly entries: readonly CollectionEntry[];
  readonly groups: readonly CollectionViewModel[];
};
