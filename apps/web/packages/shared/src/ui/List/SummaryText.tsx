import React from 'react';
import styles from './SummaryText.module.css';

export type SummaryTextProps = {
  text: string;
  mode?: 'compact' | 'full';
  maxLength?: number;
  className?: string;
  id?: string;
};

function compactText(text: string, maxLength: number) {
  const collapsed = text.replace(/\s+/gu, ' ').trim();
  const characters = Array.from(collapsed);
  if (characters.length <= maxLength) return collapsed;
  let prefix = characters.slice(0, Math.max(0, maxLength));
  const lastSpace = prefix.lastIndexOf(' ');
  if (lastSpace > 0 && characters[maxLength] !== undefined && !/\s/u.test(characters[maxLength])) prefix = prefix.slice(0, lastSpace);
  return `${prefix.join('').trimEnd()}…`;
}

export default function SummaryText({ text, mode = 'full', maxLength = 160, className, id }: SummaryTextProps) {
  const content = mode === 'compact' ? compactText(text, maxLength) : text;
  return <div id={id} className={[styles.text, mode === 'compact' && styles.compact, className].filter(Boolean).join(' ')}>
    {content}
  </div>;
}
