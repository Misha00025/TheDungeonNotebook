import React from 'react';
import type { ReactNode } from 'react';
import { ActionRow, SearchBar, Toolbar } from '@tdn/shared';
import type { SearchBarProps } from '@tdn/shared';

type Props = {
  search: SearchBarProps;
  actions?: ReactNode;
  sticky?: boolean;
  searchMaxWidth?: string;
};

const CampaignSearchToolbar: React.FC<Props> = ({ search, actions, sticky = false, searchMaxWidth }) => (
  <Toolbar sticky={sticky} style={{ flexWrap: 'nowrap', minWidth: 0 }}>
    <div style={{ flex: '1 1 0', minWidth: 0, maxInlineSize: searchMaxWidth }}>
      <SearchBar {...search} compact />
    </div>
    {actions && <ActionRow style={{ flexWrap: 'nowrap', flex: '0 0 auto', gap: '0.5rem' }}>{actions}</ActionRow>}
  </Toolbar>
);

export default CampaignSearchToolbar;
