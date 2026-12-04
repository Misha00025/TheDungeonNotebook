import React from 'react';
import { DropdownMenu, NavigationIcon } from '@tdn/shared';

export type NavigatorEntryAction = {
  label: string;
  onClick: () => void;
};

export const NavigatorEntryActions: React.FC<{
  name: string;
  edit?: NavigatorEntryAction;
  remove?: NavigatorEntryAction;
}> = ({ name, edit, remove }) => {
  const items = [
    ...(edit ? [{
      label: edit.label,
      icon: <NavigationIcon name="function" />,
      onClick: edit.onClick,
    }] : []),
    ...(remove ? [{
      label: remove.label,
      icon: <NavigationIcon name="archive" />,
      variant: 'danger' as const,
      onClick: remove.onClick,
    }] : []),
  ];
  if (!items.length) return null;
  return <DropdownMenu
    buttonTitle={`Действия: ${name}`}
    buttonContent="⋯"
    hideTooltip
    items={items}
  />;
};
