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

type DockGeometry = {
  width: number;
  height: number;
  x: number;
  y: number;
  points: Record<DockPlacement, string>;
};

function createDockGeometry(
  width: number,
  height: number,
  ratio: number,
  cap: number,
  gap: number,
): DockGeometry {
  const x = Math.min(width * ratio, cap);
  const y = Math.min(height * ratio, cap);
  const points: Record<DockPlacement, string> = {
    merge: [
      [x + gap, y + gap],
      [width - x - gap, y + gap],
      [width - x - gap, height - y - gap],
      [x + gap, height - y - gap],
    ].map((point) => point.join(',')).join(' '),
    left: [
      [0, 0],
      [x - gap, y + gap],
      [x - gap, height - y - gap],
      [0, height],
    ].map((point) => point.join(',')).join(' '),
    right: [
      [width, 0],
      [width - x + gap, y + gap],
      [width - x + gap, height - y - gap],
      [width, height],
    ].map((point) => point.join(',')).join(' '),
    top: [
      [0, 0],
      [width, 0],
      [width - x - gap, y - gap],
      [x + gap, y - gap],
    ].map((point) => point.join(',')).join(' '),
    bottom: [
      [0, height],
      [x + gap, height - y + gap],
      [width - x - gap, height - y + gap],
      [width, height],
    ].map((point) => point.join(',')).join(' '),
  };

  return { width, height, x, y, points };
}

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
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const [geometry, setGeometry] = React.useState<DockGeometry | null>(null);

  React.useLayoutEffect(() => {
    if (!dragging || compact) {
      setGeometry(null);
      return;
    }

    const overlay = overlayRef.current;
    if (!overlay) return;

    const measure = () => {
      const { width, height } = overlay.getBoundingClientRect();
      const tokens = window.getComputedStyle(overlay);
      const ratio = Number.parseFloat(tokens.getPropertyValue('--dock-inset-ratio')) / 100;
      const cap = Number.parseFloat(tokens.getPropertyValue('--dock-inset-cap'));
      const gap = Number.parseFloat(tokens.getPropertyValue('--dock-visual-gap'));

      setGeometry(width > 0 && height > 0
        ? createDockGeometry(width, height, ratio, cap, gap)
        : null);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(overlay);
    return () => observer.disconnect();
  }, [dragging, compact]);

  if (!dragging || compact) return null;

  const classes = [styles.overlay, className].filter(Boolean).join(' ');
  const geometryStyle: React.CSSProperties | undefined = geometry
    ? {
      '--dock-x': `${geometry.x}px`,
      '--dock-y': `${geometry.y}px`,
    } as React.CSSProperties
    : undefined;

  return (
    <div ref={overlayRef} className={classes} style={geometryStyle} aria-hidden="true">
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
            {geometry && (
              <svg
                className={styles.outline}
                viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                aria-hidden="true"
                focusable="false"
              >
                <polygon points={geometry.points[placement]} />
              </svg>
            )}
            <span className={styles.label}>{labels[placement]}</span>
          </div>
        );
      })}
    </div>
  );
}
