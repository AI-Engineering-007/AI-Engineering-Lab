import type { GlossaryCatalog } from './model.js';

export type TermFragment = { text: string; termId?: string };
export function termMatcher(catalog: GlossaryCatalog) {
  const names = new Map(Object.values(catalog).flatMap(term => [term.term, ...term.aliases].map(name => [name.toLowerCase(), term.id] as const)));
  const escaped = [...names.keys()].sort((a, b) => b.length - a.length).map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = escaped.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(${escaped.join('|')})(?![\\p{L}\\p{N}_])`, 'giu') : null;
  return (text: string): TermFragment[] => {
    if (!pattern) return [{ text }];
    const fragments: TermFragment[] = [];
    let end = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      if (start > end) fragments.push({ text: text.slice(end, start) });
      fragments.push({ text: match[0], termId: names.get(match[0].toLowerCase()) });
      end = start + match[0].length;
    }
    if (end < text.length) fragments.push({ text: text.slice(end) });
    return fragments;
  };
}
