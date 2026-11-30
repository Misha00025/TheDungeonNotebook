import React, { useState, useEffect } from 'react';
import { CharacterTemplate } from '../../../../../types/characterTemplates';
import { CreateCharacterRequest } from '../../../../../types/characters';
import modalStyles from '@tdn/shared/styles/modal.module.css';
import ModalPortal from '@tdn/shared/ui/ModalPortal/ModalPortal';
import { Button, Input, Select, Textarea } from '@tdn/shared';

interface CharacterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (characterData: CreateCharacterRequest) => Promise<void>;
  templates: CharacterTemplate[];
  title: string;
}

const CharacterModal: React.FC<CharacterModalProps> = ({
  isOpen,
  onClose,
  onSave,
  templates,
  title
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateId, setTemplateId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Сброс формы при открытии/закрытии
  useEffect(() => {
    if (isOpen) {
      setName('');
      setDescription('');
      setTemplateId(templates.length > 0 ? templates[0].id : 0);
    }
  }, [isOpen, templates]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const characterData: CreateCharacterRequest = {
        name,
        description,
        templateId,
      };

      await onSave(characterData);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create character');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalPortal isOpen={isOpen} onClose={onClose}>
      <h2>{title}</h2>
      <form onSubmit={handleSubmit}>
      <div className={modalStyles.modalBody}>
      
      {error && <div className={modalStyles.error}>{error}</div>}
      
        <div className={modalStyles.formGroup}>
          <label>Название персонажа:</label>
          <Input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            variant="single-line"
            required
          />
        </div>

        <div className={modalStyles.formGroup}>
          <label>Описание персонажа:</label>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            variant="multiline"
            rows={3}
            required
          />
        </div>

        <div className={modalStyles.formGroup}>
          <label>Шаблон персонажа:</label>
          <Select
            value={templateId}
            onChange={(e) => setTemplateId(parseInt(e.target.value))}
            variant="single-line"
            required
          >
            <option value={0}>Выберите шаблон</option>
            {templates.map(template => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </Select>
        </div>

          </div>
        <div className={modalStyles.buttons}>
          <Button type="button" onClick={onClose}>
            Отмена
          </Button>
          <Button type="submit" disabled={loading || templateId === 0}>
            {loading ? 'Создание...' : 'Создать'}
          </Button>
        </div>
      </form>
    </ModalPortal>
  );
};

export default CharacterModal;
