import React from 'react';
import type { ReactNode } from 'react';
import type { To } from 'react-router-dom';
import DropdownMenu from '../DropdownMenu/DropdownMenu';
import EntityListItem from './EntityListItem';

type EntityReferenceUnavailableProps = {
  available: false;
  unavailableLabel?: string;
  className?: string;
};

type EntityReferenceAvailableBaseProps = {
  available: true;
  title: string;
  icon: ReactNode;
  description?: string;
  className?: string;
  onOpenBeside?: () => void;
};

type EntityReferenceAvailableProps = EntityReferenceAvailableBaseProps & (
  | { to: To; onOpen?: never }
  | { to?: never; onOpen: () => void }
);

export type EntityReferenceProps =
  | EntityReferenceUnavailableProps
  | EntityReferenceAvailableProps;

const EntityReference: React.FC<EntityReferenceProps> = props => {
  if (!props.available) {
    return (
      <EntityListItem
        title={props.unavailableLabel ?? 'Материал недоступен'}
        density="compact"
        className={props.className}
      />
    );
  }

  const { title, icon, description, className, onOpenBeside } = props;
  const actions = onOpenBeside != null
    ? <DropdownMenu
      buttonTitle="Дополнительные действия"
      items={[{ label: 'Открыть рядом', onClick: onOpenBeside }]}
    />
    : undefined;

  const itemProps = {
    title,
    leading: icon,
    description,
    density: 'compact' as const,
    className,
    actions
  };

  return 'to' in props && props.to !== undefined
    ? <EntityListItem {...itemProps} to={props.to} />
    : <EntityListItem {...itemProps} onOpen={props.onOpen} />;
};

export default EntityReference;
