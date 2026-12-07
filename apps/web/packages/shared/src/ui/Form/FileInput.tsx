import React, { forwardRef, useRef } from 'react';
import type { InputProps } from './Input';
import Button from '../Buttons/Button';
import FieldFeedback from './FieldFeedback';
import type { FieldFeedbackProps } from './FieldFeedback';

export type FileInputProps = Omit<InputProps, 'type' | 'children' | 'hidden' | 'variant'> & {
  buttonLabel?: string;
  getError?: FieldFeedbackProps['getError'];
  getHint?: FieldFeedbackProps['getHint'];
};

const FileInput = forwardRef<HTMLInputElement, FileInputProps>(function FileInput(
  { buttonLabel = 'Выбрать файл', disabled, getError, getHint, 'aria-describedby': ariaDescribedBy, 'aria-invalid': ariaInvalid, ...inputProps },
  forwardedRef
) {
  const inputRef = useRef<HTMLInputElement>(null);

  const setInputRef = (element: HTMLInputElement | null) => {
    inputRef.current = element;
    if (typeof forwardedRef === 'function') forwardedRef(element);
    else if (forwardedRef) forwardedRef.current = element;
  };

  return <>
    <FieldFeedback getError={getError} getHint={getHint}>{feedback => <Button
      ref={feedback.ref}
      type="button"
      disabled={disabled}
      aria-describedby={[ariaDescribedBy, feedback['aria-describedby']].filter(Boolean).join(' ') || undefined}
      aria-invalid={feedback['aria-invalid'] ?? ariaInvalid}
      onClick={() => {
        if (!disabled) inputRef.current?.click();
      }}
    >
      {buttonLabel}
    </Button>}</FieldFeedback>
    <input {...inputProps} ref={setInputRef} type="file" hidden disabled={disabled} aria-describedby={ariaDescribedBy} aria-invalid={ariaInvalid} />
  </>;
});

export default FileInput;
