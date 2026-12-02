import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { glossaryCatalogSchema, lessonSchema } from '../src/shared/model';
import { termMatcher } from '../src/shared/terminology';

const catalog = glossaryCatalogSchema.parse(JSON.parse(readFileSync('content/seed/glossary.json', 'utf8')));
const entries = Object.fromEntries(catalog.terms.map(term => [term.id, term]));
describe('shared terminology', () => {
  it('matches full names before aliases and respects Unicode word boundaries', () => {
    const match = termMatcher(entries);
    expect(match('Brownfield Development and CONTEXT ENGINEERING, Claims.').filter(p => p.termId).map(p => p.termId)).toEqual(['brownfield-development', 'context-engineering', 'claims']);
    expect(match('claimant reclaim prefixLLMs suffixAPIзначение').some(p => p.termId)).toBe(false);
    expect(match('A claim; несколько Claims; SDD.').filter(p => p.termId).map(p => p.termId)).toEqual(['claims', 'claims', 'sdd']);
  });
  it('does not invent definitions for ordinary English words', () => {
    expect(termMatcher(entries)('tax scope, investor cabinet, sources, result, unknowns')).toEqual([{ text: 'tax scope, investor cabinet, sources, result, unknowns' }]);
  });
  it('has a single referenced catalog and expansions for all current abbreviations', () => {
    const lesson = lessonSchema.parse(JSON.parse(readFileSync('content/seed/brownfield-context-recovery.json', 'utf8')));
    for (const block of lesson.sections.flatMap(s => s.blocks)) if (block.type === 'glossary') {
      expect(block.terms).toBeUndefined();
      expect(block.termIds?.every(id => Boolean(entries[id]))).toBe(true);
    }
    for (const id of ['sdd', 'llm', 'api', 'csv']) expect(entries[id].expansion).toBeTruthy();
    const duplicate = structuredClone(catalog); duplicate.terms[1].aliases.push('Claims');
    expect(glossaryCatalogSchema.safeParse(duplicate).success).toBe(false);
  });
  it('formats the promised four questions as four ordered items', () => {
    const lesson = lessonSchema.parse(JSON.parse(readFileSync('content/seed/brownfield-context-recovery.json', 'utf8')));
    const introduction = lesson.sections[0].blocks[0];
    expect(introduction.type).toBe('explanation');
    if (introduction.type === 'explanation') expect(introduction.markdown.match(/^\d\. /gm)).toHaveLength(4);
    expect(lesson.sections.flatMap(s => s.blocks).some(b => b.type === 'callout')).toBe(true);
  });
});
