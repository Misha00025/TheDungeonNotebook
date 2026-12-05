import React from 'react';
import type { ReactNode } from 'react';
import { ActionRow, SearchBar, Toolbar } from '@tdn/shared';
import type { SearchBarProps } from '@tdn/shared';

type Props = {
  search: SearchBarProps;
  actions?: ReactNode;
  sticky?: boolean;
  searchMaxWidth?: string;
  variant?: 'presentation';
};

const CampaignSearchToolbar: React.FC<Props> = ({ search, actions, sticky = false, searchMaxWidth, variant }) => (
  <Toolbar sticky={sticky} style={{ flexWrap: 'nowrap', minWidth: 0, ...(variant === 'presentation' ? { gap: '8px', paddingInline: 0 } : {}) }}>
    <div style={{ flex: '1 1 0', minWidth: 0, maxInlineSize: searchMaxWidth }}>
      <SearchBar
        {...search}
        compact
        inputProps={variant === 'presentation'
          ? { ...search.inputProps, style: { ...search.inputProps?.style, blockSize: '36px', minBlockSize: '36px' } }
          : search.inputProps}
      />
    </div>
    {actions && <ActionRow style={{ flexWrap: 'nowrap', flex: '0 0 auto', gap: '0.5rem' }}>{actions}</ActionRow>}
  </Toolbar>
);

export default CampaignSearchToolbar;
