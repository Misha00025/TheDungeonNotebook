import React from 'react';
import type { DragEvent } from 'react';
import type { DragDropTargetHandlers } from '../hooks/useDragDrop';
import styles from './DockTarget.module.css';

export type DockPlacement = 'merge' | 'left' | 'right' | 'top' | 'bottom';

type DockTargetBaseProps = {
  dragging: boolean;
  activePlacement?: DockPlacement;
  allowed?: readonly DockPlacement[];
  compact?: boolean;
  className?: string;
};

export type DockTargetProps = DockTargetBaseProps & (
  | {
    getTargetProps: (placement: DockPlacement) => DragDropTargetHandlers;
    onPreview?: (placement: DockPlacement | null) => void;
    onDrop?: (placement: DockPlacement, event: React.DragEvent<HTMLElement>) => void;
  }
  | {
    getTargetProps?: undefined;
    onPreview: (placement: DockPlacement | null) => void;
    onDrop: (placement: DockPlacement, event: React.DragEvent<HTMLElement>) => void;
  }
);

const placements: readonly DockPlacement[] = ['merge', 'left', 'right', 'top', 'bottom'];

const labels: Record<DockPlacement, string> = {
  merge: 'Объединить',
  left: 'Слева',
  right: 'Справа',
  top: 'Сверху',
  bottom: 'Снизу',
};

export function DockTarget({
  dragging,
  activePlacement,
  allowed,
  onPreview,
  onDrop,
  getTargetProps,
  compact = false,
  className,
}: DockTargetProps) {
  if (!dragging || compact) return null;

  const classes = [styles.overlay, className].filter(Boolean).join(' ');

  return (
    <div className={classes} aria-hidden="true">
      {placements.map((placement) => {
        const isAllowed = allowed === undefined || allowed.includes(placement);
        if (!isAllowed) return null;

        const eventProps: DragDropTargetHandlers = getTargetProps
          ? getTargetProps(placement)
          : {
            onDragOver: (event: DragEvent<HTMLElement>) => {
              event.preventDefault();
              onPreview?.(placement);
            },
            onDragLeave: (event: DragEvent<HTMLElement>) => {
              const nextTarget = event.relatedTarget;
              if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
              onPreview?.(null);
            },
            onDrop: (event: DragEvent<HTMLElement>) => {
              event.preventDefault();
              event.stopPropagation();
              onDrop?.(placement, event);
            },
          };

        return (
          <div
            key={placement}
            className={[
              styles.zone,
              styles[placement],
              activePlacement === placement && styles.active,
            ].filter(Boolean).join(' ')}
            {...eventProps}
          >
            <span className={styles.label}>{labels[placement]}</span>
          </div>
        );
      })}
    </div>
  );
}
