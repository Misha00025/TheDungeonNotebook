import React, { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styles from './Splitter.module.css';

export type SplitterProps = {
  orientation: 'vertical' | 'horizontal';
  value: number;
  min: number;
  max: number;
  onValueChange: (value: number) => void;
  label: string;
  step?: number;
  direction?: 1 | -1;
  className?: string;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function Splitter({
  orientation,
  value,
  min,
  max,
  onValueChange,
  label,
  step = 10,
  direction = 1,
  className,
}: SplitterProps) {
  const dragStart = useRef<{ pointerId: number; axis: number; value: number } | null>(null);
  const [pressed, setPressed] = useState(false);
  const axis = orientation === 'vertical' ? 'x' : 'y';
  const currentValue = clamp(Number.isFinite(value) ? value : min, min, max);

  const startResize = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragStart.current = {
      pointerId: event.pointerId,
      axis: orientation === 'vertical' ? event.clientX : event.clientY,
      value: currentValue,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPressed(true);
    event.preventDefault();
  };

  const resize = (event: PointerEvent<HTMLDivElement>) => {
    const start = dragStart.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const position = orientation === 'vertical' ? event.clientX : event.clientY;
    onValueChange(clamp(start.value + (position - start.axis) * direction, min, max));
  };

  const finishResize = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current?.pointerId !== event.pointerId) return;
    dragStart.current = null;
    setPressed(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const negativeKey = orientation === 'vertical' ? 'ArrowLeft' : 'ArrowUp';
    const positiveKey = orientation === 'vertical' ? 'ArrowRight' : 'ArrowDown';
    if (event.key === negativeKey || event.key === positiveKey) {
      event.preventDefault();
      const delta = event.key === positiveKey ? step : -step;
      onValueChange(clamp(currentValue + delta * direction, min, max));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onValueChange(min);
    } else if (event.key === 'End') {
      event.preventDefault();
      onValueChange(max);
    }
  };

  return (
    <div
      className={[styles.splitter, styles[orientation], pressed && styles.pressed, className].filter(Boolean).join(' ')}
      role="separator"
      aria-label={label}
      aria-orientation={orientation}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={currentValue}
      tabIndex={0}
      onPointerDown={startResize}
      onPointerMove={resize}
      onPointerUp={finishResize}
      onPointerCancel={finishResize}
      onKeyDown={handleKeyDown}
    />
  );
}
