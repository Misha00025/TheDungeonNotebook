import React, { useState } from 'react';
import { IconButton, Notification } from '@tdn/shared';
import { useHref } from 'react-router-dom';
import type { ResourceLink } from '../ResourceLink';
import { formatResourceLinkPath } from '../ResourceLink';
import { useWorkspace } from './Workspace';

export default function CopyResourceLinkAction({ campaignId, resource }: { campaignId: number; resource: ResourceLink }) {
  const { path } = useWorkspace();
  const href = useHref(path(formatResourceLinkPath(campaignId, resource)));
  const [failure, setFailure] = useState(0);
  const copy = () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error();
      void navigator.clipboard.writeText(new URL(href, window.location.origin).href)
        .catch(() => setFailure(value => value + 1));
    } catch {
      setFailure(value => value + 1);
    }
  };
  return <>
    <IconButton icon="copy" title="Скопировать ссылку" ariaLabel="Скопировать ссылку" size="small" variant="ghost" onClick={copy} />
    {failure > 0 && <Notification kind="error" eventKey={failure}>Не удалось скопировать ссылку.</Notification>}
  </>;
}
