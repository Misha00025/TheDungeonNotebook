import React, { useRef, useState, useId } from 'react';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import Popover from '../Popover/Popover';
import IconButton from '../Buttons/IconButton/IconButton';
import styles from './DropdownMenu.module.css';

export interface MenuItem {
  label: string;
  onClick?: () => void;
  to?: To;
  active?: boolean;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  pressed?: boolean;
  returnFocusOnActivate?: boolean;
  separatorBefore?: boolean;
  shortcut?: string;
}

export interface DropdownMenuProps {
  as?: 'div' | 'span';
  items: MenuItem[];
  buttonContent?: React.ReactNode;
  buttonTitle?: string;
  ariaLabelledBy?: string;
  align?: 'left' | 'right';
  position?: 'bottom' | 'top';
  className?: string;
  disabled?: boolean;
  buttonClassName?: string;
  hideTooltip?: boolean;
  stopPropagation?: boolean;
}

export interface MenuSurfaceProps {
  items: readonly MenuItem[];
  open: boolean;
  anchor: HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  align?: 'left' | 'right';
  position?: 'top' | 'bottom';
  id?: string;
  className?: string;
}

export function MenuSurface({
  items,
  open,
  anchor,
  onOpenChange,
  align = 'right',
  position = 'bottom',
  id,
  className = ''
}: MenuSurfaceProps) {
  const handleItemClick = (item: MenuItem, event: React.MouseEvent) => {
    event.stopPropagation();
    if (item.disabled) {
      event.preventDefault();
      return;
    }
    if (item.returnFocusOnActivate) anchor?.focus();
    item.onClick?.();
    onOpenChange(false);
  };

  return (
    <Popover
      open={open}
      anchor={anchor}
      onOpenChange={onOpenChange}
      placement={position}
      align={align === 'left' ? 'start' : 'end'}
      id={id}
      className={`${styles.surface} ${className}`.trim()}
    >
      <div className={styles.items}>
        {items.map((item, index) => {
          const itemClassName = `${styles.menuItem} ${item.disabled ? styles.disabled : ''} ${item.active ? styles.active : ''} ${item.variant ? styles[`variant-${item.variant}`] : ''}`;
          const content = (
            <>
              {item.icon != null && <span className={styles.menuIcon} aria-hidden="true">{item.icon}</span>}
              <span className={styles.label}>{item.label}</span>
              {item.shortcut && <span className={styles.shortcut}>{item.shortcut}</span>}
            </>
          );
          return (
            <React.Fragment key={index}>
              {item.separatorBefore && <div className={styles.separator} aria-hidden="true" />}
              {item.to !== undefined ? (
                <Link
                  to={item.to}
                  onClick={event => handleItemClick(item, event)}
                  aria-current={item.active ? 'page' : undefined}
                  aria-disabled={item.disabled || undefined}
                  aria-busy={item.busy || undefined}
                  tabIndex={item.disabled ? -1 : undefined}
                  className={itemClassName}
                >
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={event => handleItemClick(item, event)}
                  className={itemClassName}
                  disabled={item.disabled}
                  aria-busy={item.busy || undefined}
                  aria-pressed={item.pressed}
                >
                  {content}
                </button>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </Popover>
  );
}

const DropdownMenu: React.FC<DropdownMenuProps> = ({
  items,
  buttonContent,
  buttonTitle = 'Действия',
  ariaLabelledBy,
  align = 'right',
  position = 'bottom',
  className = '',
  disabled = false,
  buttonClassName = '',
  hideTooltip = false,
  stopPropagation = false,
  as = 'div',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const handleButtonClick: React.MouseEventHandler<HTMLButtonElement> = event => {
    if (stopPropagation) event.stopPropagation();
    if (!disabled) setIsOpen(current => !current);
  };
  const stopEventPropagation = stopPropagation ? (event: React.SyntheticEvent) => event.stopPropagation() : undefined;

  const triggerProps = {
    disabled,
    'aria-expanded': isOpen,
    'aria-controls': menuId
  };

  const Root = as;
  return (
    <Root className={`${styles.dropdownMenu} ${className}`}>
      {buttonContent !== undefined ? (
        <button
          {...triggerProps}
          ref={buttonRef}
          title={hideTooltip ? undefined : buttonTitle}
          type="button"
          onClick={handleButtonClick}
          onKeyDown={stopEventPropagation}
          className={`${styles.menuButton} ${buttonClassName}`}
          aria-label={buttonTitle}
          aria-labelledby={ariaLabelledBy}
        >
          {buttonContent}
        </button>
      ) : (
        <IconButton
          {...triggerProps}
          buttonRef={buttonRef}
          title={buttonTitle}
          aria-labelledby={ariaLabelledBy}
          icon="more"
          onClick={handleButtonClick}
          onKeyDown={stopEventPropagation}
          variant="ghost"
          className={buttonClassName}
          hideTooltip={hideTooltip}
        />
      )}
      <MenuSurface
        items={items}
        open={isOpen}
        anchor={buttonRef.current}
        onOpenChange={setIsOpen}
        align={align}
        position={position}
        id={menuId}
      />
    </Root>
  );
};

export default DropdownMenu;
