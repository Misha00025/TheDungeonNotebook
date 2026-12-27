import React, { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import ToolbarLayout from './Toolbar';
import { SegmentedControl } from '../SegmentedControl/SegmentedControl';
import NumberInput from '../Form/NumberInput';
import styles from './PreviewCanvas.module.css';

export type PreviewCanvasWidthPreset = 'wide' | 'medium' | 'narrow' | 'custom';

export type PreviewCanvasProps = {
  widthPreset: PreviewCanvasWidthPreset;
  onWidthPresetChange: (preset: PreviewCanvasWidthPreset) => void;
  widths?: { wide: number; medium: number; narrow: number };
  customWidth?: number;
  onCustomWidthChange?: (value: number) => void;
  toolbarActions?: ReactNode;
  dataSourceControl?: ReactNode;
  sample?: boolean;
  children: ReactNode;
  className?: string;
};

const defaultWidths = { wide: 960, medium: 640, narrow: 320 };

export function PreviewCanvas({
  widthPreset,
  onWidthPresetChange,
  widths = defaultWidths,
  customWidth,
  onCustomWidthChange,
  toolbarActions,
  dataSourceControl,
  sample = false,
  children,
  className,
}: PreviewCanvasProps) {
  const customEnabled = Number.isFinite(customWidth) && (customWidth ?? 0) > 0 && Boolean(onCustomWidthChange);
  const [customDraft, setCustomDraft] = useState(String(customWidth ?? ''));

  useEffect(() => {
    setCustomDraft(String(customWidth ?? ''));
  }, [customWidth]);

  const options = [
    { value: 'wide', label: 'Широкий' },
    { value: 'medium', label: 'Средний' },
    { value: 'narrow', label: 'Узкий' },
    ...(customEnabled ? [{ value: 'custom', label: 'Произвольный' }] : []),
  ];
  const canvasWidth = widthPreset === 'custom' && customEnabled
    ? customWidth
    : widths[widthPreset === 'custom' ? 'wide' : widthPreset];

  return (
    <section className={[styles.root, className].filter(Boolean).join(' ')}>
      <ToolbarLayout className={styles.toolbar}>
        <SegmentedControl
          label="Ширина предпросмотра"
          options={options}
          value={customEnabled ? widthPreset : widthPreset === 'custom' ? 'wide' : widthPreset}
          onValueChange={(value) => onWidthPresetChange(value as PreviewCanvasWidthPreset)}
          className={styles.presets}
        />
        {widthPreset === 'custom' && customEnabled && (
          <label className={styles.customWidth}>
            Ширина, px
            <NumberInput
              aria-label="Произвольная ширина, px"
              variant="single-line"
              value={customDraft}
              onValueChange={setCustomDraft}
              onValueCommit={(value) => {
                if (value !== null && value > 0) onCustomWidthChange?.(value);
              }}
              min={1}
              step={1}
            />
          </label>
        )}
        {dataSourceControl}
        {sample && <span className={styles.sampleBadge}>Образец</span>}
        {toolbarActions}
      </ToolbarLayout>
      <div className={styles.scrollHost}>
        <div className={styles.viewport} style={{ width: `${canvasWidth}px` }}>
          {children}
        </div>
      </div>
    </section>
  );
}

export type PreviewCanvasMarkerProps = {
  selected: boolean;
  children: ReactNode;
  onSelect?: () => void;
};

export function PreviewCanvasMarker({ selected, children, onSelect }: PreviewCanvasMarkerProps) {
  return (
    <div
      className={[styles.marker, selected && styles.markerSelected].filter(Boolean).join(' ')}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (onSelect && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect();
        }
      }}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      aria-pressed={onSelect ? selected : undefined}
    >
      {children}
    </div>
  );
}
