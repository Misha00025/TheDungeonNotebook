import type { IconType } from '../Buttons/IconButton/IconButton';

export type Tool = {
  id: string;
  icon: IconType;
  label: string;
  onClick: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
};

export type ToggleTool = Tool & { pressed: boolean };
export type Tools = readonly (Tool | ToggleTool)[];
