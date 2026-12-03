import React, { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import NavigationIcon from '../NavigationIcon/NavigationIcon';
import styles from './Avatar.module.css';

export type AvatarProps = {
  size?: 24 | 32 | 40 | 48 | 64;
  src?: string;
  name?: string;
  icon?: ReactNode;
  className?: string;
};

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  return words.slice(0, 2).map((word) => Array.from(word)[0]).join('').toLocaleUpperCase();
}

export default function Avatar({ size = 32, src, name, icon, className }: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  const hasName = Boolean(name?.trim());
  const showImage = Boolean(src) && !imageFailed;
  const initials = hasName ? getInitials(name!) : '';
  const accessibleName = hasName ? name : undefined;

  return (
    <span
      className={[styles.avatar, className].filter(Boolean).join(' ')}
      style={{ width: size, height: size }}
      role={accessibleName ? 'img' : undefined}
      aria-label={accessibleName}
      aria-hidden={accessibleName ? undefined : true}
    >
      {showImage ? (
        <img
          className={styles.image}
          src={src}
          alt=""
          aria-hidden="true"
          onError={() => setImageFailed(true)}
        />
      ) : icon != null ? (
        <span className={styles.fallback} aria-hidden="true">{icon}</span>
      ) : initials ? (
        <span className={styles.fallback} aria-hidden="true">{initials}</span>
      ) : (
        <span className={styles.fallback} aria-hidden="true"><NavigationIcon name="people" /></span>
      )}
    </span>
  );
}
