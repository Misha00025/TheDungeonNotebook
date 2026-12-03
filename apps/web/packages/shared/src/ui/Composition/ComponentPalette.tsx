import React from 'react';
import type { ReactNode } from 'react';
import IconButton from '../Buttons/IconButton/IconButton';
import List from '../List/List';
import ListItem from '../List/ListItem';
import PanelHeader from '../Panel/PanelHeader';
import SearchBar from '../Search/SearchBar';
import StatePanel from '../StatePanel/StatePanel';
import { Section } from './Section';

export type ComponentPaletteGroup = {
  id: string;
  label: string;
  items: readonly {
    id: string;
    label: string;
    icon: ReactNode;
    description?: string;
    disabled?: boolean;
  }[];
};

export type ComponentPaletteProps = {
  title: string;
  groups: readonly ComponentPaletteGroup[];
  onAdd: (id: string) => void;
  search?: {
    query: string;
    onQueryChange: (query: string) => void;
  };
  className?: string;
};

export function ComponentPalette({
  title,
  groups,
  onAdd,
  search,
  className,
}: ComponentPaletteProps) {
  const hasItems = groups.some((group) => group.items.length > 0);

  return (
    <Section
      title={title}
      className={className}
    >
      {search != null && (
        <SearchBar
          searchTerm={search.query}
          onSearchChange={search.onQueryChange}
          aria-label={`Поиск: ${title}`}
        />
      )}
      {!hasItems ? (
        <StatePanel kind="empty">Нет доступных компонентов.</StatePanel>
      ) : (
        groups.map((group) => (
          group.items.length > 0 && (
            <section key={group.id} aria-label={group.label}>
              <PanelHeader title={group.label} />
              <List variant="grouped" gap="small">
                {group.items.map((item) => (
                  <ListItem
                    key={item.id}
                    leading={item.icon}
                    secondary={item.description}
                    actions={(
                      <IconButton
                        icon="add"
                        title={`Добавить: ${item.label}`}
                        ariaLabel={`Добавить: ${item.label}`}
                        onClick={() => onAdd(item.id)}
                        disabled={item.disabled}
                        size="small"
                      />
                    )}
                  >
                    {item.label}
                  </ListItem>
                ))}
              </List>
            </section>
          )
        ))
      )}
    </Section>
  );
}
