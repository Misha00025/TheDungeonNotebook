import React, { useEffect, useState } from 'react';
import { useProfile } from '@tdn/shared/auth/useProfile';
import { Button, FieldFeedback, Notification, userAPI } from '@tdn/shared';
import type { NotificationKind } from '@tdn/shared';
import buttonStyles from '@tdn/shared/styles/components/Button.module.css';
import inputStyles from '@tdn/shared/styles/components/Input.module.css';
import styles from '@tdn/shared/styles/common.module.css';
import { useAuth } from '@tdn/shared/auth/AuthContext';
import { uploadAPI } from '../services/api';
import PersonalAccessTokens from '../components/PersonalAccessTokens';

const Profile: React.FC = () => {
  const { profile, loading, error, fetchProfile } = useProfile(true);
  const { logout } = useAuth();
  
  const [editMode, setEditMode] = useState(false);
  const [formData, setFormData] = useState({
    visibleName: '',
    imageLink: ''
  });
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [fileError, setFileError] = useState<string>();
  const [loggingOut, setLoggingOut] = useState(false);
  const [notice, setNotice] = useState<{ message: string; kind: NotificationKind; event: number }>();
  const showNotice = (message: string, kind: NotificationKind = 'error') => setNotice(current => ({ message, kind, event: (current?.event ?? 0) + 1 }));

  useEffect(() => {
    if (profile) {
      setFormData({
        visibleName: profile.visibleName,
        imageLink: profile.imageLink || ''
      });
    }
  }, [profile]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileError(undefined);

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/bmp', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      setFileError('Недопустимый формат файла. Разрешены: JPEG, PNG, GIF, BMP, WebP.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setFileError('Файл слишком большой. Максимальный размер: 5MB.');
      return;
    }

    setUploadingImage(true);
    try {
      const uploadResult = await uploadAPI.uploadImage(file);
      setFormData(prev => ({ ...prev, imageLink: uploadResult.url }));
      setFileError(undefined);
    } catch {
      showNotice('Ошибка загрузки изображения');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async () => {
    if (!profile) return;

    setSaving(true);
    try {
      await userAPI.updateProfile(profile.id, {
        visibleName: formData.visibleName,
        imageLink: formData.imageLink || undefined
      });
      await fetchProfile();
      setFileError(undefined);
      setEditMode(false);
      showNotice('Профиль сохранён.', 'success');
    } catch {
      showNotice('Ошибка сохранения профиля');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (profile) {
      setFormData({
        visibleName: profile.visibleName,
        imageLink: profile.imageLink || ''
      });
    }
    setFileError(undefined);
    setEditMode(false);
  };

  const removeAvatar = () => {
    setFileError(undefined);
    setFormData(prev => ({ ...prev, imageLink: 'none' }));
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      return;
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) return <div className={styles.container}>Загрузка...</div>;
  if (error) return <div className={styles.container}><Notification kind="error" eventKey={error}>Не удалось загрузить профиль. Попробуйте ещё раз.</Notification><Button type="button" onClick={() => void fetchProfile()}>Повторить загрузку</Button></div>;

  return (
    <>
    {notice && <Notification kind={notice.kind} eventKey={notice.event}>{notice.message}</Notification>}
    <div className={styles.container}>
      <h1>Профиль пользователя</h1>
      
      {profile && (
        <div className={styles.profile}>
          <div className={styles.avatarSection}>
            {formData.imageLink ? (
              <img 
                src={formData.imageLink} 
                alt="Аватар" 
                className={styles.avatar}
              />
            ) : (
              <div className={styles.avatarPlaceholder}>
                Нет аватара
              </div>
            )}
            
            {editMode && (
              <div className={styles.uploadSection}>
                <FieldFeedback getError={() => fileError}>{feedback => <input
                  ref={feedback.ref}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={uploadingImage}
                  className={styles.fileInput}
                  aria-describedby={feedback['aria-describedby']}
                  aria-invalid={feedback['aria-invalid']}
                />}</FieldFeedback>
                {formData.imageLink && (
                  <button 
                    type="button" 
                    onClick={removeAvatar}
                    className={buttonStyles.button}
                    style={{backgroundColor: 'var(--danger-color)', fontSize: '0.8rem', padding: '0.5rem 1rem'}}
                  >
                    Удалить аватар
                  </button>
                )}
                {uploadingImage && <div className={styles.uploadStatus}>Загрузка изображения...</div>}
              </div>
            )}
          </div>

          <div className={styles.info}>
            <div className={styles.field}>
              <strong>Никнейм:</strong> {profile.nickname}
            </div>
            
            {editMode ? (
              <div className={styles.formGroup}>
                <label htmlFor="visibleName">Видимое имя:</label>
                <input
                  id="visibleName"
                  type="text"
                  name="visibleName"
                  value={formData.visibleName}
                  onChange={handleInputChange}
                  className={`${inputStyles.input} ${inputStyles['single-line']}`}
                  placeholder="Введите видимое имя"
                />
              </div>
            ) : (
              <div className={styles.field}>
                <strong>Видимое имя:</strong> {profile.visibleName}
              </div>
            )}
          </div>
        </div>
      )}

      <div className={styles.footer}>
        {editMode ? (
          <>
            <button 
              className={buttonStyles.button} 
              onClick={handleSave}
              disabled={saving || uploadingImage}
            >
              {saving ? 'Сохранение...' : 'Сохранить'}
            </button>
            <button 
              className={buttonStyles.button} 
              onClick={handleCancel}
              disabled={saving}
              style={{backgroundColor: 'var(--text-secondary)'}}
            >
              Отмена
            </button>
          </>
        ) : (
          <>
            <button 
              className={buttonStyles.button} 
              onClick={() => setEditMode(true)}
            >
              Редактировать профиль
            </button>
            <button 
              className={buttonStyles.button} 
              onClick={handleLogout}
              disabled={loggingOut}
              style={{backgroundColor: 'var(--danger-color)'}}
            >
              Выйти
            </button>
          </>
        )}
      </div>
      {profile && <PersonalAccessTokens />}
    </div>
    </>
  );
};

export default Profile;
