import React, { forwardRef, useCallback, useId, useRef, useState } from 'react';
import type { ReactNode, RefCallback, SelectHTMLAttributes } from 'react';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import type { FocusIndicator, FormControlVariant } from './Input';
import { useFocusIndicator } from './FocusIndicatorContext';
import Popover from '../Popover/Popover';
import SelectOptions from './SelectOptions';
import styles from './Select.module.css';
import inputStyles from '../../styles/components/Input.module.css';
import { ControlFeedback } from './FieldFeedback';
import type { FieldFeedbackProps } from './FieldFeedback';

export type SelectOption = {
  value: string;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
};

type NativeSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options?: never;
  variant?: FormControlVariant;
  focusIndicator?: FocusIndicator;
};

type AccessibleName =
  | { label: ReactNode; 'aria-label'?: string }
  | { label?: never; 'aria-label': string };

export type CustomSelectProps = AccessibleName & {
  options: readonly SelectOption[];
  selectedValue: string | null;
  onValueChange: (value: string | null) => void;
  allowEmpty?: boolean;
  emptyLabel?: ReactNode;
  error?: ReactNode;
  getError?: FieldFeedbackProps['getError'];
  getHint?: FieldFeedbackProps['getHint'];
  disabled?: boolean;
  id?: string;
  className?: string;
  placeholder?: ReactNode;
  focusIndicator?: FocusIndicator;
};

export type SelectProps = NativeSelectProps | CustomSelectProps;

const NativeSelect = forwardRef<HTMLSelectElement, NativeSelectProps>(function NativeSelect(
  { variant, focusIndicator, className, ...props },
  ref
) {
  const inheritedFocusIndicator = useFocusIndicator();
  const resolvedFocusIndicator = focusIndicator ?? inheritedFocusIndicator;
  return <select {...props} ref={ref} className={[
    inputStyles.input,
    inputStyles.textControl,
    inputStyles['size-default'],
    inputStyles[`focus-${resolvedFocusIndicator}`],
    variant && inputStyles[variant],
    className
  ].filter(Boolean).join(' ')} />;
});

function CustomSelect({
  options,
  selectedValue,
  onValueChange,
  label,
  allowEmpty = false,
  emptyLabel = 'Не выбрано',
  error,
  getError,
  getHint,
  disabled = false,
  focusIndicator,
  id,
  className = '',
  placeholder = 'Выберите значение',
  'aria-label': ariaLabel
}: CustomSelectProps) {
  const inheritedFocusIndicator = useFocusIndicator();
  const resolvedFocusIndicator = focusIndicator ?? inheritedFocusIndicator;
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const listId = `${controlId}-options`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<RefCallback<HTMLElement> | undefined>(undefined);
  const setTriggerRef = useCallback<RefCallback<HTMLButtonElement>>(element => {
    triggerRef.current = element;
    feedbackRef.current?.(element);
  }, []);
  const [open, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState<string | null>(null);
  const selected = options.find(option => option.value === selectedValue);

  const enabledValues = [
    ...(allowEmpty ? [null] : []),
    ...options.filter(option => !option.disabled).map(option => option.value)
  ];
  const activate = (value: string | null) => setActiveValue(value);
  const moveActive = (key: 'next' | 'previous' | 'first' | 'last') => {
    if (enabledValues.length === 0) return;
    const currentIndex = enabledValues.findIndex(value => value === activeValue);
    const nextIndex = key === 'first'
      ? 0
      : key === 'last'
        ? enabledValues.length - 1
        : (currentIndex + (key === 'next' ? 1 : -1) + enabledValues.length) % enabledValues.length;
    setActiveValue(enabledValues[nextIndex]);
  };
  const openList = (initial: 'selected' | 'first' | 'last' = 'selected') => {
    const active = initial === 'first'
      ? enabledValues[0] ?? null
      : initial === 'last'
        ? enabledValues[enabledValues.length - 1] ?? null
        : enabledValues.find(value => value === selectedValue) ?? enabledValues[0] ?? null;
    setActiveValue(active);
    setOpen(true);
  };
  const choose = (value: string | null) => {
    if (value === null && !allowEmpty) return;
    onValueChange(value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) openList(event.key === 'ArrowDown' ? 'first' : 'last');
      else moveActive(event.key === 'ArrowDown' ? 'next' : 'previous');
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      if (!open) openList(event.key === 'Home' ? 'first' : 'last');
      else moveActive(event.key === 'Home' ? 'first' : 'last');
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) openList();
      else if (enabledValues.some(value => value === activeValue)) choose(activeValue);
      return;
    }
    if (event.key === 'Tab' && open) setOpen(false);
  };

  const resolvedError = getError ? getError() : error;
  const resolvedHint = getHint?.();
  const trigger = (
    <ControlFeedback
      error={resolvedError}
      hint={resolvedHint}
      hasErrorSource={getError !== undefined || error != null}
      hasHintSource={getHint !== undefined}
      idPrefix={controlId}
    >{feedback => {
      feedbackRef.current = feedback.ref;
      return <button
      ref={setTriggerRef}
      id={controlId}
      type="button"
        className={`${inputStyles.textControl} ${inputStyles[`focus-${resolvedFocusIndicator}`]} ${styles.trigger} ${className}`.trim()}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && enabledValues.some(value => value === activeValue)
        ? activeValue === null ? `${listId}-empty` : `${listId}-option-${encodeURIComponent(activeValue)}`
        : undefined}
      aria-describedby={feedback['aria-describedby']}
      aria-invalid={feedback['aria-invalid']}
      onClick={() => open ? setOpen(false) : openList()}
      onKeyDown={handleKeyDown}
    >
      <span className={selected ? styles.selectedLabel : styles.placeholder}>
        {selected ? selected.label : selectedValue === null && allowEmpty ? emptyLabel : placeholder}
      </span>
      <span className={styles.chevron} aria-hidden="true"><UiIcon icon="arrow-down" /></span>
    </button>;
    }}</ControlFeedback>
  );

  return (
    <div className={styles.root}>
      {label != null && <label className={styles.label} htmlFor={controlId}>{label}</label>}
      {trigger}
      <Popover
        open={open}
        anchor={triggerRef.current}
        onOpenChange={setOpen}
        focusOnOpen={false}
        id={listId}
        className={styles.popover}
      >
        <SelectOptions
          id={listId}
          options={options}
          selectedValue={selectedValue}
          activeValue={activeValue}
          onActiveValueChange={activate}
          onSelect={choose}
          allowEmpty={allowEmpty}
          emptyLabel={emptyLabel}
        />
      </Popover>
    </div>
  );
}

const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(props, ref) {
  if ('options' in props && props.options !== undefined) return <CustomSelect {...props} />;
  return <NativeSelect {...props as NativeSelectProps} ref={ref} />;
});

export default Select;
