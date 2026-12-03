import React, { useId, useRef, useState } from 'react';
import type { KeyboardEventHandler, MouseEventHandler, ReactNode } from 'react';
import IconButton from '../Buttons/IconButton/IconButton';
import { MenuSurface } from './DropdownMenu';
import type { MenuItem } from './DropdownMenu';
import styles from './ContextMenu.module.css';

export interface ContextMenuProps {
  items: readonly MenuItem[];
  label: string;
  children: (props: {
    onContextMenu: MouseEventHandler<HTMLElement>;
    onKeyDown: KeyboardEventHandler<HTMLElement>;
  }) => ReactNode;
  className?: string;
  disabled?: boolean;
}

const ContextMenu: React.FC<ContextMenuProps> = ({
  items,
  label,
  children,
  className = '',
  disabled = false
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const unavailable = disabled || items.length === 0;

  const openFrom = (target: HTMLElement) => {
    if (!unavailable) setAnchor(target);
  };

  const handleContextMenu: MouseEventHandler<HTMLElement> = event => {
    if (unavailable) return;
    event.preventDefault();
    openFrom(event.currentTarget);
  };

  const handleKeyDown: KeyboardEventHandler<HTMLElement> = event => {
    if (
      unavailable ||
      (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey))
    ) return;
    event.preventDefault();
    openFrom(event.currentTarget);
  };

  const handleButtonClick = () => {
    if (unavailable || !buttonRef.current) return;
    setAnchor(current => current === buttonRef.current ? null : buttonRef.current);
  };

  return (
    <div className={`${styles.contextMenu} ${className}`.trim()}>
      {children({
        onContextMenu: handleContextMenu,
        onKeyDown: handleKeyDown
      })}
      <IconButton
        buttonRef={buttonRef}
        icon="more"
        title={`Дополнительные действия: ${label}`}
        ariaLabel={`Дополнительные действия: ${label}`}
        onClick={handleButtonClick}
        variant="ghost"
        disabled={unavailable}
        aria-expanded={anchor === buttonRef.current && anchor !== null}
        aria-controls={menuId}
      />
      <MenuSurface
        items={items}
        open={anchor !== null}
        anchor={anchor}
        onOpenChange={open => {
          if (!open) setAnchor(null);
        }}
        id={menuId}
      />
    </div>
  );
};

export default ContextMenu;
