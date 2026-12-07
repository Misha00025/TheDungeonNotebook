import React from 'react';
import type { ReactNode } from 'react';
import { ActionRow, Toolbar, SearchBar, SheetSearchBar } from './CampaignSheetUI';
import type { SearchBarProps } from '@tdn/shared';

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
    ...(variant === 'presentation' ? { style: { ...search.inputProps?.style, blockSize: '36px', minBlockSize: '36px' } } : {}),
  };
  const searchBar = sheetFocusStyle
    ? <SheetSearchBar {...search} compact inputProps={inputProps} />
    : <SearchBar {...search} compact inputProps={inputProps} />;
  return <Toolbar sticky={sticky} style={{ flexWrap: 'nowrap', minWidth: 0, ...(variant === 'presentation' ? { gap: '8px', paddingInline: 0 } : {}) }}>
    <div style={{ flex: '1 1 0', minWidth: 0, maxInlineSize: searchMaxWidth }}>{searchBar}</div>
    {actions && <ActionRow style={{ flexWrap: 'nowrap', flex: '0 0 auto', gap: '0.5rem' }}>{actions}</ActionRow>}
  </Toolbar>;
};

export default CampaignSearchToolbar;
