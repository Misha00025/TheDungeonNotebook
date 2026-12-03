import React, { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import Button from '../Buttons/Button';
import Popover from '../Popover/Popover';
import { Spinner } from '../Spinner/Spinner';
import SearchBar from '../Search/SearchBar';
import SelectOptions from './SelectOptions';
import type { SelectOption } from './Select';
import styles from './Combobox.module.css';

export type ComboboxProps = {
  options: readonly SelectOption[];
  value: string | null;
  query: string;
  onQueryChange: (query: string) => void;
  onValueChange: (value: string | null) => void;
  label: string;
  loading?: boolean;
  error?: ReactNode;
  allowClear?: boolean;
  emptyMessage?: string;
  onCreate?: () => void;
  createLabel?: string;
  className?: string;
};

function Combobox({
  options,
  value,
  query,
  onQueryChange,
  onValueChange,
  label,
  loading = false,
  error,
  allowClear = false,
  emptyMessage = 'Нет результатов',
  onCreate,
  createLabel,
  className = ''
}: ComboboxProps) {
  const controlId = useId();
  const listId = `${controlId}-options`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeValue, setActiveValue] = useState<string | null | undefined>(undefined);

  const enabledOptions = options.filter(option => !option.disabled);
  const canCreate = onCreate != null && createLabel != null;
  const activeDescendant = open && !loading && activeValue !== undefined
    ? activeValue === null
      ? allowClear ? `${listId}-empty` : undefined
      : enabledOptions.some(option => option.value === activeValue)
        ? `${listId}-option-${encodeURIComponent(activeValue)}`
        : undefined
    : undefined;

  const setInitialActive = () => {
    const selected = enabledOptions.find(option => option.value === value);
    setActiveValue(selected?.value ?? enabledOptions[0]?.value ?? (allowClear ? null : undefined));
  };

  const handleOpen = () => {
    setInitialActive();
    setOpen(true);
  };

  const moveActive = (key: 'next' | 'previous' | 'first' | 'last') => {
    const values: Array<string | null> = [
      ...(allowClear ? [null] : []),
      ...enabledOptions.map(option => option.value)
    ];
    if (values.length === 0) {
      setActiveValue(undefined);
      return;
    }
    const currentIndex = values.findIndex(candidate => candidate === activeValue);
    const nextIndex = key === 'first'
      ? 0
      : key === 'last'
        ? values.length - 1
        : currentIndex < 0
          ? key === 'next' ? 0 : values.length - 1
          : (currentIndex + (key === 'next' ? 1 : -1) + values.length) % values.length;
    setActiveValue(values[nextIndex]);
  };

  const choose = (nextValue: string | null) => {
    if (loading) return;
    if (nextValue === null) {
      if (!allowClear) return;
    } else if (!options.some(option => option.value === nextValue && !option.disabled)) {
      return;
    }
    onValueChange(nextValue);
    setOpen(false);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) handleOpen();
      else moveActive(event.key === 'ArrowDown' ? 'next' : 'previous');
      return;
    }
    if (event.key === 'Home' || event.key === 'End') {
      if (!open) return;
      event.preventDefault();
      moveActive(event.key === 'Home' ? 'first' : 'last');
      return;
    }
    if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (!loading && activeValue !== undefined) choose(activeValue);
      return;
    }
    if (event.key === 'Tab' && open) setOpen(false);
  };

  useEffect(() => {
    if (!open || activeValue === undefined) return;
    const activeId = activeValue === null
      ? `${listId}-empty`
      : `${listId}-option-${encodeURIComponent(activeValue)}`;
    inputRef.current?.ownerDocument.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeValue, listId]);

  useEffect(() => {
    if (!open || loading) return;
    const activeIsValid = activeValue === null
      ? allowClear
      : activeValue !== undefined && enabledOptions.some(option => option.value === activeValue);
    if (!activeIsValid) setInitialActive();
  }, [open, loading, activeValue, options, value, allowClear]);

  return (
    <div className={`${styles.root} ${className}`.trim()}>
      <label className={styles.label} htmlFor={controlId}>{label}</label>
      <SearchBar
        searchTerm={query}
        onSearchChange={nextQuery => {
          onQueryChange(nextQuery);
          if (!open) handleOpen();
        }}
        inputRef={inputRef}
        compact
        aria-label={label}
        loading={loading}
        inputProps={{
          id: controlId,
          role: 'combobox',
          'aria-haspopup': 'listbox',
          'aria-expanded': open,
          'aria-controls': listId,
          'aria-activedescendant': activeDescendant,
          'aria-busy': loading || undefined,
          onFocus: () => {
            if (!open) handleOpen();
          },
          onClick: () => {
            if (!open) handleOpen();
          },
          onKeyDown: handleKeyDown
        }}
      />
      {error != null && <div className={styles.error} role="alert">{error}</div>}
      <Popover
        open={open}
        anchor={inputRef.current}
        onOpenChange={setOpen}
        focusOnOpen={false}
        id={listId}
        className={styles.popover}
      >
        {loading && (
          <div className={styles.status} role="status">
            <Spinner size={16} />
            <span>Загрузка…</span>
          </div>
        )}
        {!loading && (
          <>
            {options.length === 0 && <div className={styles.status}>{emptyMessage}</div>}
            {(options.length > 0 || allowClear) && (
              <SelectOptions
                id={listId}
                options={options}
                selectedValue={value}
                activeValue={activeValue ?? null}
                onActiveValueChange={setActiveValue}
                onSelect={choose}
                allowEmpty={allowClear}
                emptyLabel="Очистить выбор"
              />
            )}
          </>
        )}
        {canCreate && (
          <div className={styles.createAction}>
            <Button
              type="button"
              size="small"
              variant="ghost"
              onClick={() => {
                setOpen(false);
                onCreate?.();
              }}
            >
              {createLabel}
            </Button>
          </div>
        )}
      </Popover>
    </div>
  );
}

export default Combobox;
