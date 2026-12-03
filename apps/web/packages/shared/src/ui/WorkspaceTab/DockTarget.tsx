import React from 'react';
import type { DragEvent } from 'react';
import styles from './DockTarget.module.css';

export type DockPlacement = 'merge' | 'left' | 'right' | 'top' | 'bottom';

export type DockTargetProps = {
  dragging: boolean;
  activePlacement?: DockPlacement;
  allowed?: readonly DockPlacement[];
  onPreview: (placement: DockPlacement | null) => void;
  onDrop: (placement: DockPlacement, event: React.DragEvent<HTMLElement>) => void;
  compact?: boolean;
  className?: string;
};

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

        const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          onPreview(placement);
        };
        const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
          const nextTarget = event.relatedTarget;
          if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) return;
          onPreview(null);
        };
        const handleDrop = (event: DragEvent<HTMLDivElement>) => {
          event.preventDefault();
          event.stopPropagation();
          onDrop(placement, event as React.DragEvent<HTMLElement>);
        };

        return (
          <div
            key={placement}
            className={[
              styles.zone,
              styles[placement],
              activePlacement === placement && styles.active,
            ].filter(Boolean).join(' ')}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <span className={styles.label}>{labels[placement]}</span>
          </div>
        );
      })}
    </div>
  );
}
