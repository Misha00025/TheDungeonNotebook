import React, { useEffect, useRef } from 'react';
import Input from '../Form/Input';
import IconButton, { UiIcon } from '../Buttons/IconButton/IconButton';
import { Spinner } from '../Spinner/Spinner';
import styles from './SearchBar.module.css';

export interface SearchBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
  onClear?: () => void;
  showClearButton?: boolean;
  autoFocus?: boolean;
  'aria-label'?: string;
  compact?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onSearch?: (value: string) => void;
  debounceMs?: number;
  onSubmit?: (value: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  inputProps?: Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'value' | 'defaultValue' | 'onChange' | 'type' | 'size' | 'disabled'
  >;
}

const SearchBar: React.FC<SearchBarProps> = ({
  searchTerm,
  onSearchChange,
  placeholder = 'Поиск...',
  onClear,
  showClearButton = true,
  autoFocus = false,
  'aria-label': ariaLabel = 'Поиск',
  compact = false,
  disabled = false,
  loading = false,
  onSearch,
  debounceMs = 250,
  onSubmit,
  inputRef: consumerInputRef,
  inputProps,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previousTermRef = useRef(searchTerm);

  useEffect(() => {
    const termChanged = previousTermRef.current !== searchTerm;
    previousTermRef.current = searchTerm;

    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (!termChanged || !onSearch) return;

    timeoutRef.current = setTimeout(() => {
      timeoutRef.current = null;
      onSearch(searchTerm);
    }, debounceMs);

    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [searchTerm, onSearch, debounceMs]);

  useEffect(() => () => {
    if (timeoutRef.current !== null) clearTimeout(timeoutRef.current);
  }, []);

  const handleClear = () => {
    if (disabled) return;
    onSearchChange('');
    onClear?.();
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    inputProps?.onKeyDown?.(event);
    if (event.defaultPrevented) return;

    if (event.key === 'Escape' && searchTerm.length > 0) {
      handleClear();
      return;
    }

    if (event.key === 'Enter' && onSubmit) {
      event.preventDefault();
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      onSubmit(searchTerm);
    }
  };

  const hasClearButton = showClearButton && searchTerm.length > 0;

  return (
    <div className={`${styles.container} ${compact ? styles.compact : ''}`}>
      <div className={`${styles.searchWrapper}${hasClearButton ? ` ${styles.hasClear}` : ''}${loading ? ` ${styles.hasLoading}` : ''}`}>
        <span className={styles.searchIcon} aria-hidden="true">
          <UiIcon icon="search" />
        </span>
        <Input
          {...inputProps}
          type="text"
          variant="single-line"
          value={searchTerm}
          onChange={(event) => onSearchChange(event.target.value)}
          onKeyDown={handleKeyDown}
          className={styles.searchInput}
          placeholder={placeholder}
          autoFocus={autoFocus}
          aria-label={inputProps?.['aria-label'] ?? ariaLabel}
          disabled={disabled}
          ref={(element) => {
            inputRef.current = element;
            if (typeof consumerInputRef === 'function') {
              consumerInputRef(element);
            } else if (consumerInputRef) {
              consumerInputRef.current = element;
            }
          }}
        />
        {loading && <Spinner size={16} className={styles.spinner} />}
        {hasClearButton && (
          <IconButton
            icon="close"
            title="Очистить поиск"
            onClick={handleClear}
            className={styles.clearButton}
            variant="ghost"
            size="small"
            disabled={disabled}
          />
        )}
      </div>
    </div>
  );
};

export default SearchBar;
