import React, { useLayoutEffect, useRef, useState } from 'react';
import styles from './InlineValueEditor.module.css';
import EditableValue from './EditableValue';

const InlineValueEditor: React.FC<{ display: React.ReactNode; label: string; disabled: boolean; issue?: string; onCommit: () => void; onCancel?: () => void; children: React.ReactNode; accessory?: React.ReactNode; compactNumeric?: boolean; empty?: boolean; focusStyle?: boolean; fullBleed?: boolean; fillArea?: boolean }> = ({ display, label, disabled, issue, onCommit, onCancel, children, accessory, compactNumeric = false, empty = false, focusStyle = false, fullBleed = false, fillArea = false }) => {
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const finishingRef = useRef(false);
  const [displaySnapshot, setDisplaySnapshot] = useState<React.ReactNode>();
  const [emptySnapshot, setEmptySnapshot] = useState(false);
  const currentDisplay = display;
  const displayContent = editing ? displaySnapshot : currentDisplay;
  const displayIsEmpty = editing ? emptySnapshot : empty;

  useLayoutEffect(() => {
    if (!editing) return;
    const input = rootRef.current?.querySelector<HTMLElement>('input:not([type="checkbox"]), textarea, select, input[type="checkbox"]');
    input?.focus();
    if (input instanceof HTMLInputElement && input.type !== 'checkbox') input.select();
  }, [editing]);

  const finish = (commit: boolean) => {
    if (!editingRef.current || finishingRef.current) return;
    finishingRef.current = true;
    editingRef.current = false;
    setEditing(false);
    setDisplaySnapshot(undefined);
    setEmptySnapshot(false);
    if (commit && !disabled) onCommit();
    else if (!commit) onCancel?.();
  };

  return <div ref={rootRef} className={[styles.editor, compactNumeric ? styles.compactNumeric : '', accessory ? styles.withAccessory : '', fillArea ? styles.fillArea : '', editing ? styles.editing : ''].filter(Boolean).join(' ')} onBlur={event => {
    if (!editingRef.current) return;
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    finish(true);
  }} onKeyDown={event => {
    if (!editingRef.current) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); return; }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing && !(event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault(); event.stopPropagation(); finish(true);
    }
  }}>
      {editing && <EditableValue mode="control" editing focusStyle={focusStyle} fullBleed={fullBleed && !fillArea} className={styles.inputLayer}>{children}</EditableValue>}
        <EditableValue
        className={[styles.trigger, compactNumeric ? styles.compactNumericTrigger : '', fillArea ? styles.fillAreaTrigger : '', editing ? styles.hiddenTrigger : ''].filter(Boolean).join(' ')}
        label={`Изменить показатель ${label}`}
        issue={issue}
        focusStyle={focusStyle}
        disabled={disabled}
        hidden={editing}
        empty={displayIsEmpty}
        onOpen={() => {
          if (editing) return;
          setDisplaySnapshot(currentDisplay);
          setEmptySnapshot(empty);
          finishingRef.current = false;
          editingRef.current = true;
          setEditing(true);
        }}
      >
        {displayContent}
       </EditableValue>
       {accessory && <span onClickCapture={() => finish(false)}>{accessory}</span>}
  </div>;
};

export default InlineValueEditor;
