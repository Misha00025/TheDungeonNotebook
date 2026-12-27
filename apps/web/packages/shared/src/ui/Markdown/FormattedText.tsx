import React from 'react';
import MarkdownEditor from './MarkdownEditor';
import MarkdownViewer from './MarkdownViewer';
import FieldFeedback from '../Form/FieldFeedback';

export type FormattedTextProps = {
  state:
    | { mode: 'read'; text: string }
    | {
      mode: 'edit';
      text: string;
      label: string;
      change: (text: string) => void;
      disabled?: boolean;
      validation?: string;
    };
  id?: string;
  height?: number;
  preview?: 'edit' | 'live' | 'preview';
  className?: string;
  inline?: boolean;
};

export default function FormattedText({ state, id, height, preview, className, inline }: FormattedTextProps) {
  if (state.mode === 'read') return <MarkdownViewer value={state.text} className={className} id={id} inline={inline} />;
  return <FieldFeedback getError={() => state.validation}>{feedback => <div ref={feedback.ref} className={className}>
    <MarkdownEditor
      id={id}
      value={state.text}
      onChange={state.change}
      disabled={state.disabled}
      height={height}
      preview={preview}
      textareaProps={{
        'aria-label': state.label,
        'aria-describedby': feedback['aria-describedby'],
        'aria-invalid': feedback['aria-invalid'],
      }}
    />
  </div>}</FieldFeedback>;
}
