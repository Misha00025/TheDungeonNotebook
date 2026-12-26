import React, { useLayoutEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Badge } from '../Panel/Panel';
import Input from '../Form/Input';
import IconButton from '../Buttons/IconButton/IconButton';
import FieldSet from '../Form/FieldSet';
import FieldFeedback from '../Form/FieldFeedback';
import Button from '../Buttons/Button';
import styles from './Tags.module.css';

export type TagItem = { key: string; label: string };
export type AuthoredTagRow = {
  key: string;
  value: string;
  label: string;
  validation?: string;
  change: (value: string) => void;
  remove: () => void;
};
export type TagSet =
  | { mode: 'read'; items: readonly TagItem[] }
  | { mode: 'edit'; rows: readonly AuthoredTagRow[]; add: () => void; disabled?: boolean };

export type TagsProps = {
  value: TagSet;
  label?: string;
  compact?: boolean;
  id?: string;
};

export default function Tags({ value, label, compact = false, id }: TagsProps) {
  const areaRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const counterRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const [visibleCount, setVisibleCount] = useState(value.mode === 'read' ? value.items.length : 0);
  const items = value.mode === 'read' ? value.items : [];
  const signature = items.map(item => `${item.key}\u0000${item.label}`).join('\u0001');

  useLayoutEffect(() => {
    if (!compact || value.mode !== 'read') return;
    const area = areaRef.current;
    if (!area) return;
    const measure = () => {
      if (items.length === 0 || area.clientWidth <= 0) {
        setVisibleCount(0);
        return;
      }
      const gap = Number.parseFloat(getComputedStyle(area).columnGap) || 0;
      const widths = items.map((_, index) => tagRefs.current[index]?.getBoundingClientRect().width ?? 0);
      let bestCount = 0;
      let prefixWidth = 0;
      for (let count = 0; count <= items.length; count += 1) {
        const remaining = items.length - count;
        const counterWidth = remaining > 0 ? counterRefs.current[remaining]?.getBoundingClientRect().width ?? 0 : 0;
        const required = prefixWidth + (count ? gap * (count - 1) : 0)
          + (remaining ? (count ? gap : 0) + counterWidth : 0);
        if (required <= area.clientWidth) bestCount = count;
        if (count < items.length) prefixWidth += widths[count];
      }
      setVisibleCount(bestCount);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    if (measureRef.current) observer.observe(measureRef.current);
    return () => observer.disconnect();
  }, [compact, signature, value.mode, items]);

  if (value.mode === 'edit') {
    if (!label && value.rows.length === 0) return <Button type="button" size="small" variant="secondary" disabled={value.disabled} onClick={value.add}>Добавить тег</Button>;
    const content = <>
      {value.rows.map(row => <div className={styles.editRow} key={row.key}>
        <FieldFeedback getError={() => row.validation}>{feedback => <Input
          ref={feedback.ref}
          variant="single-line"
          aria-label={row.label}
          aria-describedby={feedback['aria-describedby']}
          value={row.value}
          disabled={value.disabled}
          aria-invalid={feedback['aria-invalid']}
          onChange={(event: ChangeEvent<HTMLInputElement>) => row.change(event.target.value)}
        />}</FieldFeedback>
        <IconButton icon="delete" title={`Удалить ${row.label}`} ariaLabel={`Удалить ${row.label}`} size="small"
          variant="secondary" disabled={value.disabled} onClick={row.remove} />
      </div>)}
      <Button type="button" size="small" variant="secondary" disabled={value.disabled} onClick={value.add}>Добавить тег</Button>
    </>;
    return label ? <FieldSet legend={label} className={styles.editor}>{content}</FieldSet> : <div className={styles.editor}>{content}</div>;
  }
  if (items.length === 0) return null;
  const shown = compact ? items.slice(0, visibleCount) : items;
  const content = <div ref={areaRef} className={[styles.area, compact && styles.compact].filter(Boolean).join(' ')}>
    {shown.map(item => <Badge key={item.key} className={styles.badge}>{item.label}</Badge>)}
    {compact && visibleCount < items.length && <Badge className={styles.badge}>+{items.length - visibleCount}</Badge>}
    {compact && <div ref={measureRef} className={styles.measure} aria-hidden="true">
      {items.map((item, index) => <span key={item.key} ref={element => { tagRefs.current[index] = element; }} className={styles.measureItem}><Badge className={styles.badge}>{item.label}</Badge></span>)}
      {items.map((_, index) => {
        const remaining = items.length - index;
        return <span key={`counter-${remaining}`} ref={element => { counterRefs.current[remaining] = element; }} className={styles.measureItem}><Badge className={styles.badge}>+{remaining}</Badge></span>;
      })}
    </div>}
  </div>;
  return label ? <FieldSet legend={label} id={id}>{content}</FieldSet> : React.cloneElement(content, { id });
}
