import React from 'react';
import type { ReactNode } from 'react';
import { SearchBar, SheetSearchBar } from './CampaignSheetUI';
import { SearchToolbarFrame } from '@tdn/shared';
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
  };
  const searchBar = sheetFocusStyle
    ? <SheetSearchBar {...search} compact inputProps={inputProps} />
    : <SearchBar {...search} compact inputProps={inputProps} />;
  return <SearchToolbarFrame
    control={searchBar}
    actions={actions}
    sticky={sticky}
    searchMaxWidth={searchMaxWidth}
    inset={variant === 'presentation'}
  />;
};

export default CampaignSearchToolbar;
