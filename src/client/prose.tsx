import { memo } from 'react';
import Markdown from 'react-markdown';
import { GlossaryText } from './glossary';

export const safeUrl = (url: string) => /^(https?:\/\/|#)/i.test(url) ? url : '';
export const Prose = memo(function Prose({ children, interactiveGlossary = true }: { children: string; interactiveGlossary?: boolean }) {
  const terms = interactiveGlossary ? {
    p: ({ children }: { children?: React.ReactNode }) => <p><GlossaryText>{children}</GlossaryText></p>,
    li: ({ children }: { children?: React.ReactNode }) => <li><GlossaryText>{children}</GlossaryText></li>,
    h3: ({ children }: { children?: React.ReactNode }) => <h3><GlossaryText>{children}</GlossaryText></h3>,
  } : {};
  return <div className="prose"><Markdown skipHtml urlTransform={safeUrl} components={{
    a: ({ href, children }) => href ? <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
    img: ({ alt }) => <span>{alt}</span>,
    ...terms,
  }}>{children}</Markdown></div>;
});
