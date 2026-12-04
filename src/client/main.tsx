import { lazy, StrictMode, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { BookOpen, Check, CheckCheck, CircleHelp, Compass, FileText, House, Layers3, Menu, MessageCircle, Moon, PanelLeftClose, PanelLeftOpen, PencilLine, RefreshCw, Save, ShieldCheck, Sun, X } from 'lucide-react';
import type { Block, Bootstrap, GlossaryCatalog, Lesson, Position } from '../shared/model';
import { blockLabel, valueRef, type MentorRecommendation } from '../shared/mentor';
import { Api, bootstrap, downloadText } from './api';
import { Learner, type Draft } from './learner';
import { GlossaryList, GlossaryProvider, GlossaryTerm, GlossaryText } from './glossary';
import { Prose, safeUrl } from './prose';
import type { MentorMode } from './mentor';
import './styles.css';

const emptyGlossary: GlossaryCatalog = {};
const notesDescription = 'Сохраняй реальные наблюдения; планы и предположения отмечай отдельно.\n\nЗамечания к тексту урока тоже записывай здесь по ходу чтения, каждое с новой строки: раздел → короткая цитата → что непонятно или мешает → идея исправления, если она есть. Чтобы передать все замечания редактору, нажми «Копировать заметки» и вставь текст одним сообщением.';
const notesPlaceholder = 'Раздел → «короткая цитата» → что непонятно или мешает → идея исправления (необязательно)';
// The mentor dialog opens on demand, so its code loads in a separate chunk.
const MentorDialog = lazy(() => import('./mentor').then(module => ({ default: module.MentorDialog })));

function SaveState({ field, fieldKey, learner }: { field: Draft; fieldKey: string; learner: Learner }) {
  const [copied, setCopied] = useState(false);
  const [copyFallback, setCopyFallback] = useState(false);
  const label = { idle: field.saved.updatedAt ? 'Сохранено локально' : 'Пока нет новой записи', dirty: 'Есть изменения', saving: 'Сохраняю…', saved: 'Сохранено локально', error: field.error, conflict: 'Запись изменена в другой сессии' }[field.status];
  return <div className={`save-state ${field.status}`}>
    <span role="status">{field.status === 'saved' || (field.status === 'idle' && field.saved.updatedAt) ? <CheckCheck size={15} aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}{label}</span>
    {field.status === 'error' && <div className="recovery-actions"><button className="text-button" onClick={() => void learner.flush(fieldKey)}>Повторить</button><button className="text-button" onClick={async () => { try { await navigator.clipboard.writeText(field.text); setCopied(true); setCopyFallback(false); } catch { const element = document.getElementById(fieldKey); if (element instanceof HTMLTextAreaElement) { element.focus(); element.select(); setCopyFallback(true); } } }}>{copied ? 'Скопировано' : 'Копировать текст'}</button><button className="text-button" onClick={() => downloadText(`${fieldKey}.txt`, field.text)}>Скачать текст</button>{copyFallback && <span role="status">Текст выделен. Скопируй его вручную.</span>}</div>}
    {field.status === 'conflict' && field.conflict && <div className="conflict-panel" role="alert">
      <p>Твой вариант остаётся в поле. На сервере сейчас сохранено:</p><pre>{field.conflict.value || '(пусто)'}</pre>
      <div className="recovery-actions"><button onClick={() => learner.resolve(fieldKey, true)}>Сохранить мой вариант</button><button onClick={() => learner.resolve(fieldKey, false)}>Использовать серверный</button><button onClick={() => downloadText(`${fieldKey}-draft.txt`, field.text)}>Скачать мой текст</button></div>
    </div>}
  </div>;
}

function CopyField({ fieldKey, text, label }: { fieldKey: string; text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'selected'>('idle');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('copied'); }
    catch { const element = document.getElementById(fieldKey); if (element instanceof HTMLTextAreaElement) { element.focus(); element.select(); } setState('selected'); }
  };
  return <div className="recovery-actions field-copy"><button className="text-button" disabled={!text.trim()} onClick={() => void copy()}>{label}</button>{state !== 'idle' && <span role="status">{state === 'copied' ? 'Скопировано' : 'Текст выделен. Скопируй его вручную.'}</span>}</div>;
}

type FieldProps = { fieldKey: string; label: string; description?: string; placeholder?: string; compact?: boolean; copyLabel?: string; learner: Learner; drafts: Record<string, Draft> };
function TextField({ fieldKey, label, description, placeholder, compact, copyLabel, learner, drafts }: FieldProps) {
  return <div className={`text-field ${compact ? 'compact' : ''}`}>
    <label htmlFor={fieldKey}>{label}</label>{description && <div className="field-description" id={`${fieldKey}-description`}><Prose>{description}</Prose></div>}
    <textarea id={fieldKey} value={drafts[fieldKey].text} maxLength={50_000} rows={compact ? 3 : 6} placeholder={placeholder ?? 'Запиши своими словами…'} aria-describedby={description ? `${fieldKey}-description` : undefined} onChange={event => learner.edit(fieldKey, event.target.value)} onBlur={() => { if (drafts[fieldKey].status === 'dirty') void learner.flush(fieldKey); }} />
    <SaveState field={drafts[fieldKey]} fieldKey={fieldKey} learner={learner} />
    {copyLabel && <CopyField fieldKey={fieldKey} text={drafts[fieldKey].text} label={copyLabel} />}
  </div>;
}

function ContentBlock({ block, learner, drafts }: { block: Block; learner: Learner; drafts: Record<string, Draft> }) {
  switch (block.type) {
    case 'explanation': return <Prose>{block.markdown}</Prose>;
    case 'callout': return <div className={`learning-callout ${block.kind}`} role="note" aria-label={block.title}><strong><GlossaryText>{block.title}</GlossaryText></strong><Prose>{block.markdown}</Prose></div>;
    case 'comparison': return <div className="table-scroll" role="region" aria-label={block.caption} tabIndex={0}><table><caption>{block.caption}</caption><thead><tr>{block.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}><GlossaryText>{cell}</GlossaryText></td>)}</tr>)}</tbody></table></div>;
    case 'glossary': return <GlossaryList ids={block.termIds} legacyTerms={block.terms} />;
    case 'resource': return <div className="resources">{block.resources.map(resource => <article className="resource-card" key={resource.url}><div className="resource-meta"><BookOpen size={16} aria-hidden="true" />{resource.publisher}<span>Необязательно</span></div><h3><a href={safeUrl(resource.url)} target="_blank" rel="noopener noreferrer" lang="en">{resource.title}</a></h3><p>{resource.why}</p><details className="source-check"><summary><ShieldCheck size={14} aria-hidden="true" />Доступность проверена {new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(resource.checkedOn))}</summary><p>{resource.verification}</p></details></article>)}</div>;
    case 'exercise': return <article className={`exercise ${drafts[block.id].text === 'completed' ? 'complete' : ''}`}>
      <div className="exercise-top"><span className="kicker">Практическое задание</span><label className="task-control"><span className="sr-only">Статус: {block.title}</span><select id={block.id} value={drafts[block.id].text} onChange={event => learner.edit(block.id, event.target.value)}><option value="not_started">Не начато</option><option value="in_progress">В работе</option><option value="completed">Выполнено</option></select></label></div>
      <h3><GlossaryText>{block.title}</GlossaryText></h3><p className="exercise-objective"><strong>Учебная цель</strong><GlossaryText>{block.objective}</GlossaryText></p><Prose>{block.instructions}</Prose><div className="artifact"><FileText size={18} aria-hidden="true" /><div><strong>Ожидаемый результат</strong><p><GlossaryText>{block.artifact}</GlossaryText></p></div></div><details className="criteria"><summary>Критерии выполнения</summary><ul>{block.criteria.map(item => <li key={item}><GlossaryText>{item}</GlossaryText></li>)}</ul></details>{block.provenance && <p className="provenance">{block.provenance}</p>}<SaveState field={drafts[block.id]} fieldKey={block.id} learner={learner} />
    </article>;
    case 'open-question': return <div className="question-block"><div className="question-heading"><CircleHelp size={20} aria-hidden="true" /><h3><GlossaryText>{block.title}</GlossaryText></h3></div><Prose>{block.prompt}</Prose><TextField fieldKey={block.id} label={block.id === 'interview-answer' ? 'Мой ответ для интервью' : 'Мой ответ'} learner={learner} drafts={drafts} /><details className="answer-hint"><summary>На что обратить внимание</summary><Prose>{block.hint}</Prose></details></div>;
    case 'reflection': return <div><h3>{block.title}</h3><ul className="reflection-prompts">{block.prompts.map(prompt => <li key={prompt}>{prompt}</li>)}</ul><TextField fieldKey={block.id} label="Моя рефлексия" learner={learner} drafts={drafts} /></div>;
    case 'evidence': return <div className="evidence-block"><h3>{block.title}</h3><TextField fieldKey={block.id} label="Мои материалы проверки" description={block.prompt} placeholder="Утверждение · источник · проверка · наблюдение · ограничения" learner={learner} drafts={drafts} /></div>;
  }
}

function Today({ lesson, position, drafts, learner, openLesson, recommendation, followRecommendation }: {
  lesson: Lesson; position: Position | null; drafts: Record<string, Draft>; learner: Learner; openLesson: () => void;
  recommendation: MentorRecommendation | null; followRecommendation: (recommendation: MentorRecommendation) => void;
}) {
  const section = lesson.sections.find(item => item.id === position?.sectionId);
  const nextTask = lesson.sections.flatMap(s => s.blocks).find(b => b.type === 'exercise' && drafts[b.id].text !== 'completed');
  return <main className="today-page" id="main-content" tabIndex={-1}>
    <div className="page-heading"><div><span className="kicker">Твоя учебная лаборатория</span><h1>Сегодня</h1></div><span className="quiet-label"><span className="status-dot" />Один активный урок</span></div>
    <section className="current-lesson" aria-labelledby="current-lesson-title">
      <div className="competency-line"><span className="kicker">Компетенция</span><span className="track-label"><Layers3 size={15} aria-hidden="true" /><GlossaryTerm id="context-engineering">Context Engineering</GlossaryTerm></span></div>
      <span className="kicker lesson-topic-label">Тема текущего урока</span>
      <h2 id="current-lesson-title">{lesson.title}</h2>
      <div className="learning-objective today-objective"><span className="kicker">Учебная цель</span><p>{lesson.objective}</p></div>
      <section className="next-step" aria-labelledby="next-step-title">
        <div className="step-icon"><FileText size={22} aria-hidden="true" /></div>
        <div><span className="kicker">Ближайшее действие</span><h3 id="next-step-title"><GlossaryText>{recommendation?.label ?? (nextTask?.type === 'exercise' ? nextTask.title : 'Проверить свои выводы')}</GlossaryText></h3>{recommendation ? <>
          <p className="step-outcome"><strong>Цель.</strong> <GlossaryText>{recommendation.action.objective}</GlossaryText></p>
          <p><strong>Почему сейчас.</strong> <GlossaryText>{recommendation.action.reason}</GlossaryText></p>
          <p className="step-outcome"><strong>Ожидаемый результат.</strong> <GlossaryText>{recommendation.action.expectedResult}</GlossaryText></p>
        </> : <p className="step-outcome"><GlossaryText>{nextTask?.type === 'exercise' ? `Ожидаемый результат: ${nextTask.artifact}` : 'Вернись к ответам, рефлексии и материалам проверки. Отметки заданий не присваивают оценку компетенции.'}</GlossaryText></p>}</div>
        <span className="state-badge">{recommendation ? 'Совет наставника' : nextTask ? drafts[nextTask.id].text === 'in_progress' ? 'В работе' : 'Не начато' : 'Задания отмечены'}</span>
      </section>
      <div className="today-continue">
        {recommendation && <button className="primary-button" onClick={() => followRecommendation(recommendation)}>{recommendation.action.kind === 'ask_mentor' ? 'Спросить наставника' : 'Перейти к действию'}</button>}
        <button className={recommendation ? '' : 'primary-button'} onClick={openLesson}>{!recommendation && <BookOpen size={18} aria-hidden="true" />}{section ? 'Продолжить с места остановки' : 'Открыть урок'}</button>
        <p className="resume-label">{section ? `Последний раздел: ${section.title}` : 'Ментальная модель и объяснения доступны в самом уроке.'}</p>
      </div>
    </section>
    <details className="project-context"><summary><Compass size={17} aria-hidden="true" /><span>Проект практики: <strong>HetmanInvest</strong></span><span className="project-selection">Выбран предварительно</span></summary><div className="project-context-details"><Prose>{lesson.projectContext}</Prose></div></details>
    <section className="today-resume"><div><span className="kicker">Точка остановки</span><h2>Оставь себе контекст</h2><p>Короткая запись поможет вернуться после перерыва. Здесь нет дедлайнов и обязательного наверстывания.</p></div><TextField fieldKey="stop-note" label="Где продолжить" placeholder="Что осталось проверить? Какой следующий небольшой шаг?" compact learner={learner} drafts={drafts} /></section>
    <div className="previous-note"><BookOpen size={16} aria-hidden="true" /><p><strong>Problem Framing & Scope Definition</strong> приостановлен. Старое содержание и ответы не предоставлены; урок не считается пройденным.</p></div>
  </main>;
}

function Workspace({ lesson, learner, drafts, initialPosition, onPosition, api, openMentor, targetBlock }: {
  lesson: Lesson; learner: Learner; drafts: Record<string, Draft>; initialPosition: Position; onPosition: (p: Position) => void; api: Api;
  openMentor: (mode: MentorMode) => void; targetBlock?: string;
}) {
  const [current, setCurrent] = useState(initialPosition.sectionId);
  const [positionError, setPositionError] = useState(false);
  const latestPosition = useRef(initialPosition);
  const scrollReady = useRef(false);
  const positionCallback = useRef(onPosition);
  useEffect(() => { positionCallback.current = onPosition; }, [onPosition]);
  useEffect(() => {
    const initial = initialPosition;
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(initial.sectionId);
      const target = targetBlock ? document.getElementById(`block-${targetBlock}`) : null;
      if (target) { target.scrollIntoView({ block: 'start', behavior: 'instant' }); target.focus({ preventScroll: true }); }
      else if (element) window.scrollTo({ top: initial.sectionId === lesson.sections[0].id && initial.ratio === 0 ? 0 : element.offsetTop - 96 + initial.ratio * Math.max(1, element.offsetHeight - 80) });
      scrollReady.current = true;
    });
    let timer: ReturnType<typeof setTimeout>;
    const savePosition = async (position: Position) => {
      positionCallback.current(position);
      try { await api.position(position); setPositionError(false); } catch { setPositionError(true); }
    };
    const onScroll = () => {
      if (!scrollReady.current) return;
      const section = [...lesson.sections].reverse().find(s => (document.getElementById(s.id)?.getBoundingClientRect().top ?? Infinity) < 160) ?? lesson.sections[0];
      const element = document.getElementById(section.id);
      const ratio = element ? Math.min(1, Math.max(0, (window.scrollY - element.offsetTop + 96) / Math.max(1, element.offsetHeight - 80))) : 0;
      const position = { sectionId: section.id, ratio };
      latestPosition.current = position; setCurrent(section.id);
      clearTimeout(timer); timer = setTimeout(() => { void savePosition(position); }, 400);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); window.removeEventListener('scroll', onScroll); positionCallback.current(latestPosition.current); void api.position(latestPosition.current).catch(() => undefined); };
    // initialPosition is a mount-time destination, not a subscription to scrolling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson, api]);

  const jump = (id: string) => { document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' }); setCurrent(id); };
  return <div className="workspace-layout">
    <aside className="lesson-outline" aria-label="Оглавление урока"><span className="kicker">В этом уроке</span><nav>{lesson.sections.map(section => <a key={section.id} href={`#/lesson/${section.id}`} aria-current={current === section.id ? 'location' : undefined} onClick={event => { event.preventDefault(); jump(section.id); }}>{section.title}</a>)}</nav><div className="outline-note"><ShieldCheck size={17} aria-hidden="true" /><p>Отметка задания сохраняет выполнение. Оценка компетенции остаётся отдельным решением.</p></div></aside>
    <main className="lesson-reader" id="main-content" tabIndex={-1}>
      <div className="mobile-outline"><label htmlFor="section-select">Раздел урока</label><select id="section-select" value={current} onChange={event => jump(event.target.value)}>{lesson.sections.map(s => <option value={s.id} key={s.id}>{s.title}</option>)}</select></div>
      <header className="lesson-header"><span className="track-label">Компетенция: <GlossaryTerm id="context-engineering">Context Engineering</GlossaryTerm></span><h1>{lesson.title}</h1><p className="lesson-lead">{lesson.subtitle}</p><p className="lesson-revision">Версия контента: <code>{lesson.revision}</code></p><div className="learning-objective"><span className="kicker">Учебная цель</span><p>{lesson.objective}</p></div><details className="career"><summary>Как это связано с работой и интервью</summary><Prose>{lesson.careerRelevance}</Prose><ul>{lesson.outcomes.map(outcome => <li key={outcome}><GlossaryText>{outcome}</GlossaryText></li>)}</ul></details></header>
      <div className="lesson-mentor-actions">
        <button onClick={() => openMentor({ kind: 'ask' })}><MessageCircle size={16} aria-hidden="true" />Спросить наставника</button>
        <button onClick={() => openMentor({ kind: 'sync' })}><RefreshCw size={16} aria-hidden="true" />Синхронизация обучения</button>
        <button onClick={() => openMentor({ kind: 'editor' })}><PencilLine size={16} aria-hidden="true" />Отзыв о уроке для редактора</button>
      </div>
      {positionError && <p role="alert" className="position-error">Не удалось сохранить позицию чтения. <button className="text-button" onClick={() => { void api.position(latestPosition.current).then(() => setPositionError(false)).catch(() => setPositionError(true)); }}>Повторить</button></p>}
      {lesson.sections.map(section => <section key={section.id} id={section.id} className="lesson-section" aria-labelledby={`${section.id}-title`}><div className="section-heading"><h2 id={`${section.id}-title`}>{section.title}</h2><p>{section.summary}</p></div>{section.blocks.map((block, index) => <div id={`block-${block.id}`} tabIndex={-1} key={block.id} className={`content-block block-${block.type}`}>
        <ContentBlock block={block} learner={learner} drafts={drafts} />
        <button className="icon-button block-mentor" aria-label={`Спросить об этом блоке: «${blockLabel(block, section.title, index)}»`} data-tooltip="Спросить об этом блоке" onClick={() => openMentor({ kind: 'ask', blockId: block.id })}><MessageCircle size={18} aria-hidden="true" /></button>
      </div>)}</section>)}
      <section id="personal-notes" className="lesson-section"><h2>Личные заметки</h2><TextField fieldKey="lesson-notes" label="Наблюдения, вопросы и ссылки" description={notesDescription} placeholder={notesPlaceholder} copyLabel="Копировать заметки" learner={learner} drafts={drafts} /><TextField fieldKey="stop-note" label="Где продолжить" compact learner={learner} drafts={drafts} /><div className="session-end"><Check size={18} aria-hidden="true" /><p>Можно остановиться здесь. Сохранённые ответы и точка чтения останутся до следующей сессии.</p></div></section>
    </main>
  </div>;
}

function ReadyApp({ data }: { data: Bootstrap }) {
  const [api] = useState(() => new Api(data.csrfToken));
  const [learner] = useState(() => new Learner(data.values, api));
  const drafts = useSyncExternalStore(learner.subscribe, learner.getSnapshot);
  const [page, setPage] = useState(location.hash.startsWith('#/lesson') ? 'lesson' : 'today');
  const [position, setPosition] = useState<Position | null>(data.position);
  const [mentor, setMentor] = useState<MentorMode | null>(null);
  const [recommendation, setRecommendation] = useState(data.recommendation);
  const [targetBlock, setTargetBlock] = useState<string | undefined>(() => location.hash.split('/')[3]);
  const [destination, setDestination] = useState<Position>(() => {
    const section = location.hash.split('/')[2];
    return data.lesson.sections.some(s => s.id === section) ? { sectionId: section, ratio: 0 } : data.position ?? { sectionId: data.lesson.sections[0].id, ratio: 0 };
  });
  const [menu, setMenu] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('lab-sidebar-collapsed') === 'true'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem('lab-sidebar-collapsed', String(sidebarCollapsed)); } catch { /* Optional browser layout preference. */ }
  }, [sidebarCollapsed]);
  const previousPage = useRef(page);
  useEffect(() => { if (previousPage.current !== page) document.getElementById('main-content')?.focus({ preventScroll: true }); previousPage.current = page; }, [page]);
  useEffect(() => {
    if (!menu) return;
    document.querySelector<HTMLElement>('.global-nav a')?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenu(false); document.getElementById('mobile-nav-toggle')?.focus(); } };
    // A press outside the open mobile menu closes it; the toggle button handles its own click.
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!document.getElementById('global-sidebar')?.contains(target) && !document.getElementById('mobile-nav-toggle')?.contains(target)) setMenu(false);
    };
    window.addEventListener('keydown', escape);
    document.addEventListener('pointerdown', outside);
    return () => { window.removeEventListener('keydown', escape); document.removeEventListener('pointerdown', outside); };
  }, [menu]);
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem('lab-theme') ?? 'system'; } catch { return 'system'; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem('lab-theme', theme); } catch { /* Theme is an optional browser preference. */ } }, [theme]);
  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { if (learner.hasUnsaved()) { event.preventDefault(); event.returnValue = ''; } };
    const save = (event: KeyboardEvent) => { if ((event.ctrlKey || event.metaKey) && event.key === 's') { event.preventDefault(); void learner.flushAll(); } };
    const hash = () => {
      const lessonRoute = location.hash.startsWith('#/lesson');
      if (lessonRoute) {
        const section = location.hash.split('/')[2];
        setDestination(data.lesson.sections.some(s => s.id === section) ? { sectionId: section, ratio: 0 } : position ?? { sectionId: data.lesson.sections[0].id, ratio: 0 });
        setTargetBlock(location.hash.split('/')[3]);
      }
      setPage(lessonRoute ? 'lesson' : 'today');
    };
    window.addEventListener('beforeunload', unload); window.addEventListener('keydown', save); window.addEventListener('hashchange', hash);
    return () => { window.removeEventListener('beforeunload', unload); window.removeEventListener('keydown', save); window.removeEventListener('hashchange', hash); };
  }, [learner, position, data.lesson]);
  const navigate = (next: string) => {
    void learner.flushAll();
    setMenu(false);
    if (next === 'lesson') setDestination(position ?? { sectionId: data.lesson.sections[0].id, ratio: 0 });
    setPage(next); history.pushState(null, '', next === 'lesson' ? '#/lesson' : '#/today');
    if (next === 'today') window.scrollTo(0, 0);
    setTargetBlock(undefined);
  };
  const followRecommendation = (next: MentorRecommendation) => {
    if (next.action.kind === 'ask_mentor') { setMentor({ kind: 'ask', blockId: next.blockId }); return; }
    const section = data.lesson.sections.find(section => section.blocks.some(block => block.id === next.blockId));
    if (!section) return;
    void learner.flushAll();
    setDestination({ sectionId: section.id, ratio: 0 });
    setTargetBlock(next.blockId);
    setPage('lesson');
    history.pushState(null, '', `#/lesson/${section.id}/${next.blockId}`);
  };
  const recommendedValue = recommendation?.blockId ? drafts[recommendation.blockId]?.saved : undefined;
  const currentRecommendation = recommendation?.blockId && (
    !data.lesson.sections.some(section => section.blocks.some(block => block.id === recommendation.blockId)) ||
    (recommendation.action.kind === 'continue_task' && recommendedValue?.value === 'completed') ||
    (recommendation.action.kind === 'review_evidence' && (!recommendedValue || recommendation.action.targetRef !== valueRef(recommendedValue)))
  ) ? null : recommendation;
  const unsavedCount = Object.values(drafts).filter(d => !['idle', 'saved'].includes(d.status)).length;
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  return <GlossaryProvider catalog={data.glossary ?? emptyGlossary}><a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); const main = document.getElementById('main-content'); main?.focus({ preventScroll: true }); }}>К содержимому</a><div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside id="global-sidebar" className={`global-sidebar ${menu ? 'menu-open' : ''}`}>
        <a className="brand" href="#/today" aria-label="Agentic Engineering Lab" title={sidebarCollapsed ? 'Agentic Engineering Lab' : undefined} onClick={event => { event.preventDefault(); navigate('today'); }}><span className="brand-mark"><Layers3 size={22} aria-hidden="true" /></span><span className="brand-name">Agentic<span>Engineering Lab</span></span></a>
        <button className="mobile-close icon-button" aria-label="Закрыть меню" onClick={() => { setMenu(false); document.getElementById('mobile-nav-toggle')?.focus(); }}><X size={20} aria-hidden="true" /></button>
        <div className="nav-group-label">Учебное пространство</div>
        <nav className="global-nav" aria-label="Основные разделы">
          <a href="#/today" aria-label="Сегодня" title={sidebarCollapsed ? 'Сегодня' : undefined} aria-current={page === 'today' ? 'page' : undefined} onClick={event => { event.preventDefault(); navigate('today'); }}><House size={18} aria-hidden="true" /><span className="nav-label">Сегодня</span></a>
          <a href="#/lesson" aria-label="Текущий урок" title={sidebarCollapsed ? 'Текущий урок' : undefined} aria-current={page === 'lesson' ? 'page' : undefined} onClick={event => { event.preventDefault(); navigate('lesson'); }}><BookOpen size={18} aria-hidden="true" /><span className="nav-label">Текущий урок</span></a>
        </nav>
        <div className="sidebar-bottom"><span className="local-indicator"><span className="status-dot" />Личная лаборатория</span><p>Практика в своём темпе.</p></div>
      </aside>
      <div className="app-main"><header className="topbar"><div className="topbar-left">
        <button className="sidebar-toggle icon-button" aria-label={sidebarCollapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню'} title={sidebarCollapsed ? 'Развернуть боковое меню' : 'Свернуть боковое меню'} aria-expanded={!sidebarCollapsed} aria-controls="global-sidebar" onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed ? <PanelLeftOpen size={20} aria-hidden="true" /> : <PanelLeftClose size={20} aria-hidden="true" />}</button>
        <button id="mobile-nav-toggle" className="mobile-menu icon-button" aria-label="Открыть меню" aria-expanded={menu} aria-controls="global-sidebar" onClick={() => setMenu(!menu)}><Menu size={20} aria-hidden="true" /></button><span className="breadcrumb">Лаборатория <span>/</span> <strong>{page === 'today' ? 'Сегодня' : 'Текущий урок'}</strong></span></div><div className="topbar-actions"><span className={`global-save ${unsavedCount ? 'pending' : ''}`} role="status">{unsavedCount ? `${unsavedCount} ${unsavedCount === 1 ? 'запись ожидает' : 'записей ожидают'} сохранения` : 'Данные на этом устройстве'}</span><button className="icon-button theme-toggle" aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'} title={dark ? 'Светлая тема' : 'Тёмная тема'} onClick={() => setTheme(dark ? 'light' : 'dark')}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button></div></header>
      {data.contentWarning && <p className="content-warning" role="status">{data.contentWarning}</p>}{page === 'today'
        ? <Today lesson={data.lesson} position={position} drafts={drafts} learner={learner} openLesson={() => navigate('lesson')} recommendation={currentRecommendation} followRecommendation={followRecommendation} />
        : <Workspace key={targetBlock ?? 'workspace'} lesson={data.lesson} learner={learner} drafts={drafts} initialPosition={destination} onPosition={setPosition} api={api} openMentor={setMentor} targetBlock={targetBlock} />}
      {mentor && <Suspense fallback={null}><MentorDialog mode={mentor} onClose={() => setMentor(null)} onRecommendation={setRecommendation} api={api} lesson={data.lesson} glossary={data.glossary ?? emptyGlossary} learner={learner} drafts={drafts} /></Suspense>}
      </div></div></GlossaryProvider>;
}

function App() {
  const [data, setData] = useState<Bootstrap | null>(null);
  const [error, setError] = useState('');
  const load = () => { setError(''); void bootstrap().then(setData).catch(error => setError(error instanceof Error ? error.message : 'Ошибка загрузки.')); };
  useEffect(() => { let alive = true; void bootstrap().then(result => { if (alive) setData(result); }).catch(error => { if (alive) setError(error.message as string); }); return () => { alive = false; }; }, []);
  if (!data) return <main className="loading-screen"><span className="brand-mark"><Layers3 size={28} /></span><h1>Agentic Engineering Lab</h1>{error ? <><p role="alert">{error}</p><button className="primary-button" onClick={load}>Повторить загрузку</button></> : <p role="status">Открываю учебное пространство…</p>}</main>;
  return <ReadyApp data={data} />;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
