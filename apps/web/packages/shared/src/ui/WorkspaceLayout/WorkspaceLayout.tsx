import React from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import styles from './WorkspaceLayout.module.css';

export type WorkspaceLayoutProps = HTMLAttributes<HTMLDivElement> & {
  navigation: ReactNode;
  children: ReactNode;
  mobileNavigation?: ReactNode;
  mobileNavigationLayout?: 'row';
  mobileNavigationVisible?: boolean;
  fluid?: boolean;
  bounded?: boolean;
};

export default function WorkspaceLayout({ navigation, children, mobileNavigation, mobileNavigationLayout, mobileNavigationVisible = true, fluid = false, bounded = false, className, ...props }: WorkspaceLayoutProps) {
  return (
    <div {...props} className={[styles.workspace, fluid && styles.fluid, bounded && styles.bounded, mobileNavigation != null && styles.hasMobileNavigation, mobileNavigationLayout === 'row' && styles.mobileNavigationRow, !mobileNavigationVisible && styles.mobileNavigationHidden, className].filter(Boolean).join(' ')}>
      <div className={styles.grid}>
        <aside className={styles.navigation}>{navigation}</aside>
        <div className={styles.content}>{children}</div>
      </div>
      {mobileNavigation}
    </div>
  );
}
