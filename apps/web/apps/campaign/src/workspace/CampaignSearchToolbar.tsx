import React from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Toolbar, SearchBar, SheetSearchBar } from './CampaignSheetUI';
import type { SearchBarProps } from '@tdn/shared';
import styles from './CampaignSearchToolbar.module.css';

type Props = {
  search: SearchBarProps;
  actions?: ReactNode;
  sticky?: boolean;
  searchMaxWidth?: string;
  variant?: 'presentation';
  searchInputClassName?: string;
  sheetFocusStyle?: boolean;
};

const CampaignSearchToolbar: React.FC<Props> = ({ search, actions, sticky = false, searchMaxWidth, variant, searchInputClassName, sheetFocusStyle = false }) => {
  const inputProps = {
    ...search.inputProps,
    className: [search.inputProps?.className, searchInputClassName].filter(Boolean).join(' ') || undefined,
  };
  const searchBar = sheetFocusStyle
    ? <SheetSearchBar {...search} compact inputProps={inputProps} />
    : <SearchBar {...search} compact inputProps={inputProps} />;
  return <Toolbar sticky={sticky} style={{ flexWrap: 'nowrap', alignItems: 'center', gap: '8px', minWidth: 0, ...(variant === 'presentation' ? { paddingInline: 0 } : {}) }}>
    <div className={styles.search} style={{ flex: '1 1 0', minWidth: 0, '--search-max-width': searchMaxWidth } as React.CSSProperties}>{searchBar}</div>
    {actions && <ActionRow style={{ flexWrap: 'nowrap', flex: '0 0 auto', gap: '8px' }}>{actions}</ActionRow>}
  </Toolbar>;
};

export default CampaignSearchToolbar;
