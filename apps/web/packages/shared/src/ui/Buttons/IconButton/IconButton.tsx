import React from 'react';
import { Link } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';
import buttonStyles from '../../../styles/components/Button.module.css';
import { Spinner } from '../../Spinner/Spinner';
import Tooltip from '../../Tooltip/Tooltip';
import styles from './IconButton.module.css';

export type IconType = 'edit' | 'delete' | 'add' | 'view' | 'search' | 'close' | 'menu' | 'check' | 'status-info' | 'status-warning' | 'status-error' | 'undo' | 'sort' | 'sort-up' | 'sort-down' | 'arrow-up' | 'arrow-down' | 'arrow-left' | 'chevron-left' | 'chevron-right' | 'chevron-down' | 'people' | 'copy' | 'more' | 'expand-all' | 'collapse-all' | 'calendar-date' | 'calendar-shift' | 'settings';

type IconButtonVisualProps = {
  icon: IconType;
  title: string;
  ariaLabel?: string;
  size?: 'small' | 'medium' | 'large';
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  className?: string;
  selected?: boolean;
  hideTooltip?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  'aria-pressed'?: boolean;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-labelledby'?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLButtonElement>;
};

export type IconButtonProps = IconButtonVisualProps & (
  | { to?: never; onClick: React.MouseEventHandler<HTMLButtonElement> }
  | { to: LinkProps['to']; onClick?: never }
);

const iconGlyphs: Record<IconType, React.ReactNode> = {
  edit: <g strokeWidth="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></g>,
  delete: <g strokeWidth="2"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></g>,
  add: <g strokeWidth="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></g>,
  view: <g strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></g>,
  search: <g strokeWidth="2"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></g>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  check: <path d="m5 12 4 4L19 6" />,
  'status-info': <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  'status-warning': <><path d="M10.3 4.3 2.8 17.2A2 2 0 0 0 4.5 20h15a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0z" /><path d="M12 9v4M12 16h.01" /></>,
  'status-error': <><circle cx="12" cy="12" r="9" /><path d="m9 9 6 6m0-6-6 6" /></>,
  undo: <path d="m9 4-5 5 5 5M4 9h10a6 6 0 0 1 0 12h-2" />,
  sort: <g strokeWidth="2"><path d="M3 6h18" /><path d="M7 12h10" /><path d="M3 18h18" /></g>,
  'sort-up': <g strokeWidth="2"><path d="M3 18h12" /><path d="M7 15l-4 4-4-4" /><path d="M7 3v18" /></g>,
  'sort-down': <g strokeWidth="2"><path d="M3 6h12" /><path d="M7 10l4 4 4-4" /><path d="M7 3v18" /></g>,
  'arrow-up': <g strokeWidth="2"><path d="M12 19V5M5 12l7-7 7 7" /></g>,
  'arrow-down': <g strokeWidth="2"><polyline points="6 9 12 15 18 9" /></g>,
  'arrow-left': <g strokeWidth="2"><path d="M20 12H4M11 5l-7 7 7 7" /></g>,
  'chevron-left': <g strokeWidth="2"><path d="m14 5-7 7 7 7" /></g>,
  'chevron-right': <g strokeWidth="2"><path d="m10 5 7 7-7 7" /></g>,
  'chevron-down': <g strokeWidth="2"><path d="m5 10 7 7 7-7" /></g>,
  people: <g strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></g>,
  copy: <><rect x="8" y="8" width="13" height="13" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  'expand-all': <><path d="m8 4 4 4 4-4M8 10l4 4 4-4M4 6v12M20 6v12" /><path d="M4 6h2M18 6h2M4 18h2M18 18h2" /></>,
  'collapse-all': <><path d="m8 8 4-4 4 4M8 14l4-4 4 4M4 6v12M20 6v12" /><path d="M4 6h2M18 6h2M4 18h2M18 18h2" /></>,
  'calendar-date': <><rect x="3.5" y="5" width="17" height="15.5" rx="1.5" /><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M7.5 13h.01M12 13h.01M16.5 13h.01M7.5 16.5h.01" /><circle cx="16.5" cy="16.5" r="2.5" /></>,
  'calendar-shift': <><rect x="3.5" y="5" width="17" height="15.5" rx="1.5" /><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M7 14h10m-3-3 3 3-3 3" /></>,
  settings: <><path d="m10 3.5-.6 2.2a6.8 6.8 0 0 0-1.6.9L5.7 5.8 4 8.7l1.8 1.4a7.2 7.2 0 0 0 0 1.8L4 13.3l1.7 2.9 2.1-.8a6.8 6.8 0 0 0 1.6.9l.6 2.2h4l.6-2.2a6.8 6.8 0 0 0 1.6-.9l2.1.8 1.7-2.9-1.8-1.4a7.2 7.2 0 0 0 0-1.8L20 8.7l-1.7-2.9-2.1.8a6.8 6.8 0 0 0-1.6-.9L14 3.5z" /><circle cx="12" cy="11" r="2.5" /></>,
};

export function UiIcon({ icon }: { icon: IconType }) {
  return <svg className={styles.svgIcon} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{iconGlyphs[icon]}</svg>;
}

const IconButton: React.FC<IconButtonProps> = (props) => {
  const {
    icon,
    title,
    ariaLabel,
    size = 'medium',
    variant = 'ghost',
    disabled = false,
    busy = false,
    className,
    selected = false,
    hideTooltip = false,
    ['aria-labelledby']: ariaLabelledBy
  } = props;
  const classes = `${buttonStyles.control} ${buttonStyles[variant]} ${styles.iconButton} ${styles[size]}${selected ? ` ${styles.selected}` : ''}${className ? ` ${className}` : ''}`;
  const iconContent = <span className={styles.iconContent} data-busy={busy || undefined}><UiIcon icon={icon} /></span>;
  const accessibleName = ariaLabel ?? title;

  const renderControl = (tooltipProps: { 'aria-describedby'?: string }) => {
    if ('to' in props && props.to !== undefined) {
      if (disabled || busy) {
        return <span className={classes} aria-label={accessibleName} aria-labelledby={ariaLabelledBy} aria-describedby={tooltipProps['aria-describedby']} aria-disabled="true" aria-busy={busy || undefined}>{iconContent}{busy && <Spinner size={16} className={styles.busySpinner} />}</span>;
      }

      return <Link to={props.to} className={classes} aria-label={accessibleName} aria-labelledby={ariaLabelledBy} aria-describedby={tooltipProps['aria-describedby']}>{iconContent}</Link>;
    }

    return (
      <button
        type='button'
        className={classes}
        onClick={props.onClick}
        onKeyDown={props.onKeyDown}
        ref={props.buttonRef}
        aria-label={accessibleName}
        aria-describedby={tooltipProps['aria-describedby']}
        aria-busy={busy || undefined}
        aria-pressed={props['aria-pressed']}
        aria-expanded={props['aria-expanded']}
        aria-controls={props['aria-controls']}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled || busy}
      >
        {iconContent}
        {busy && <Spinner size={16} className={styles.busySpinner} />}
      </button>
    );
  };

  return <Tooltip text={title} suppress={hideTooltip}>{renderControl}</Tooltip>;
};

export default IconButton;
