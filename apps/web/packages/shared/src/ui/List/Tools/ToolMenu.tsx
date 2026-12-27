import React from 'react';
import DropdownMenu from '../../DropdownMenu/DropdownMenu';
import { UiIcon } from '../../Buttons/IconButton/IconButton';
import type { Tools } from '../ToolModel';

export type ToolMenuProps = {
  tools: Tools;
  label: string;
  hideTooltip?: boolean;
  ariaLabelledBy?: string;
};

export default function ToolMenu({ tools, label, hideTooltip = false, ariaLabelledBy }: ToolMenuProps) {
  if (!tools.length) return null;
  return <DropdownMenu
    buttonTitle={`Действия: ${label}`}
    ariaLabelledBy={ariaLabelledBy}
    hideTooltip={hideTooltip}
    stopPropagation
    items={tools.map(tool => ({
      label: tool.label,
      icon: <UiIcon icon={tool.icon} />,
      onClick: tool.onClick,
      disabled: tool.disabled || tool.busy,
      busy: tool.busy,
      variant: tool.variant === 'danger' ? 'danger' : undefined,
      active: 'pressed' in tool ? tool.pressed : undefined,
      pressed: 'pressed' in tool ? tool.pressed : undefined,
      returnFocusOnActivate: true,
    }))}
  />;
}
