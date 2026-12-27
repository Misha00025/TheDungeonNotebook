import React from 'react';
import Text from './Text';
import FormattedText from '../Markdown/FormattedText';
import type { EditableFieldState } from '../Document/EditableField';
import type { ReadObjectSummaryField } from './ObjectSummaryModel';

export type SummaryFieldState = ReadObjectSummaryField | Extract<EditableFieldState<string>, { readonly mode: 'edit' }>;

export type SummaryFieldProps = {
  state: SummaryFieldState;
  mode: 'compact' | 'full';
  as?: 'div' | 'span';
  className?: string;
  id?: string;
  maxLength?: number;
};

export default function SummaryField({ state, mode, as = 'div', className, id, maxLength }: SummaryFieldProps) {
  if (state.mode !== 'read' || state.format !== 'markdown') {
    return <Text as={as} mode={mode} text={state.mode === 'read' ? state.value : ''} className={className} id={id} maxLength={maxLength} />;
  }
  return <FormattedText state={{ mode: 'read', text: state.value }} inline={as === 'span'} className={className} id={id} />;
}
