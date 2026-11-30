import React, { useState } from 'react';
import { Button, Input } from '@tdn/shared';
import { User } from '../../types/groupUsers';
import styles from '@tdn/shared/styles/common.module.css';
import stylesUi from '@tdn/shared/styles/ui.module.css';
import defaultAvatar from '../../assets/default-avatar.png';

interface UserSearchProps {
  onSearch: (nickname: string) => Promise<User[]>;
  onAddUser: (user: User, permission: any) => Promise<void>;
  permissionOptions: {
    label: string;
    value: any;
  }[];
  title: string;
}

const UserSearch: React.FC<UserSearchProps> = ({
  onSearch,
  onAddUser,
  permissionOptions,
  title
}) => {
  const [searchNickname, setSearchNickname] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [, setLoading] = useState(false);

  const handleSearch = async () => {
    if (!searchNickname.trim()) return;
    
    setLoading(true);
    try {
      const users = await onSearch(searchNickname);
      setSearchResults(users);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.section}>
      <h2>{title}</h2>
      <div className={styles.searchBox}>
        <Input
          type="text"
          placeholder="Введите никнейм пользователя"
          value={searchNickname}
          onChange={(e) => setSearchNickname(e.target.value)}
        />
        <Button onClick={handleSearch} type="button">
          Поиск
        </Button>
      </div>

      {searchResults.length > 0 && (
        <div className={stylesUi.searchResults}>
          <h3>Результаты поиска:</h3>
          {searchResults.map(user => (
            <div key={user.id} className={stylesUi.userCard}>
              <img src={user.imageLink || defaultAvatar} alt={user.nickname} className={stylesUi.avatar} onError={(e) => { e.currentTarget.src = defaultAvatar; }} />
              <div className={stylesUi.userInfo}>
                <h4>{user.visibleName}</h4>
                <p>@{user.nickname}</p>
              </div>
              <div className={stylesUi.actionsTop}>
                {permissionOptions.map(option => (
                  <Button
                    key={option.label}
                    onClick={() => onAddUser(user, option.value)}
                    type="button"
                  >
                    Добавить ({option.label})
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default UserSearch;
