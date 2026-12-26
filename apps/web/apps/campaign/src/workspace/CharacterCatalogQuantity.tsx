import React, { useRef } from 'react';
import { Button, DataTableActions, DataTableNote, DataTableStack, FieldFeedback, IconButton } from './CampaignSheetUI';
import { SheetInput as Input } from './CharacterSheetControls';
import type { CharacterCatalogEntryEnvelope } from './catalogTypes';
import { ApiError } from './Feedback';
import EditableValue from './EditableValue';
import styles from './CharacterCatalogQuantity.module.css';
import { quantityDisplay, useCharacterCatalogQuantityViewModel } from './CharacterCatalogQuantityViewModel';

export type CharacterCatalogQuantityProps = {
  entry: CharacterCatalogEntryEnvelope;
  readOnly?: boolean;
  preview?: boolean;
  onStateChange: (id: string, active: boolean) => void;
  onSaved?: (updated: CharacterCatalogEntryEnvelope) => void;
};

const CharacterCatalogQuantity: React.FC<CharacterCatalogQuantityProps> = ({ entry, readOnly = false, preview = false, onStateChange, onSaved }) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const quantity = useCharacterCatalogQuantityViewModel({
    entry, readOnly, preview, onStateChange, onSaved, registerBestiary: true,
    focusProblem: () => editorRef.current?.focus(),
  });
  if (!quantity.editing && (!quantity.writable || !quantity.entryEditable)) return <span>{quantity.displayed}</span>;

  const quantitySlotClass = entry.definition.quantityUnit === 'Whole' ? styles.whole
    : entry.definition.quantityUnit === 'Fractional' ? styles.fractional : styles.single;
  const input = <EditableValue mode="control" focusStyle touchCue className={`${styles.quantityControl} ${quantitySlotClass}`}>
    <div className={styles.quantityValue}>
      <span className={styles.measure} aria-hidden="true">{quantity.sizingDisplay}</span>
      <FieldFeedback getError={() => quantity.validationMessage}>{feedback => <Input
        className={styles.quantityInput}
        variant="embedded"
        ref={feedback.ref}
        aria-label={`Количество: ${entry.definition.name}`}
        aria-describedby={[feedback['aria-describedby'], quantity.operationMessage ? quantity.statusId : undefined].filter(Boolean).join(' ') || undefined}
        inputMode="decimal"
        value={quantity.editing ? quantity.raw : quantityDisplay(entry)}
        disabled={quantity.busy || !quantity.writable || !quantity.newPolicyCanEdit || quantity.blocked}
        aria-invalid={Boolean(feedback['aria-invalid'] || quantity.operationMessage) || undefined}
        onFocus={() => { if (!quantity.editing) quantity.begin(); else quantity.arm(); }}
        onChange={event => {
          if (!quantity.editing) quantity.begin(event.target.value);
          else quantity.setRaw(event.target.value);
          quantity.setFailure();
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); void quantity.save(); }
          if (event.key === 'Escape' && !quantity.blocked && !quantity.busy) { event.preventDefault(); quantity.cancel(); }
        }}
        onBlur={event => {
          if (event.relatedTarget instanceof Node && editorRef.current?.contains(event.relatedTarget)
            || quantity.blocked || quantity.busy) return;
          if (quantity.quantityDirty) void quantity.save();
          else quantity.cancel();
        }}
      />}</FieldFeedback>
    </div>
  </EditableValue>;

  return <DataTableStack>
    <DataTableActions ref={editorRef} className={styles.quantityActions} onMouseDown={event => {
      if ((event.target as HTMLElement).closest('button[aria-label="Отменить изменение количества"]')) event.preventDefault();
    }}>
      {input}
      {quantity.quantityDirty && !quantity.blocked
        ? <IconButton icon="close" size="small" variant="secondary" title="Отменить изменение количества" ariaLabel="Отменить изменение количества" disabled={quantity.busy} onClick={quantity.cancel} />
        : <span className={styles.cancelSpacer} aria-hidden="true" />}
    </DataTableActions>
    {(quantity.busy || quantity.operationMessage) && <DataTableNote id={quantity.statusId} role="status">{quantity.busy ? 'Сохранение…' : quantity.operationMessage}</DataTableNote>}
    {!quantity.newPolicyCanEdit && <DataTableStack>
      <DataTableNote>Формат количества изменился. Черновик нельзя сохранить.</DataTableNote>
      <DataTableActions><Button type="button" size="small" variant="secondary" disabled={quantity.blocked || quantity.busy} onClick={quantity.cancel}>Отменить черновик</Button></DataTableActions>
    </DataTableStack>}
    {quantity.blocked && <DataTableStack>
      {quantity.unavailable && <DataTableNote>Запись недоступна; черновик сохранён до отмены.</DataTableNote>}
      {Boolean(quantity.recoveryError) && !quantity.unavailable && <ApiError error={quantity.recoveryError} />}
      {Boolean(quantity.recoveryError) && <Button type="button" size="small" variant="secondary" disabled={quantity.recoveryBusy} onClick={() => void quantity.reconcile()}>Повторить сверку</Button>}
      {!quantity.unavailable && !quantity.recoveryEntry && !quantity.recoveryError && <Button type="button" size="small" variant="secondary" disabled={quantity.recoveryBusy} onClick={() => void quantity.reconcile()}>{quantity.recoveryBusy ? 'Сверка…' : 'Сверить'}</Button>}
      {quantity.recoveryEntry && <>
        <DataTableNote>На сервере: {quantityDisplay(quantity.recoveryEntry) || '—'}; черновик: {quantity.raw || '—'}</DataTableNote>
        <Button type="button" size="small" variant="secondary" onClick={quantity.useLatest}>Использовать актуальное</Button>
        <Button type="button" size="small" variant="secondary" onClick={quantity.keepDraft}>Оставить черновик</Button>
      </>}
      {quantity.unavailable && <Button type="button" size="small" variant="secondary" onClick={quantity.cancel}>Отменить черновик</Button>}
    </DataTableStack>}
  </DataTableStack>;
};

export default CharacterCatalogQuantity;
