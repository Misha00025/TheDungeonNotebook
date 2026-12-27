import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import useMarkdownColorMode from './useMarkdownColorMode';
import styles from './Markdown.module.css';

export interface MarkdownViewerProps {
  value: string;
  className?: string;
  id?: string;
  inline?: boolean;
}

const MarkdownViewer: React.FC<MarkdownViewerProps> = ({ value, className, id, inline = false }) => {
  const colorMode = useMarkdownColorMode();
  const Element = inline ? 'span' : 'div';
  const unwrap = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const components = inline ? {
    p: unwrap, h1: unwrap, h2: unwrap, h3: unwrap, h4: unwrap, h5: unwrap, h6: unwrap,
    blockquote: unwrap, ul: unwrap, ol: unwrap, li: unwrap, pre: unwrap, table: unwrap,
    thead: unwrap, tbody: unwrap, tr: unwrap, th: unwrap, td: unwrap, hr: unwrap,
    a: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
  } : undefined;
  return <Element id={id} className={[styles.viewer, className].filter(Boolean).join(' ')} data-color-mode={colorMode}>
    <ReactMarkdown skipHtml remarkPlugins={[remarkGfm]} components={components}>{value}</ReactMarkdown>
  </Element>;
};

export default MarkdownViewer;
