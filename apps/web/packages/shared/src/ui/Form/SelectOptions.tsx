import React from 'react';
import type { ReactNode } from 'react';
import type { SelectOption } from './Select';
import styles from './Select.module.css';

export type SelectOptionsProps = {
  id: string;
  options: readonly SelectOption[];
  selectedValue: string | null;
  activeValue: string | null;
  onActiveValueChange: (value: string | null) => void;
  onSelect: (value: string | null) => void;
  allowEmpty?: boolean;
  emptyLabel?: ReactNode;
};

function optionId(id: string, value: string | null) {
  return value === null ? `${id}-empty` : `${id}-option-${encodeURIComponent(value)}`;
}

export default function SelectOptions({
  id,
  options,
  selectedValue,
  activeValue,
  onActiveValueChange,
  onSelect,
  allowEmpty = false,
  emptyLabel = 'Не выбрано'
}: SelectOptionsProps) {
  return (
    <div className={styles.options} role="listbox" aria-label="Варианты выбора">
      {allowEmpty && (
        <div
          id={optionId(id, null)}
          role="option"
          aria-selected={selectedValue === null}
          className={`${styles.option} ${selectedValue === null ? styles.selected : ''} ${activeValue === null ? styles.active : ''}`}
          onPointerMove={() => onActiveValueChange(null)}
          onClick={() => onSelect(null)}
        >
          <span className={styles.optionLabel}>{emptyLabel}</span>
          {selectedValue === null && <span className={styles.selectedMark} aria-hidden="true">✓</span>}
        </div>
      )}
      {options.map(option => {
        const selected = selectedValue === option.value;
        const active = activeValue === option.value;
        return (
          <div
            key={option.value}
            id={optionId(id, option.value)}
            role="option"
            aria-selected={selected}
            aria-disabled={option.disabled || undefined}
            className={`${styles.option} ${selected ? styles.selected : ''} ${active ? styles.active : ''} ${option.disabled ? styles.disabled : ''}`}
            onPointerMove={() => !option.disabled && onActiveValueChange(option.value)}
            onClick={() => !option.disabled && onSelect(option.value)}
          >
            {option.icon != null && <span className={styles.optionIcon} aria-hidden="true">{option.icon}</span>}
            <span className={styles.optionLabel}>{option.label}</span>
            {selected && <span className={styles.selectedMark} aria-hidden="true">✓</span>}
          </div>
        );
      })}
    </div>
  );
}
