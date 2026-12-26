import React from 'react';
import ActionRow from '../Composition/ActionRow';
import IconButton from '../Buttons/IconButton/IconButton';
import type { IconType } from '../Buttons/IconButton/IconButton';

export type CollectionCardTool = {
  id: string;
  icon: IconType;
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
};

export type ToggleTool = CollectionCardTool & { pressed: boolean };

export type CollectionCardToolsProps = {
  tools: readonly (CollectionCardTool | ToggleTool)[];
};

export type ToolOptions = Partial<Pick<CollectionCardTool, 'id' | 'label' | 'disabled' | 'busy' | 'variant'>>;
type ToolCommand = () => void;

export const SaveTool = (onClick: ToolCommand, options: ToolOptions = {}): CollectionCardTool => ({
  id: 'save', icon: 'check', label: 'Сохранить', onClick, variant: 'primary', ...options,
});
export const CancelTool = (onClick: ToolCommand, options: ToolOptions = {}): CollectionCardTool => ({
  id: 'cancel', icon: 'close', label: 'Отменить', onClick, variant: 'secondary', ...options,
});
export const EditTool = (onClick: ToolCommand, options: ToolOptions = {}): CollectionCardTool => ({
  id: 'edit', icon: 'edit', label: 'Редактировать', onClick, ...options,
});
export const DeleteTool = (onClick: ToolCommand, options: ToolOptions = {}): CollectionCardTool => ({
  id: 'delete', icon: 'delete', label: 'Удалить', onClick, variant: 'danger', ...options,
});

export default function CollectionCardTools({ tools }: CollectionCardToolsProps) {
  if (tools.length === 0) return null;
  return <ActionRow>
    {tools.map(tool => <IconButton
      key={tool.id}
      icon={tool.icon}
      title={tool.label}
      ariaLabel={tool.label}
      size="small"
      variant={tool.variant}
      disabled={tool.disabled}
      busy={tool.busy}
      aria-pressed={'pressed' in tool ? tool.pressed : undefined}
      onClick={tool.onClick}
    />)}
  </ActionRow>;
}
