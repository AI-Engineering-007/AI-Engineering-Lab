import { memo } from 'react';
import Markdown from 'react-markdown';
import { GlossaryText } from './glossary';

export const safeUrl = (url: string) => /^(https?:\/\/|#)/i.test(url) ? url : '';
export const Prose = memo(function Prose({ children }: { children: string }) {
  return <div className="prose"><Markdown skipHtml urlTransform={safeUrl} components={{
    a: ({ href, children }) => href ? <a href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{children}</a> : <span>{children}</span>,
    img: ({ alt }) => <span>{alt}</span>,
    p: ({ children }) => <p><GlossaryText>{children}</GlossaryText></p>,
    li: ({ children }) => <li><GlossaryText>{children}</GlossaryText></li>,
    h3: ({ children }) => <h3><GlossaryText>{children}</GlossaryText></h3>,
  }}>{children}</Markdown></div>;
});
