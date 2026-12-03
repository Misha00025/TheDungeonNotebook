import React, { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './RadioGroup.module.css';

export type RadioGroupProps = {
  name?: string;
  label: string;
  options: readonly { value: string; label: ReactNode; disabled?: boolean }[];
  value?: string;
  onValueChange: (value: string) => void;
  orientation?: 'vertical' | 'horizontal';
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

export function RadioGroup({
  name,
  label,
  options,
  value,
  onValueChange,
  orientation = 'vertical',
  disabled = false,
  required = false,
  className,
}: RadioGroupProps) {
  const generatedId = useId();
  const groupName = name ?? `radio-group-${generatedId}`;

  return (
    <fieldset
      className={[styles.group, className].filter(Boolean).join(' ')}
      disabled={disabled}
      aria-required={required || undefined}
    >
      <legend className={styles.legend}>{label}</legend>
      <div className={[styles.options, styles[orientation]].join(' ')}>
        {options.map((option, index) => {
          const optionDisabled = disabled || Boolean(option.disabled);
          const id = `${groupName}-${index}`;

          return (
            <label
              className={[styles.option, optionDisabled && styles.disabled].filter(Boolean).join(' ')}
              htmlFor={id}
              key={`${option.value}-${index}`}
            >
              <input
                className={styles.input}
                id={id}
                type="radio"
                name={groupName}
                value={option.value}
                checked={value === option.value}
                disabled={optionDisabled}
                required={required}
                onChange={() => onValueChange(option.value)}
              />
              <span className={styles.indicator} aria-hidden="true" />
              <span className={styles.label}>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
