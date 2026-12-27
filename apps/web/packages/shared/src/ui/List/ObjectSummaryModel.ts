import type { EditableFieldState } from '../Document/EditableField';
import type { Tools } from './ToolModel';
import type { TagSet } from './Tags';

export type ObjectSummaryModel = {
  readonly title: EditableFieldState<string>;
  readonly description?: EditableFieldState<string>;
  readonly tags?: TagSet;
  readonly tools: Tools;
};

export type ReadObjectSummaryField = Extract<EditableFieldState<string>, { readonly mode: 'read' }> & {
  readonly format?: 'plain' | 'markdown';
};

export type ReadObjectSummaryModel = {
  readonly title: ReadObjectSummaryField;
  readonly description?: ReadObjectSummaryField;
  readonly tags?: Extract<TagSet, { mode: 'read' }>;
  readonly tools: Tools;
};
