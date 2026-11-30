import React, { useLayoutEffect, useRef, useState } from 'react';
import styles from './InlineValueEditor.module.css';
import EditableValue from './EditableValue';

const InlineValueEditor: React.FC<{ display: React.ReactNode; label: string; disabled: boolean; issue?: string; onCommit: () => void; children: React.ReactNode }> = ({ display, label, disabled, issue, onCommit, children }) => {
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const finishingRef = useRef(false);
  const [height, setHeight] = useState<number>();
  const displayContent = <>{display}{issue && <span className={styles.issue} aria-hidden="true">!</span>}</>;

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
    if (commit && !disabled) onCommit();
  };

  return <div ref={rootRef} className={styles.editor} style={editing && height !== undefined ? { height } : undefined} onBlur={event => {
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
      {editing ? <div className={styles.inputLayer}>{children}</div> : <EditableValue
        label={`Изменить показатель ${label}`}
        issue={issue}
        disabled={disabled}
        onOpen={() => {
          if (editing) return;
          const bounds = rootRef.current?.querySelector('button')?.getBoundingClientRect();
          if (bounds) setHeight(bounds.height);
          finishingRef.current = false;
          editingRef.current = true;
          setEditing(true);
        }}
      >
        {displayContent}
      </EditableValue>}
  </div>;
};

export default InlineValueEditor;
