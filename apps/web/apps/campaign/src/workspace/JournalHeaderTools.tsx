import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import type { Tool } from '@tdn/shared';
import { ToolBar } from './CampaignSheetUI';
import { MaterialDetailHeading } from './MaterialDetailPage';

export function JournalHeaderTools({ tools, target, title }: { tools: Tool[]; target?: HTMLElement; title?: string }) {
  const content: ReactNode = tools.length ? <ToolBar tools={tools} /> : null;
  if (target) return content ? createPortal(content, target) : null;
  if (title !== undefined) return <MaterialDetailHeading title={title} actions={content} />;
  return content ? <header aria-label="Действия записи">{content}</header> : null;
}
