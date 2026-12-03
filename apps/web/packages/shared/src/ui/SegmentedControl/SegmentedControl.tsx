import React, { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './SegmentedControl.module.css';

export type SegmentedControlProps = {
  name?: string;
  label: string;
  options: readonly { value: string; label: ReactNode; disabled?: boolean }[];
  value: string;
  onValueChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
};

export function SegmentedControl({
  name,
  label,
  options,
  value,
  onValueChange,
  disabled = false,
  className,
}: SegmentedControlProps) {
  const generatedId = useId();
  const groupName = name ?? `segmented-control-${generatedId}`;

  return (
    <fieldset
      className={[styles.group, className].filter(Boolean).join(' ')}
      disabled={disabled}
    >
      <legend className={styles.legend}>{label}</legend>
      <div className={styles.control}>
        {options.map((option, index) => {
          const optionDisabled = disabled || Boolean(option.disabled);
          const id = `${generatedId}-option-${index}`;

          return (
            <label
              className={[styles.option, optionDisabled && styles.disabled]
                .filter(Boolean)
                .join(' ')}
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
                onChange={() => onValueChange(option.value)}
              />
              <span className={styles.segment}>{option.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
