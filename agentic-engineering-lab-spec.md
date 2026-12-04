# Agentic Software Engineering Lab
## Product & Engineering Specification — v0.1

Status: agreed direction, proposed MVP implementation baseline. Language of this specification: Russian; code and domain identifiers: English.

## 1. Product vision

Персональная учебная лаборатория для опытного software engineer, начинающего в coding agents. Цель — подготовка к работе на уровне Senior AI-Native Software Engineer с дополнительными навыками AI Systems Builder. Основной фокус 70/30 — ориентир при выборе тем, не квота часов и не формула оценки.

Пользователь занимается ориентировочно 1–2 часа в день, хочет понимать концепции, применять их на реальных проектах и формировать профессиональный английский лексикон. Платформа должна уменьшать нагрузку планирования и сохранять контекст между сессиями. Она не является заменой реальной инженерной практики и не гарантирует трудоустройство.

### Provenance and decision status

- Подтверждено пользователем в текущем обсуждении: Competency-driven Adaptive Learning; Hybrid Mentor; профиль 70/30; Evidence-based Hybrid Assessment; Bounded Autonomy; Adaptive Learning Workspace; локальное single-user приложение с возможностью LAN/Tailscale и будущего cloud deployment; объяснение важных концепций, терминов и аббревиатур.
- Из обсуждения требований: русский язык объяснений, английские термины и источники, обучение на полезных проектах, 1–2 часа в день, возможность задавать вопросы и сохранять ответы, цель каждого задания, полноценная теория.
- Предлагаемый baseline реализации: состав экранов, структура данных, границы MVP, правила импорта, конкретный стек и тестовые сценарии ниже. Это проектные решения, а не сведения об уже реализованном приложении.
- Исходный HTML предыдущей программы и репозитории HetmanInvest/DragonTale не исследованы в рамках подготовки этого файла. Не считать их содержимое известным и не выдумывать результаты предыдущих уроков. Если исходный HTML предоставлен агенту, изучить и предложить миграцию; иначе использовать только явно известный seed state из раздела 12.

## 2. Learning principles

1. Progressive Disclosure: показывать ближайшую необходимую информацию, детали доступны по запросу.
2. WIP Limit = 1: один активный урок и один рекомендуемый следующий шаг; предыдущие материалы остаются доступны.
3. Zero Planning Overhead: не требовать ежедневного составления плана.
4. Adaptive Workload: короткая сессия 15–25 минут, обычная 60–90 минут, расширенная около 120 минут. Это ориентиры, не обязательства.
5. Learning by Doing: практика должна требовать самостоятельного инженерного мышления, а не только копирования промптов.
6. Clear Definition of Done: каждое задание имеет образовательную цель и проверяемый результат.
7. No Learning Debt: нет дедлайнов, streaks, просроченных уроков, процентов завершения курса и обязательного наверстывания.
8. Career Alignment: объяснять связь навыка с реальной работой и интервью.
9. Portfolio by Design: по возможности сохранять проверяемые инженерные результаты, без обязательной публикации.
10. Professional Vocabulary Development: объяснять термины, расшифровывать аббревиатуры, давать примеры употребления на английском.

## 3. MVP user journey

Открыть Today → продолжить актуальный урок → изучить концепцию и материалы → выполнить практическое действие → сохранить наблюдения, ответы и evidence → экспортировать релевантный Learning Context во внешний ChatGPT → импортировать структурированный ответ → проверить рекомендации и применить допустимые изменения → получить следующий шаг.

Все элементы этого цикла должны работать end-to-end с реальным хранением данных. Не заменять реализацию статическими mock-экранами, фиктивными кнопками или hardcoded progress.

## 4. Information architecture & UX

### Today
- Один главный CTA продолжения текущего урока; краткие цель, причина выбора сейчас, ближайшее действие, примерное время и проект (если выбран).
- Выбор длительности учебной сессии меняет предложенный объём работы, не создавая обязанностей. При отсутствии подходящей сокращённой задачи показать честное состояние, а не выдумывать урок.
- Краткая последняя точка остановки. Если нет текущего урока, понятный способ восстановить контекст/запросить следующий шаг.

### Learning Workspace
- Рекомендуемый порядок разделов, но свободная навигация, без блокировки чтения будущих частей.
- На desktop — удобная навигация по разделам и основная область чтения; на mobile — сворачиваемая навигация.
- Автосохранение черновиков, статуса заданий, ответов, заметок, текущего раздела. Показывать состояние сохранения и ошибки.
- Контекстный Ask Mentor из урока или конкретного блока: формирует пакет с выбранным фрагментом и вопросом.
- Практические задания содержат цель, действие, ожидаемый артефакт и критерии проверки.
- Интервью-вопросы имеют редактируемое поле собственного ответа и место для обратной связи.

### Competency Map
- Группы компетенций, определения, уровни, основания оценок, связанные уроки и evidence.
- Не показывать глобальный процент освоения. Не назначать оценку без данных. Не требовать формального экзамена после каждого урока.

### Knowledge Base
- Поиск по терминам, концепциям, материалам; связь с уроком-источником.
- Inline glossary: короткое определение по клику/фокусу, раскрытие полной карточки доступно с клавиатуры и touch.
- Термин: оригинал, расшифровка (если аббревиатура), перевод или объяснение, контекст, английский пример, связанные концепции и источник при наличии.

### Projects & Evidence
- Проект: имя, цель, состояние, опциональный путь или ссылка, последняя известная сводка, незавершённые вопросы. Не сканировать проекты без явного запроса.
- Evidence: описание, автор/источник, дата, ссылка или текст, связанные задания и компетенции, статус проверки. Ссылка не доказывает, что артефакт прочитан или проверен.
- Поддержать отсутствие активного проекта и смену проекта с подтверждением. Не переносить старую бизнес-логику.

### Mentor
- Подготовка экспортного пакета, копирование и скачивание; импорт ответа из буфера/файла.
- История запросов, обратной связи и изменений; объяснение причин адаптации.
- Просмотр предлагаемых изменений до импорта, разделение рутинных и существенных изменений, ошибки валидации, повторный импорт безопасен.
- Явно указать, что в MVP внешний наставник не подключён напрямую: пользователь переносит данные между приложением и чатом.

### Visual direction
Calm engineering workbench: спокойная визуальная система, читаемая типографика, умеренная плотность, понятная иерархия, минимум декоративных dashboard-виджетов. Поддержка светлой и тёмной тем, клавиатуры, focus states, достаточного контраста и touch. Не использовать фиктивные данные для заполнения пространства. Приоритет desktop, mobile должен поддерживать весь основной сценарий. UI на русском с английскими профессиональными терминами.

## 5. Lesson content model

Content as Data: новый обычный урок добавляется данными, без изменения React-компонентов. Предпочтительно Markdown внутри типизированных блоков и JSON-метаданные. Стабильные идентификаторы уроков, блоков, заданий и компетенций; явная версия схемы. Избегать исполняемого MDX/HTML от наставника.

Структура полноценного урока: Learning Objective; Mental Model; Core Concepts; Professional Vocabulary; Learning Resources; Practical Application; Knowledge Assessment; Interview Preparation; Reflection & Evidence. Короткий урок может объединять разделы; не заполнять их пустым или декоративным текстом.

MVP block types: explanation/mental-model (Markdown), comparison, diagram (безопасная декларативная схема или локальный статический ресурс), code-example (неисполняемый код), glossary, resource, exercise, open-question, reflection, evidence. Quiz и более сложные interactive-demo — расширение после MVP; не создавать универсальный runtime для произвольного JS. Простой выбор/проверка ответа допустим, если это нужно реальному материалу.

Для ресурсов указывать оригинальный английский заголовок, URL, источник, зачем читать, обязательность и примерную длительность, если она обоснована. Проверять актуальность и доступность источников перед публикацией. Если источник не проверен, помечать это; не придумывать ссылки, цитаты или результаты исследований. Диаграммы и учебные примеры не выдавать за фактическое состояние конкретного проекта.

## 6. Competency Map

### AI-Native Software Engineering (primary)
- Agent Fundamentals: agent loop, autonomy, tools, limitations.
- Problem Framing & Specification: requirements, acceptance criteria, non-goals, Spec-Driven Development.
- Context Engineering: context selection, recovery, documentation, handoffs.
- Harness Engineering: execution environment, feedback loops, guardrails, self-verification.
- Agentic Workflows: instructions, Skills, hooks, reproducible workflows.
- Multi-Agent Orchestration: decomposition, dependencies, parallelism, handoffs.
- Verification & Quality: testing, review, quality gates, independent validation.
- Agentic SDLC: Software Development Life Cycle, delivery, Software Factory.

### AI Systems Engineering (secondary)
- LLM Application Engineering: model integration, structured outputs, model selection.
- Tool Calling & MCP (Model Context Protocol).
- Knowledge & Memory: retrieval, RAG (Retrieval-Augmented Generation), state.
- Agent Architecture: tool use, control flow, state and recovery.
- Evaluations & Observability: evals, traces, quality, latency, cost.

### Cross-cutting
Security (prompt injection, sandboxing, permissions, secrets); Reliability (failure recovery, retries, human-in-the-loop); Economics (cost, ROI); Engineering Leadership (delegation, accountability, adoption).

Эта модель — внутренний учебный ориентир, не отраслевой стандарт. Зависимости между навыками могут добавляться явно и с объяснением; не строить искусственный жёсткий граф всех уроков. Состав карты меняется только с согласия пользователя.

## 7. Evidence-based Hybrid Assessment

Статус на 4 декабря 2026 года, ENGI-6: процесс оценки компетенций отложен до отдельной работы над S06. Этот раздел описывает будущую функцию. Текущие уроки, интерфейс обучения и обычные отчёты сосредоточены на учебной цели, действии и результате; пояснения о присвоении уровня в них исключены из scope. К требованиям ниже возвращаемся при разработке самой оценки.

Levels: `not_assessed` (данных недостаточно), `awareness` (понимает проблему и термин), `understanding` (объясняет принцип, ограничения и пример), `application` (самостоятельно применяет в реальной задаче), `mastery` (проектирует, сравнивает, улучшает, способен объяснить другим).

Хранить self-assessment отдельно от предложения наставника и подтверждённой оценки. Оценка содержит rationale, ссылки на evidence/ответы, ограничения/пробелы, статус (proposed/accepted/rejected) и историю. Отсутствие evidence не трактуется как отсутствие навыка. Не присваивать новый уровень без подтверждения. Не считать результат агента автоматически доказательством самостоятельного понимания пользователя.

Целевой ориентир: application для большинства основных направлений, mastery для ключевых специализаций; без автоматической сертификации Senior.

## 8. Adaptive Learning & Bounded Autonomy

В MVP интеллект выбора траектории обеспечивается внешним наставником. Приложение хранит состояние, строит контекст, валидирует и применяет предложенные изменения; отдельный LLM scheduler или автономный движок не нужен.

Inputs: competency map, assessment, learning feedback, project context, available capacity, prerequisites. Output: один Next Best Learning Action с reason, objective и ожидаемым результатом.

Рутинные изменения: следующий урок, изменение последовательности, дополнение теории, материалов и терминологии, адаптация задания и его сложности, повторение концепции. Могут применяться при осознанном импорте без отдельного подтверждения каждого изменения. Сохранять историю и старые результаты.

Существенные изменения: смена активного проекта, цели, карты компетенций, принципов обучения, подтверждённого уровня оценки, удаление результатов. Требуют явного подтверждения конкретного действия. Не позволять рутинной операции обойти это правило косвенно.

Если задача бесполезна, заменить её, сохраняя образовательную цель; если проект заблокирован, предложить релевантный урок или изолированный эксперимент. При перерыве не создавать learning debt. При недостатке данных отмечать неизвестное, задавать один существенный вопрос либо предлагать небольшой обратимый шаг.

## 9. Hybrid Mentor protocol

### Export
Versioned structured payload (JSON plus readable Markdown/prompt, с одинаковым смыслом). Поля: schemaVersion, requestId, timestamp, baseRevision, learning goal and mentor rules, current lesson/selected block, relevant task states and answers, user question, relevant competency assessments/evidence, project summary and unknowns, recent relevant decisions, capacity, requested response format. Включать только релевантные данные, а не всю историю по умолчанию. Пользователь может просмотреть пакет и исключить приватные сведения до экспорта.

### Import
Versioned JSON payload: schemaVersion, responseId, requestId, baseRevision, reply (Markdown), findings/unknowns, typed proposed changes, rationale, references to evidence, optional next action. Предоставить наставнику точную актуальную JSON Schema вместе с экспортом; документировать пример валидного обмена в репозитории. Не заставлять пользователя вручную редактировать JSON для типового сценария.

Operation types (предлагаемые, имена можно уточнить): add/update lesson content, adjust task, suggest next lesson, add glossary entry, add mentor feedback, propose assessment, propose project change. Явно валидировать разрешённые поля, ссылки и идентификаторы; не принимать произвольные JSON Patch, пути файлов или команды. Не разрешать импортируемым данным выполнять код или запускать инструменты.

Preview → classify by authority → apply allowed operations atomically → record result. Существенные операции остаются pending до отдельного согласия. Повторный responseId не изменяет данные повторно. При stale baseRevision, неизвестной версии схемы, невалидной ссылке или конфликте показать понятную ошибку, сохранить исходные данные, не перезаписывать ответы пользователя. Удаление результатов не реализовывать в MVP через импорт; если понадобится — отдельный подтверждаемый механизм с backup.

Реализация не обязана принимать произвольный неструктурированный текст как изменения программы: Markdown-ответ можно сохранить как feedback, но структурированные изменения применяются только после валидации. Не считать слова наставника проверенными фактами без основания.

## 10. Architecture & deployment

Agreed direction: local-first в смысле локально размещённого single-user full-stack сервера (не распределённая offline-first синхронизация). Один источник данных — экземпляр приложения. Клиентские устройства используют его через сеть; отдельная offline-работа клиентов не входит в MVP.

Proposed stack: React, TypeScript, Vite, Tailwind CSS, shadcn/ui or equivalent accessible components; Node.js backend, SQLite, Zod/shared schemas, Markdown, Vitest, Playwright. Агент выбирает лёгкий backend framework и SQLite driver с учётом текущей совместимости и объясняет решение. Не вводить microservices, message broker, vector DB или agent framework без необходимости.

- Content: версионируемые текстовые материалы на диске (Markdown/JSON), редактируемые Codex. Immutable seed content отделён от изменяемого live content. Прогресс, ответы, оценки, изменения и журнал — SQLite. Указать механизм согласования content revisions и state; не допускать двух независимых авторитетных версий одного урока. Для атомарного mentor import допустимо хранить runtime content revisions в SQLite и экспортировать их в файловые материалы; задокументировать решение, включая безопасный импорт редактируемых агентом файлов. Не затирать runtime данные при обновлении seed.
- Persistent data directory configurable via environment; app code and user data separate; no secrets or personal state in Git by default. Relative API URLs; configurable port and bind address. DB migrations, transaction boundaries and stable IDs.
- Default bind to loopback (127.0.0.1). Explicit opt-in for LAN access, document Windows Firewall and trusted private network. Tailscale Serve can be documented as optional private access; do not require it for local use. Do not expose unauthenticated write endpoints to public Internet. LAN/network access must be explicitly restricted to trusted devices/network or protected by simple single-user authentication/reverse proxy access control; document risks and configuration. No complex account system or multi-tenancy.
- Treat imported content as untrusted. Sanitize Markdown, disable executable HTML/JS, restrict path traversal, validate request size, use appropriate origin/CSRF protections for mutations, parameterized DB queries, do not log secrets or full private context unnecessarily. No automatic external calls in MVP.
- Docker support: production build, persistent mounted data directory, documented start/stop and environment variables. Dev workflow must also work on Windows without requiring Docker. Cloud migration target: single instance on VPS with persistent storage, HTTPS and access controls; SQLite may remain. No actual deployment in MVP.
- Backup/restore: consistent snapshot of state and live content including schema versions; validate before replacing data, make backup of current state and require explicit confirmation. Document restore on a fresh instance. Do not copy a live SQLite database naively if it risks missing WAL changes; use safe backup/export mechanism.
- README includes install, dev, production/Docker, private network, backup/restore, content editing, mentor exchange and verification steps. Use reproducible dependency lockfile and commands.

## 11. Acceptance criteria & verification

MVP is complete when these user-observable scenarios pass, not when screens merely exist:

1. Fresh install launches from documented commands; Today displays the known active recovery lesson or clear empty state, no invented achievements.
2. User opens lesson, reads theory, expands glossary, changes sections freely, writes an interview answer and completes a task. After reload/restart, response, task and position persist.
3. User chooses a short session and receives its defined small step or an honest empty state; no arbitrary fabricated adaptation.
4. User adds a project note and evidence and can trace them to competency/task.
5. User exports context with a block-specific question, sees included data, copies/downloads it, and can omit private fields. Export includes actual schema and instructions for mentor response.
6. Import of valid response adds feedback and permitted content/next-action change; history and rationale visible. Reimport of the same response does not duplicate changes.
7. Assessment proposal and project change are pending until individually confirmed; refusal leaves prior state intact. Routines cannot overwrite learner answers or delete evidence.
8. Invalid, stale or conflicting import is rejected without partial writes; malformed/unsafe text does not execute. Existing answers remain intact on content revision.
9. User can search glossary and access source lesson; source links and uncertainty are visible. Competency map shows not_assessed for skills without evidence.
10. Main journey usable at desktop and mobile widths; no horizontal overflow in ordinary text layout, keyboard focus and actionable controls work, loading/empty/error states meaningful.
11. Backup restores learning state and content on a fresh instance; Docker build/start verified if available; LAN/private access instructions include security restrictions.
12. Typecheck, lint (if configured), unit/integration and relevant Playwright scenarios pass. If environment prevents a check, report exact limitation and do not claim success. Test schema validation, authority rules, idempotency, state persistence, migrations and backup in addition to UI flow.

## 12. Initial learning content and state

Do not generate 20 lessons as a prerequisite to launch. Seed a useful active lesson and map; the rest of the trajectory is adaptive. No claim that all previous progress is known.

Known facts from user: Job Search Workbench prototype was tried on two vacancies and provided no added value; existing Job-search app already works. HetmanInvest has a working investor cabinet, incomplete SDD documentation and approximately 30 unread agent messages at time of discussion; recovering context is the current blocker. User manually prepares broker/tax data in Google Sheets; tax feature scope and existing specification coverage are not established. DragonTale exists but is not selected for current practice. HetmanInvest is the provisional active learning project, not a confirmed long-term commitment. Do not invent report results or verify repositories by assertion.

Initial active lesson: **Brownfield Context Recovery** (Context Engineering). Previous **Problem Framing & Scope Definition** is paused, not passed. Previous lessons/progress not represented unless original HTML or explicit user evidence is provided. If original data later becomes available, import with preview and preservation of IDs/notes; never silently replace progress.

### Seed lesson content brief

Objective: recover a project’s actionable state with agents; distinguish reported work, actual implementation, documented intended behavior, unresolved decisions and missing evidence. Explain why this matters when returning to brownfield projects or supervising long-running agents.

Mental model: agent messages are reports, specifications describe intent, repository/tests provide evidence of implementation. Reconcile sources; a plausible summary is not proof. Track claims with provenance and uncertainty. Use read-only investigation before making changes.

Core concepts: Brownfield vs Greenfield; Context Recovery; State Reconciliation; Agent Handoff; Human Oversight; source-of-truth boundaries; evidence vs inference; staged read-only exploration. Avoid treating any one source as universally authoritative: code shows behavior only to the extent inspected or tested; a specification can be outdated; agent reports can be incomplete.

Glossary: Brownfield Development, Context Recovery, State Reconciliation, Agent Handoff, Human Oversight, SDD (Spec-Driven Development). Give Russian explanations, English examples, applicability and caveats. Clarify that some are descriptive terms rather than formal standardized methodologies.

Practice (first step is already in progress, not complete): obtain a summary of Multica agent messages addressing (1) what was done, (2) what remains unfinished, (3) decisions expected from user, (4) where work stopped. Ask for links/IDs and explicit unknowns. Then compare a small relevant subset of claims against specs and repo evidence; keep an unresolved list. Do not change project code, decide tax feature scope, or read the whole repo before establishing a useful next step. Mentor can adapt these steps after receiving real report. Short session: review summary and identify one decision or unknown; standard: cross-check selected claims and record next action.

Evidence: recovery report, provenance-backed findings, unknowns, next step and optionally reproducible workflow. Do not mark as created until provided. Interview/assessment question: How would you design a workflow so that after an absence you can recover a multi-agent project's state without reading every message? Ask learner to distinguish evidence from claims and explain safeguards. Reflection: what information was missing, what could be automated, what still requires human judgment?

Suggested resource candidates (verify before publishing, do not claim they were checked for this file): Anthropic — Effective context engineering for AI agents (https://www.anthropic.com/research/effective-context-engineering-for-ai-agents); Anthropic — Effective harnesses for long-running agents (https://www.anthropic.com/research/effective-harnesses-for-long-running-agents). Explain why each resource helps; if link verification unavailable, label unverified and provide sufficient self-contained lesson theory.

## 13. Non-goals and delivery sequence

Non-goals: embedded LLM/API integration, automatic internet research, full adaptive inference engine, multi-user authentication/roles, public cloud infrastructure, offline multi-device sync, arbitrary executable lesson code, gamification, LMS administration, full course generation before launch, modifying HetmanInvest/DragonTale repositories. No mandatory external subscription for local app.

Implementation sequence (agent may refine, preserving priorities):
1. Inspect folder, existing files and instructions. Write concise plan, domain/content schema and key architecture decisions. Avoid destructive changes. Establish app skeleton and persistent state.
2. First vertical slice: Today → actual lesson → persisted answer/task → export/import feedback → next action. Add tests. Make this usable before polishing secondary modules.
3. Add competency map, assessment confirmation, glossary, projects/evidence and adaptive navigation; complete MVP acceptance scenarios.
4. Responsive polish, security controls, backup/restore, Docker and documentation; execute verification and record remaining gaps.

Agent should work in small reviewable increments. Keep product requirements separate from implementation details. Create an AGENTS.md with project commands, boundaries, data integrity and verification rules, and a concise decision log. Report decisions made without guidance, blockers, tests actually run and any unimplemented criteria. Do not substitute screenshots or a visual prototype for working behavior.
