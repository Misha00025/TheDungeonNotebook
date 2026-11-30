import React, { useState, useEffect } from 'react';
import modalStyles from '@tdn/shared/styles/modal.module.css';
import { TemplateCategory } from '../../../../../types/groupSchemas';
import ModalPortal from '@tdn/shared/ui/ModalPortal/ModalPortal';
import Button from '@tdn/shared/ui/Buttons/Button';
import Input from '@tdn/shared/ui/Form/Input';

interface CategoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (category: TemplateCategory) => void;
  category?: TemplateCategory | null;
  title: string;
}

const CategoryModal: React.FC<CategoryModalProps> = ({
  isOpen,
  onClose,
  onSave,
  category,
  title
}) => {
  const [name, setName] = useState('');

  useEffect(() => {
    if (category) {
      setName(category.name);
    } else {
      setName('');
    }
  }, [category, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      name,
      fields: category?.fields || []
    });
  };

  return (
    <ModalPortal isOpen={isOpen} onClose={onClose}>
      <h2>{title}</h2>
      <form onSubmit={handleSubmit}>
      <div className={modalStyles.modalBody}>
        <div className={modalStyles.formGroup}>
          <label>Название категории:</label>
          <Input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        </div>
        <div className={modalStyles.buttons}>
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit">
            Сохранить
          </Button>
        </div>
        </form>
    </ModalPortal>
  );
};

export default CategoryModal;
