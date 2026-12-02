import { Children, cloneElement, createContext, isValidElement, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import type { GlossaryCatalog, GlossaryEntry } from '../shared/model';
import { termMatcher } from '../shared/terminology';

const GlossaryContext = createContext({ catalog: {} as GlossaryCatalog, match: termMatcher({}) });
type Placement = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };
function definitionPlacement(rect: DOMRect): Placement {
  const width = Math.min(360, window.innerWidth - 24);
  const below = window.innerHeight - rect.bottom - 20;
  const above = rect.top - 20;
  return { left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)), width, ...(below >= Math.min(300, above) ? { top: rect.bottom + 8, maxHeight: Math.max(100, below) } : { bottom: window.innerHeight - rect.top + 8, maxHeight: Math.max(100, above) }) };
}
export function GlossaryProvider({ catalog, children }: { catalog: GlossaryCatalog; children: ReactNode }) {
  const value = useMemo(() => ({ catalog, match: termMatcher(catalog) }), [catalog]);
  return <GlossaryContext.Provider value={value}>{children}</GlossaryContext.Provider>;
}

function GlossaryDefinition({ term }: { term: GlossaryEntry }) {
  return <div className="glossary-definition"><p>{term.explanation}</p><blockquote lang="en">{term.example}</blockquote><p className="muted">{term.caveat}</p></div>;
}

export function GlossaryTerm({ id, children }: { id: string; children?: ReactNode }) {
  const { catalog } = useContext(GlossaryContext);
  const term = catalog[id];
  const instance = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pinned = useRef(false);
  const suppressFocus = useRef(false);
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement>({ left: 12, width: 320, top: 100, maxHeight: 360 });
  const dismiss = (restoreFocus = false) => {
    clearTimeout(timer.current); pinned.current = false; setOpen(false);
    if (restoreFocus) { suppressFocus.current = true; trigger.current?.focus({ preventScroll: true }); suppressFocus.current = false; }
  };
  const show = () => {
    clearTimeout(timer.current);
    const rect = trigger.current?.getBoundingClientRect();
    if (!rect) return;
    window.dispatchEvent(new CustomEvent('glossary-open', { detail: instance }));
    setPlacement(definitionPlacement(rect));
    setOpen(true);
  };
  const leave = () => {
    clearTimeout(timer.current);
    if (!pinned.current && document.activeElement !== trigger.current && !popup.current?.contains(document.activeElement)) timer.current = setTimeout(() => setOpen(false), 180);
  };
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!trigger.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) { clearTimeout(timer.current); pinned.current = false; setOpen(false); } };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { clearTimeout(timer.current); pinned.current = false; setOpen(false); suppressFocus.current = true; trigger.current?.focus({ preventScroll: true }); suppressFocus.current = false; } };
    const scroll = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top >= window.innerHeight) { pinned.current = false; setOpen(false); }
      else setPlacement(definitionPlacement(rect));
    };
    const anotherTerm = (event: Event) => { if ((event as CustomEvent<string>).detail !== instance) { clearTimeout(timer.current); pinned.current = false; setOpen(false); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    window.addEventListener('scroll', scroll, { passive: true }); window.addEventListener('resize', scroll);
    window.addEventListener('glossary-open', anotherTerm);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('scroll', scroll); window.removeEventListener('resize', scroll); window.removeEventListener('glossary-open', anotherTerm); };
  }, [open, instance]);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!term) return <>{children}</>;
  return <><button type="button" className="glossary-trigger" ref={trigger} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? instance : undefined} aria-describedby={open ? `${instance}-meaning` : undefined}
    onPointerEnter={event => { if (event.pointerType === 'mouse') show(); }} onPointerLeave={leave}
    onFocus={() => { if (!suppressFocus.current) show(); }} onBlur={event => { if (!popup.current?.contains(event.relatedTarget)) dismiss(); }}
    onClick={() => { if (pinned.current) dismiss(); else { pinned.current = true; show(); } }}>{children ?? term.term}</button>
    {open && createPortal(<div id={instance} ref={popup} className="glossary-popover" style={placement} role="dialog" aria-modal="false" aria-labelledby={`${instance}-title`} onPointerEnter={() => clearTimeout(timer.current)} onPointerLeave={leave} onBlur={event => { if (!popup.current?.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) dismiss(); }}>
      <div className="glossary-popover-header"><div><strong id={`${instance}-title`}>{term.term}</strong>{term.expansion && <span lang="en">{term.expansion}</span>}</div><button className="icon-button" aria-label="Закрыть определение" onClick={() => dismiss(true)}><X size={18} aria-hidden="true" /></button></div>
      <div id={`${instance}-meaning`}><GlossaryDefinition term={term} /></div>
    </div>, document.body)}
  </>;
}

// Text is split into React nodes. Links, code, form controls and existing terms are untouched.
export function GlossaryText({ children }: { children: ReactNode }) {
  const { match } = useContext(GlossaryContext);
  const seen = new Set<string>();
  function visit(nodes: ReactNode): ReactNode {
    return Children.map(nodes, (child, index) => {
      if (typeof child === 'string') return match(child).map((part, i) => {
        if (!part.termId || seen.has(part.termId)) return part.text;
        seen.add(part.termId);
        return <GlossaryTerm key={`${index}-${i}`} id={part.termId}>{part.text}</GlossaryTerm>;
      });
      if (!isValidElement<{ children?: ReactNode; href?: string }>(child) || !child.props.children) return child;
      if (child.type === GlossaryTerm || ['a', 'button', 'code', 'pre'].includes(String(child.type)) || child.props.href !== undefined) return child;
      return cloneElement(child, undefined, visit(child.props.children));
    });
  }
  return <>{visit(children)}</>;
}

export function GlossaryList({ ids, legacyTerms }: { ids?: string[]; legacyTerms?: Omit<GlossaryEntry, 'id' | 'aliases'>[] }) {
  const { catalog } = useContext(GlossaryContext);
  const terms = ids ? ids.map(id => catalog[id]).filter(Boolean) : (legacyTerms ?? []).map((term, i) => ({ ...term, id: `legacy-${i}`, aliases: [] }));
  return <div className="glossary-list">{terms.map(term => <details key={term.id} className="term"><summary><span>{term.term}{term.expansion && <small lang="en">{term.expansion}</small>}</span><Plus size={18} aria-hidden="true" /></summary><div className="term-body"><GlossaryDefinition term={term} /></div></details>)}</div>;
}
