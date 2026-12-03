import React, { forwardRef, useState } from 'react';
import type { FocusEvent } from 'react';
import Input from './Input';
import type { InputProps } from './Input';

export type NumberInputProps = Omit<
  InputProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step'
> & {
  value: string;
  onValueChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number | 'any';
  formatValue?: (value: string) => string;
  onValueCommit?: (parsed: number | null) => void;
};

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || !/^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function isWithinConstraints(value: number, min?: number, max?: number, step?: number | 'any'): boolean {
  if ((min !== undefined && value < min) || (max !== undefined && value > max)) return false;
  if (typeof step !== 'number' || !Number.isFinite(step) || step <= 0) return true;

  const stepBase = min ?? 0;
  const quotient = (value - stepBase) / step;
  return Math.abs(quotient - Math.round(quotient)) < 1e-9;
}

const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  {
    value,
    onValueChange,
    min,
    max,
    step,
    formatValue,
    onValueCommit,
    inputMode = 'decimal',
    onBlur,
    'aria-invalid': ariaInvalid,
    ...inputProps
  },
  ref
) {
  const [hasBlurred, setHasBlurred] = useState(false);
  const parsed = parseNumber(value);
  const isValid = parsed !== null && isWithinConstraints(parsed, min, max, step);
  const showInvalid = hasBlurred && value.length > 0 && !isValid;

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    setHasBlurred(true);
    onBlur?.(event);

    const blurValue = parseNumber(event.currentTarget.value);
    const committed = blurValue !== null && isWithinConstraints(blurValue, min, max, step) ? blurValue : null;
    onValueCommit?.(committed);
    if (committed !== null && formatValue) {
      onValueChange(formatValue(event.currentTarget.value));
    }
  };

  return (
    <Input
      {...inputProps}
      ref={ref}
      type="text"
      inputMode={inputMode}
      value={value}
      aria-invalid={ariaInvalid ?? (showInvalid ? true : undefined)}
      onChange={(event) => onValueChange(event.currentTarget.value)}
      onBlur={handleBlur}
    />
  );
});

export default NumberInput;
