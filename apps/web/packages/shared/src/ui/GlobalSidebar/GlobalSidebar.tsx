// Общая боковая панель приложения (тикет #36).
//
// Единый компонент для всех приложений (хаб и remotes) — раньше логика
// дублировалась в apps/hub/src/components/HubSidebar и в
// packages/shared/src/ui/GlobalSidebar/SidebarDrawer. Теперь один источник.
//
// Поведение (1:1 по прототипу sidebar-rail.html):
//   ПК (≥768px), свёрнуто (isOpen=false): постоянный рейл ~60px слева с
//     иконками, всегда виден. Рабочая область занимает остаток окна
//     (margin-left: var(--rail-width) — см. .app-content в globals.css).
//   ПК, развёрнуто (isOpen=true): drawer 300px ПОВЕРХ контента (overlay +
//     затемнение). Контент НЕ сдвигается.
//   Мобильный (<768px): рейл скрыт; сверху липкая плашка с ☰ и названием;
//     drawer открывается во всю ширину (overlay); контент получает padding-top.
//
// Состояние isOpen берётся из общего SidebarContext (персистится в localStorage).
// Тема — только через переменные темы (--bg-primary, --text-primary,
// --border-color, --accent-color, --bg-secondary); prefers-color-scheme не
// используется.

import React, { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSidebar } from '../SidebarContext';
import { useAuth } from '../../auth/useAuth';
import ThemeToggle from '../Buttons/ThemeToggle/ThemeToggle';
import { UiIcon } from '../Buttons/IconButton/IconButton';
import Tooltip from '../Tooltip/Tooltip';
import type { NavItem } from '../navigation';
import styles from './GlobalSidebar.module.css';

interface GlobalSidebarProps {
  navItems: NavItem[];
  /** Название приложения в верхней плашке (мобильные). */
  brand?: string;
  /** Заголовок drawer'а. */
  title?: string;
  /** Оставлено для обратной совместимости; на раскладку не влияет. */
  mode?: 'inline' | 'fixed';
  variant?: 'sidebar' | 'header';
  context?: ReactNode;
  mobileHeadingRef?: Ref<HTMLDivElement>;
  mobileMenuRef?: Ref<HTMLDivElement>;
  flow?: boolean;
}

const GlobalSidebar: React.FC<GlobalSidebarProps> = ({
  navItems,
  brand = 'The Dungeon Notebook',
  title = 'Меню',
  variant = 'sidebar',
  context,
  mobileHeadingRef,
  mobileMenuRef,
  flow = false,
}) => {
  const { isOpen, open, close } = useSidebar();
  const { logout } = useAuth();
  const location = useLocation();
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      return;
    } finally {
      setLoggingOut(false);
    }
  };

  const isActive = (path: string): boolean => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <>
      <header className={`${styles.topbar} ${variant === 'header' ? styles.headerVariant : ''} ${flow && variant === 'header' ? styles.flow : ''}`}>
        <button className={styles.burger} onClick={open} aria-label="Открыть меню">
          <span className={styles.legacyBurger}>☰</span>
          <span className={styles.mobileBurger}><UiIcon icon="menu" /></span>
        </button>
        <span className={styles.brand}>{brand}</span>
        {variant === 'header' && mobileHeadingRef && <div ref={mobileHeadingRef} className={styles.mobileHeading} />}
        {variant === 'header' && (
          <>
            <nav className={styles.headerNav} aria-label="Основная навигация">
              {navItems.map((item) => (
                <Link
                  key={item.id}
                  to={item.path}
                  className={`${styles.headerLink} ${isActive(item.path) ? styles.active : ''}`}
                  aria-current={isActive(item.path) ? 'page' : undefined}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            <div className={styles.context}>{context}</div>
            <div className={styles.headerActions}>
              <button className={styles.headerLogout} onClick={handleLogout} disabled={loggingOut}>
                Выйти
              </button>
              <ThemeToggle />
            </div>
          </>
        )}
      </header>

      {variant === 'sidebar' && <nav className={styles.rail} aria-label="Основная навигация">
        <Tooltip text="Развернуть">
          {tooltipProps => (
            <button
              className={`${styles.railItem} ${styles.railToggle}`}
              onClick={open}
              aria-label="Развернуть меню"
              aria-describedby={tooltipProps['aria-describedby']}
            >
              ☰
            </button>
          )}
        </Tooltip>
        <div className={styles.railSep} />
        {navItems.map((item) => (
          <Tooltip key={item.id} text={item.label}>
            {tooltipProps => (
              <Link
                to={item.path}
                className={`${styles.railItem} ${isActive(item.path) ? styles.active : ''}`}
                aria-label={item.label}
                aria-current={isActive(item.path) ? 'page' : undefined}
                aria-describedby={tooltipProps['aria-describedby']}
              >
                {item.icon}
              </Link>
            )}
          </Tooltip>
        ))}
        <div className={styles.spacer} />
        <ThemeToggle variant="rail" />
      </nav>}

      {isOpen && <div className={styles.overlay} onClick={close} />}

      <aside className={`${styles.drawer} ${isOpen ? styles.open : styles.closed}`}>
        <div className={styles.drawerHeader}>
          <span className={styles.drawerTitle}>{title}</span>
          <button className={styles.closeBtn} onClick={close} aria-label="Закрыть меню">
            <UiIcon icon="close" />
          </button>
        </div>

        <nav className={styles.drawerNav}>
          {navItems.map((item) => (
            <Link
              key={item.id}
              to={item.path}
              className={`${styles.navItem} ${isActive(item.path) ? styles.active : ''}`}
              onClick={close}
              aria-current={isActive(item.path) ? 'page' : undefined}
            >
              <span className={styles.icon}>{item.icon}</span>
              <span className={styles.label}>{item.label}</span>
            </Link>
          ))}
        </nav>

        {mobileMenuRef && <div ref={mobileMenuRef} className={styles.mobileMenu} hidden={!isOpen} />}

        <div className={styles.drawerFooter}>
          <div className={styles.footerRow}>
            <button className={styles.footerBtn} onClick={handleLogout} disabled={loggingOut}>
              <span className={styles.icon}>🚪</span>
              <span className={styles.label}>Выйти</span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>
    </>
  );
};

export default GlobalSidebar;
