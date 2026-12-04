import React from 'react';
import type { ReactNode } from 'react';
import { Panel, TabBar, WorkspaceTab } from '@tdn/shared';
import styles from './WorkTabs.module.css';

export type WorkTab<T> = {
  readonly key: string;
  readonly title: string;
  readonly payload: T;
  readonly icon?: ReactNode;
};

export type WorkTabsState<T> = {
  readonly tabs: readonly WorkTab<T>[];
  readonly activeKey: string | undefined;
};

export type WorkTabsCommand<T> =
  | { readonly type: 'open'; readonly tab: WorkTab<T> }
  | { readonly type: 'activate'; readonly key: string }
  | { readonly type: 'close'; readonly key: string }
  | { readonly type: 'update'; readonly tab: WorkTab<T> };

export const reduceWorkTabs = <T,>(
  state: WorkTabsState<T>,
  command: WorkTabsCommand<T>,
): WorkTabsState<T> => {
  switch (command.type) {
    case 'open': {
      const existing = state.tabs.find(tab => tab.key === command.tab.key);
      if (existing) {
        return state.activeKey === existing.key
          ? state
          : { ...state, activeKey: existing.key };
      }
      return {
        tabs: [...state.tabs, command.tab],
        activeKey: command.tab.key,
      };
    }
    case 'activate':
      return state.tabs.some(tab => tab.key === command.key) && state.activeKey !== command.key
        ? { ...state, activeKey: command.key }
        : state;
    case 'close': {
      const index = state.tabs.findIndex(tab => tab.key === command.key);
      if (index < 0) return state;
      const tabs = state.tabs.filter(tab => tab.key !== command.key);
      if (state.activeKey !== command.key) return { ...state, tabs };
      const nextIndex = Math.min(index, tabs.length - 1);
      return { tabs, activeKey: nextIndex < 0 ? undefined : tabs[nextIndex].key };
    }
    case 'update': {
      const index = state.tabs.findIndex(tab => tab.key === command.tab.key);
      if (index < 0 || state.tabs[index] === command.tab) return state;
      const tabs = [...state.tabs];
      tabs[index] = command.tab;
      return { ...state, tabs };
    }
  }
};

export type WorkTabsProps<T> = {
  state: WorkTabsState<T>;
  onActivate: (key: string) => void;
  onRequestClose: (key: string) => void;
  isDirty?: (key: string) => boolean;
  renderPage: (tab: WorkTab<T>) => ReactNode;
};

export function WorkTabs<T>({
  state,
  onActivate,
  onRequestClose,
  isDirty,
  renderPage,
}: WorkTabsProps<T>) {
  return (
    <Panel
      workspace
      title="Рабочая область"
      className={styles.workspace}
      toolbar={
        <TabBar
          aria-label="Рабочие вкладки"
          tabs={state.tabs.map(tab => ({ id: tab.key, label: tab.title }))}
          activeTabId={state.activeKey ?? null}
          onSelect={onActivate}
          renderItem={(item, selection) => {
            const tab = state.tabs.find(candidate => candidate.key === item.id);
            if (!tab) return null;
            return (
              <WorkspaceTab
                title={tab.title}
                icon={tab.icon ?? <></>}
                active={selection.active}
                dirty={isDirty?.(tab.key)}
                onActivate={selection.onSelect}
                onRequestClose={() => onRequestClose(tab.key)}
              />
            );
          }}
        />
      }
    >
      <div className={styles.pages}>
        {state.tabs.map(tab => (
          <div
            key={tab.key}
            className={styles.page}
            hidden={state.activeKey !== tab.key}
          >
            {renderPage(tab)}
          </div>
        ))}
      </div>
    </Panel>
  );
}
