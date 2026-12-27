import React, { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { To } from 'react-router-dom';
import Button from '../Buttons/Button';
import Avatar from '../Avatar/Avatar';
import CardPanel from './CardPanel';
import { Badge } from './Panel';
import styles from './EntityCard.module.css';

type EntityCardBaseProps = {
  title: string;
  imageSrc?: string;
  avatarName?: string;
  category?: ReactNode;
  description?: string;
  details?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

export type EntityCardProps = EntityCardBaseProps & (
  | { to: To; onOpen?: never }
  | { to?: never; onOpen: () => void }
  | { to?: never; onOpen?: never }
);

export function EntityCard({
  title,
  imageSrc,
  avatarName,
  category,
  description,
  details,
  actions,
  className,
  to,
  onOpen,
}: EntityCardProps) {
  const [failedImageSrc, setFailedImageSrc] = useState<string>();

  useEffect(() => {
    setFailedImageSrc(undefined);
  }, [imageSrc]);

  const hasImage = Boolean(imageSrc) && failedImageSrc !== imageSrc;
  const summary = (
    <>
      <span className={styles.heading}>
        <span className={styles.title}>{title}</span>
        {category != null && <Badge className={styles.category}>{category}</Badge>}
      </span>
      {description !== undefined && <span className={styles.description}>{description}</span>}
    </>
  );
  const mainAction = to !== undefined
    ? <Link className={styles.mainAction} to={to}>{summary}</Link>
    : onOpen !== undefined
      ? <Button className={styles.mainAction} variant="ghost" onClick={onOpen}>{summary}</Button>
      : <div className={styles.mainAction}>{summary}</div>;

  return (
    <CardPanel
      className={[styles.entityCard, className].filter(Boolean).join(' ')}
      title={<span className={styles.main}>{!hasImage && <Avatar size={32} name={avatarName ?? title} />}{mainAction}</span>}
      media={hasImage ? (
        <img
          className={styles.mediaImage}
          src={imageSrc}
          alt=""
          aria-hidden="true"
          onError={() => setFailedImageSrc(imageSrc)}
        />
      ) : undefined}
      actions={actions}
    >
      {details}
    </CardPanel>
  );
}
