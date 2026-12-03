import React, { useId } from 'react';
import type { ChangeEvent } from 'react';
import styles from './Slider.module.css';

export type SliderProps = {
  min: number;
  max: number;
  step?: number;
  value: number;
  label: string;
  onValueChange: (value: number) => void;
  disabled?: boolean;
  formatValue?: (value: number) => string;
  className?: string;
};

export function Slider({
  min,
  max,
  step,
  value,
  label,
  onValueChange,
  disabled = false,
  formatValue,
  className,
}: SliderProps) {
  const id = useId();
  const displayedValue = formatValue ? formatValue(value) : String(value);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.currentTarget.valueAsNumber;
    if (Number.isFinite(nextValue)) {
      onValueChange(nextValue);
    }
  };

  return (
    <div className={[styles.slider, className].filter(Boolean).join(' ')}>
      <label className={styles.label} htmlFor={id}>
        <span>{label}</span>
        <output className={styles.value} htmlFor={id}>
          {displayedValue}
        </output>
      </label>
      <input
        className={styles.input}
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={formatValue ? displayedValue : undefined}
        onChange={handleChange}
      />
    </div>
  );
}
