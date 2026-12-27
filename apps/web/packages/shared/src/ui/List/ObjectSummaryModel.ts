import type { EditableFieldState } from '../Document/EditableField';
import type { Tools } from './ToolModel';
import type { TagSet } from './Tags';

export type ReadObjectSummaryField = Extract<EditableFieldState<string>, { readonly mode: 'read' }> & {
  readonly format?: 'plain' | 'markdown';
};

type EditableObjectSummaryField = Extract<EditableFieldState<string>, { readonly mode: 'edit' }> | ReadObjectSummaryField;

export type ObjectSummaryModel = {
  readonly title: EditableObjectSummaryField;
  readonly description?: EditableObjectSummaryField;
  readonly tags?: TagSet;
  readonly tools: Tools;
};

export type ReadObjectSummaryModel = {
  readonly title: ReadObjectSummaryField;
  readonly description?: ReadObjectSummaryField;
  readonly tags?: Extract<TagSet, { mode: 'read' }>;
  readonly tools: Tools;
};
