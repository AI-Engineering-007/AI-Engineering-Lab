# План реализации

Архитектура и продуктовые решения одобрены пользователем 2 декабря 2026 года. S01 и UX & Content Refinement технически завершены. Пользователь разрешил S02. Контрольная точка после S02 включает отчёт и сценарий ручной проверки M1. Полная образовательная приёмка S01 остаётся открытой. [Проверка S01](../history/s01/s01-verification.md), [S01 refinement](../history/s01/s01-refinement.md).

## Ограничение текущего implementation scope

Extensibility задаёт границы, но не требует заранее создавать весь domain model. В S01 нужны installed lesson, learner values с versioned saves, reading position и только обслуживающий их API. Tables, endpoints и инфраструктура S02–S10 добавляются, когда их потребует соответствующий пользовательский сценарий.

S01 даёт самодостаточный урок и сохраняет ответы, заметки, статусы задач и позицию чтения. S02 добавляет Ask Mentor и Sync Learning State с обратной связью и рекомендацией. Legacy HTML используется как источник материалов для чтения.

Источники: [спецификация](../../agentic-engineering-lab-spec.md), [product review](../history/discovery/product-review.md), [architecture](../architecture/architecture.md), [domain model](../architecture/domain-model.md), [UX](../product/ux-design.md), [decisions](../architecture/decisions.md).

## 1. Порядок и правила работы

Каждый slice заканчивается наблюдаемым пользовательским результатом, сохраняемыми данными и проверкой. Backend, UI и content меняются вместе, если нужны для этого результата. Не делать отдельную многонедельную фазу инфраструктуры или коллекцию mock screens.

Порядок: S01 → S02 → S03 → S04 → S05 → S06 → S07 → S08 → S09 → S10. Первые два slice дают рабочий путь от урока до внешней обратной связи и следующего действия. После него стоит провести реальную короткую сессию пользователя до расширения secondary modules. Это проверка продукта, а не повод объявить весь MVP завершённым.

Необходимые security и data integrity правила появляются вместе с первой затрагиваемой функцией. Они не откладываются до S09. LAN доступ не включается до готовности соответствующего access control.

Команды запуска и проверок заданы в [README](../../README.md). Рабочие правила описаны в [AGENTS.md](../../AGENTS.md).

## 2. S01: вернуться к уроку и сохранить собственную работу

**Пользовательский результат:** fresh install открывает настоящий recovery lesson, пользователь пишет ответ, отмечает задание и возвращается к ним после перезапуска.

Scope: минимальный React/Fastify skeleton, SQLite migrations, single-user loopback режим, seed, Today, reading workspace, answer/task/position persistence. Seed содержит самодостаточную теорию, vocabulary, практику, interview question и reflection из brief. Текущий refinement использует общий inline glossary с hover/click/tap/keyboard; полноценный поиск появляется в S04. Внешние resource candidates остаются явно unverified до проверки.

Acceptance criteria:

- Документированные Windows команды устанавливают и запускают приложение без обязательного Docker; production build запускается отдельно от Vite.
- Active Brownfield Context Recovery и `in_progress` первого задания соответствуют разделу 12. Нет report, invented answers или assessed levels. Paused прежний урок не имеет выдуманного контента.
- Today объясняет цель и ближайший шаг. Будущие секции читаются свободно.
- Собственный answer, reflection, task status и reading position сохраняются после reload и server restart.
- Autosave различает pending, saved и failed. Конкурирующая запись получает конфликт и не перетирает текст.
- Default bind loopback; Host/Origin checks, JSON mutations, CSRF, safe Markdown и body limits работают с первой версии. Non-loopback mode пока закрыт.

Verification: smoke и clean npm ci на целевой Windows; migration/seed integration на временном data directory; два клиента с конфликтующими row versions; E2E Today → lesson → answer/task → reload → server restart. Повторный запуск seed не меняет сохранённый ответ. Запустить typecheck, lint и production build. По результату native-install failure S01 использует встроенный node:sqlite, см. ADR-20.

### S01 UX & Content Refinement

Правила авторинга зафиксированы в [Content Design Guidelines](../product/content-guidelines.md).

| Изменение | Критерий приёмки | Проверка |
| --- | --- | --- |
| Сосредоточенный Today | Компетенция и тема различаются; цель и действие выше свёрнутого project context; нет большой второй project card. | Desktop/mobile E2E, порядок элементов и reflow 320/390/1440 px, screenshots. |
| Структура всего урока | Четыре вопроса представлены `ol`; последовательности видимы; comparisons и callouts поддерживают повторение; условный пример отделён от HetmanInvest. | Проверка lesson schema, просмотр текста и браузера, DOM assertions. Учебную полезность принимает пользователь. |
| Единая терминология | Профессиональные понятия берутся из общего каталога, с expansion/русским объяснением/English example; обычные англицизмы переведены. | Matcher/schema tests, hover→popup, click/tap, Enter/Space/Escape, focus, axe обеих тем. |
| Обновление установленного текста | Известный исходный lesson обновляется без удаления базы и learner writes; неизвестная база сохраняется. | Настоящая SQLite: raw row snapshots, restart/re-run, old receipt retry, rollback при failure, custom-base rejection; existing-install E2E. |
| Отсутствие регрессий | Сохраняются autosave, conflict recovery, task states, notes, resume, loopback security и обе темы. | Полные typecheck/lint/unit/build/E2E и обновлённые screenshots. |

## 3. S02: спросить наставника и получить следующий шаг

**Пользовательский результат:** для обычного вопроса пользователь копирует contextual prompt и при желании сохраняет Markdown feedback. Для адаптации программы он отдельно запускает Sync Learning State и получает structured changes.

Scope: лёгкий Ask Mentor с contextual prompt, privacy preview и optional Markdown feedback; отдельно Sync Learning State с JSON/Markdown/schema export, import form, strict validation, receipt/history, `feedback.add` и typed `nextAction`. С первого structured import нужны stale rejection, idempotency, epoch и transaction boundary. Пока не обещать content editing через несуществующие handlers.

Acceptance criteria:

- Ask Mentor даёт copy-ready context для естественного диалога, не требует JSON и позволяет сохранить обычный Markdown как feedback без изменения state.
- Sync export содержит реальный block snapshot, relevant state, unknowns, base revision, правила и точную схему поддерживаемого response.
- Снятое приватное поле отсутствует в JSON, prompt и сохранённом snapshot. Hidden refs не остаются непонятными висячими ссылками.
- Copy имеет fallback; Download работает без ручной сборки пакета. В UI явно указан ручной обмен с external mentor.
- Feedback хранится отдельно от собственного answer. Рекомендация появляется в Today с reason/objective/expected result, но не отмечает task completed.
- Один Apply пишет reply, action, receipt и audit атомарно. Retry после потерянного HTTP response возвращает тот же receipt.
- Stale request, неизвестные operation/schema, неизвестные refs и несовпадающий epoch не меняют учебные данные. Текст сохраняется отдельно как feedback только по явному действию.

Verification: Ask Mentor prompt и сохранение Markdown проходят отдельный E2E без structured import. Для Sync generated schema и fixtures проходят contract tests; parser/schema mismatch отклоняется; exact retry, тот же ID с другим payload, consumed request с новым response ID; forced error перед commit оставляет прежнее состояние. E2E включает export с redaction, valid import, reimport и stale после нового learner answer. XSS Markdown, `javascript:` links и HTML не исполняются. Реальный external API в автоматических tests не используется.

**Milestone M1:** usable end-to-end loop Today → lesson → own work → export/import feedback → next action с реальным хранением. Это первый момент для проверки учебной пользы на реальной сессии.

Результаты технической проверки и сценарий реальной сессии описаны в [отчёте S02](../history/s02/s02-verification.md).

### S02 Mentor UX & Lesson Export Refinement

По обратной связи после начала M1: Ask Mentor копирует prompt одним действием и передаёт полный урок, вопрос сохраняется при копировании, история показывает вопросы сразу и раскрывает ответы под ними, «Отзыв о уроке для редактора» передаёт выбранные вопросы с ответами наставника, комментарий и полный урок. Импорт контента и публикация новой редакции остаются в S03. [Отчёт](../history/s02/s02-ux-refinement.md).

## 4. S03: принять адаптацию контента без потери ответов

**Пользовательский результат:** пользователь видит, что наставник предлагает изменить в уроке или задании, и сохраняет старое рассуждение при обновлении.

Scope: final block registry, immutable lesson revisions, `lesson.add`, `lesson.revise`, `exercise.adjust`, safe diagrams/code/comparisons, semantic reference checks, content diff. Новые lessons остаются неактивными до явного Start.

Acceptance criteria:

- Обычный новый урок добавляется данными через существующие block types, без изменения React renderer.
- Preview показывает прежнюю и новую формулировку, rationale, связанные answers/evidence.
- Content revision и reply применяются одной транзакцией; stale parent revision и конфликтующие writes отклоняются целиком.
- Ответ связан с прежней revision и доступен после reorder/retirement блока. Изменённые done criteria не сбрасывают статус и не присваивают оценку.
- Imported content не содержит learner state. Обход запрета через full lesson document, extra fields или nested payload отклоняется.
- Новые references проверяются по всему candidate package. Routine operation не зависит от pending существенной смены.

Verification: integration для ID collision, change of block type, missing references, duplicate content mutation, removed answered block и rollback нескольких operations. E2E читает старый answer рядом с новой revision. Unit tests покрывают allowlist полей и закрытый diagram format. Обновить protocol fixtures/version при изменении поддерживаемого union.

## 5. S04: понять термин и вернуться к источнику

**Пользовательский результат:** inline glossary объясняет термин, Knowledge Base находит понятие или материал и открывает source lesson.

Scope: glossary revisions, `glossary.upsert`, search по terms/concepts/resources, resource provenance и uncertainty. Без vector DB, semantic search и автоматического research.

Acceptance criteria:

- Термин содержит оригинал, expansion при необходимости, русское объяснение, English example, контекст, caveats и источник при наличии.
- Inline definition работает keyboard/touch; полная карточка возвращает к source lesson/block.
- Поиск находит по английскому названию, аббревиатуре и русскому объяснению, показывает пустое состояние честно.
- Resource показывает зачем читать, required/optional и статус проверки. Непроверенные ссылки не становятся checked из слов наставника.
- Отметка знакомства с термином не меняет confirmed level.

Verification: небольшие fixtures текстового поиска и source links; E2E клавиатурное открытие/закрытие определения, поиск и возврат в урок. Проверить unverified provenance после mentor import. Не тестировать поиск на вымышленном промышленном объёме.

## 6. S05: сохранить реальный проектный результат

**Пользовательский результат:** пользователь добавляет project note и evidence, связывает их с упражнением и навыком и включает выбранное в mentor context.

Scope: Projects & Evidence, notes, provenance, text/reference evidence, versioned links. Не читать repositories и file paths автоматически; не добавлять binary upload.

Acceptance criteria:

- HetmanInvest отображается provisional с user-reported summary и unknowns; нет утверждения о проверке кода или актуальном числе сообщений.
- Evidence можно создать без active project. Требуются описание, содержимое/reference и осмысленная task/competency связь.
- URL и local path label не помечают артефакт прочитанным. Даты unknown остаются unknown; actor и review method видны отдельно.
- Notes/evidence сохраняются после restart, доступны из задания и карты, экспортируются только при выборе.
- Изменение evidence сохраняет basis versions; старые assessments не начинают ссылаться на переписанный текст.

Verification: integration сохранения и связей, missing refs, отсутствие побочных файловых/сетевых вызовов при создании path/reference; E2E exercise → evidence → competency detail → scoped export. Проверить, что добавление evidence не повышает level само по себе.

## 7. S06: принять оценку и управлять существенными изменениями

Отложенный этап. Границы применения требований к оценке уточнены в ENGI-6, см. [раздел 7 спецификации](../../agentic-engineering-lab-spec.md#7-evidence-based-hybrid-assessment).

**Пользовательский результат:** карта показывает реальные основания; пользователь отдельно решает, принять ли assessment или смену active project.

Scope: Competency Map, self-assessments, assessment history, `assessment.propose`, `project_change.propose`, per-proposal confirmation/rejection. Создание project metadata пользователем не равно смене active project.

Acceptance criteria:

- Fresh competencies имеют `not_assessed`. В UI различаются self, mentor proposal и confirmed assessment.
- Valid mixed import применяет routine changes и создаёт pending proposals одной транзакцией; до решения level/project неизменны.
- Accept привязан к конкретному proposal и ожидаемому состоянию. Assessment требует rationale, versioned basis refs и ограничений.
- Reject сохраняет историю и прежние level/project. Повтор Accept не создаёт дубликат.
- Смена проекта на другой или null не переносит ответы и evidence. Старый проект остаётся доступен.
- Changed target/evidence делает proposal superseded. Unrelated UI changes не мешают принять ещё актуальный proposal.
- Goal, principles, competency map и deletion через import отклоняются как unsupported; routine операция не может изменить эти fields косвенно через model payload.

Verification: unit authority matrix; integration mixed batch, per-action Accept/Reject, duplicate confirmation, stale target, insufficient basis, protected-field attempts и rollback. E2E assessment не меняется до Accept; отдельный Reject смены проекта сохраняет исходный active project. После добавления полного union фиксируется proposed final contract `mentor-response/1`.

## 8. S07: выбрать объём и продолжить после перерыва

**Пользовательский результат:** capacity меняет только доступный объём работы; пользователь возвращается без планирования и learning debt.

Scope: authored session variants, ограниченные prerequisites, NextAction history, явные Start/Pause/Complete lesson commands, recovery/empty/blocked states. Выбор рекомендаций остаётся у наставника.

Acceptance criteria:

- Short/standard/extended отображают только реально заданные варианты. Отсутствие сводки не превращается в «готовую короткую практику».
- Если variant нет или он заблокирован, показаны причина и существующий путь продолжения/вопроса наставнику.
- Есть максимум один active lesson. Read-only navigation не переключает его; Start нового атомарно pauses прежний.
- Resume показывает сохранённую точку и stop note. После перерыва нет overdue, обязательного наверстывания и streak reset.
- Explicit Complete lesson не вычисляет assessment и не отмечает невыполненные задания выполненными.
- При отсутствии active project или next action остаётся понятный путь восстановления контекста.

Verification: domain fixtures с report absent/present, capacity changes и missing variants; integration WIP invariants; E2E переключения уроков, свободного чтения и возврата. Проверить, что выбранная capacity входит в export и меняет semantic revision, а scroll/theme нет.

## 9. S08: обновить материалы из файлов

**Пользовательский результат:** Codex готовит lesson JSON/Markdown, пользователь публикует его и продолжает обучение с сохранённой историей.

Scope: export authoring package, safe file parser, preview/publication, seed release upgrades, документированный content workflow. Приложение не превращается в визуальный course builder.

Acceptance criteria:

- Runtime lesson экспортируется с base revision и stable IDs. Изменённый обычный урок публикуется без React changes.
- Повторный seed install не меняет learner data. Upgrade предлагает diff; конфликт с runtime mentor revision требует нового review, не автоматического merge.
- Publication использует те же schema/reference/authority rules, что mentor import, и атомарно пишет revision/audit.
- Path traversal, symlinks, executable content, неизвестные block types и oversized packages отклоняются.
- Отсутствие проверки resource URL явно видно; imported claim о проверке не присваивает user-verified статус.

Verification: integration round-trip export/edit/publish, stale authoring base, seed upgrade поверх live edits и rollback; malicious package fixtures; E2E отображение изменённого урока с прежним answer. Проверка ссылок кандидатов перед реальной публикацией выполняется отдельно, с записью даты и источника, не при каждом запуске приложения.

## 10. S09: пройти основной цикл на mobile и в private network

**Пользовательский результат:** весь основной сценарий доступен с клавиатуры и телефона; private access не открывает незашищённую запись.

Scope: полный responsive/a11y проход, light/dark tokens, error/empty/loading states; optional single-user auth, private reverse proxy/Tailscale и network configuration. Базовые responsive/accessibility решения присутствуют с S01, здесь проходит сквозная проверка.

Acceptance criteria:

- Основной цикл доступен на desktop/mobile, включая import diff и confirmation. Обычный текст reflow не создаёт horizontal overflow; code/table scroll локальный.
- Focus виден и возвращается после modal; glossary работает keyboard/touch; у форм есть labels и понятные errors.
- Light/dark, contrast, zoom и reduced motion проверены. Нет fake data для заполнения экранов.
- Loopback default сохраняется. Non-loopback start без явного access mode/control отклоняется.
- Single-user login/session, Origin/Host/CSRF, request limits, log redaction и safe links имеют проверки. Login защищён от частого перебора.
- Private access документация описывает Windows Firewall, trusted devices/network, HTTPS или private Tailscale transport; не предлагает public unauthenticated endpoints.

Verification: Playwright widths 360/390/768/1440 и reflow 320 CSS px, keyboard-only journey, automated accessibility scan, ручной screen reader smoke test и zoom 200%. API negative tests для Host/Origin, CSRF, unauthenticated mutations, oversized bodies и log redaction. LAN/Tailscale проверяются только при доступной конфигурации; недоступный physical-device check явно отмечается, не объявляется пройденным.

## 11. S10: восстановить обучение и воспроизвести запуск

**Пользовательский результат:** backup переносит реальный state/content на свежий экземпляр; документированные Windows и Docker workflows воспроизводимы.

Scope: safe snapshot, manifest, maintenance restore с explicit consent и rollback; migration upgrade tests, production Docker, README и итоговый verification report. Автоматический cloud deployment не выполняется.

Acceptance criteria:

- Backup включает live content, state, versions, history и checksums. WAL writes не теряются; открытая база не копируется наивно.
- Restore сначала проверяет staging copy и совместимость, показывает состав, требует отдельного согласия и сохраняет backup текущего состояния.
- Ошибка проверки/миграции/замены оставляет рабочий экземпляр восстановимым. Записи блокированы на время maintenance, handles закрываются до замены Windows file.
- Fresh instance получает тот же answer, task state, evidence, assessment, glossary, content revisions и receipts; новый epoch блокирует старые exchange requests.
- Docker build/start использует persistent mounted directory, restart сохраняет state. Windows dev работает без Docker; relative API URLs работают за proxy.
- README содержит все workflow из раздела 10 спецификации и реальные команды. Lockfile воспроизводим. Финальный отчёт перечисляет результаты и непроверенные критерии.

Verification: integration backup с WAL и изменённым live content, corruption/checksum/newer-version rejection, rollback injection и migration старой fixture; restore drill в новом data directory. E2E после restore; Windows shutdown/rename test. Docker build/run/restart при доступном Docker. Итоговый typecheck, lint, relevant unit/integration, E2E и production build. Повторять проверки после новых изменений или failures; без причины не гонять полный suite на каждом документе.

## 12. Версии протокола во время slices

Domain document описывает целевой `mentor-response/1`. До поддержки всех operations использовать явно versioned development contracts, например `mentor-response/0.1`, `/0.2`; export включает только действительно поддерживаемую схему. Нельзя публиковать schema с недоступными handlers или молча менять union под прежним `schemaVersion`.

Сохранённые requests сохраняют точную схему/hash. Обновление приложения не делает старый contract «похожим» на новый; unsupported версии получают объяснимую ошибку и путь к свежему export. Final `/1` фиксируется после S06 вместе с contract fixtures. Это техническая миграция, а не дополнительная задача пользователя по редактированию JSON.

## 13. Traceability к acceptance criteria спецификации

Номера AC соответствуют разделу 11 исходной спецификации.

| AC | Slices | Основное доказательство |
| --- | --- | --- |
| 1 | S01, S10 | Fresh install smoke, seed integration, documented commands. |
| 2 | S01, S04 | E2E theory/glossary/answer/task/position и server restart. |
| 3 | S07 | Authored capacity variants; absent-summary negative scenario. |
| 4 | S05 | Project note/evidence links. |
| 5 | S02 | Block question, exact schema, redaction в обоих formats, copy/download. |
| 6 | S02, S03 | Valid import, content/next action, visible rationale, exact retry. |
| 7 | S06 | Mixed import, separate Accept/Reject, protected learner data. |
| 8 | S02, S03, S08 | Stale/schema/conflict rejection, rollback, unsafe-content cases, old answers. |
| 9 | S04, S06 | Search/source links, uncertainty, initial not_assessed. |
| 10 | S01, S09 | Responsive E2E, keyboard/manual accessibility, meaningful error states. |
| 11 | S09, S10 | Fresh-instance restore drill, Docker proof or exact limitation, restricted private access. |
| 12 | Все | Typecheck/lint/tests и contract/integrity/migration/backup verification. |

## 14. Общая verification strategy

Unit tests проверяют правила, которые легко нарушить: authority, prerequisites, classification, strict schemas, reference constraints и revision policy. Не нужны tests каждого декоративного компонента или повторение SQL implementation строка в строку.

Integration tests используют настоящий SQLite driver, migrations и temporary data directories. Проверяются restart persistence, DB uniqueness, transactions, collision между apply и learner save, миграции и snapshot/restore. Mock storage не доказывает атомарность.

Contract tests проверяют generated JSON Schema, JSON fixtures, parser и response handling вместе. Нужны positive cases для каждой разрешённой operation и negative cases для protected fields, extra keys, unknown refs и unsupported versions. Тест должен показать, что schema и runtime не расходятся по wire shape.

Playwright проверяет ограниченный набор сквозных историй с временной реальной базой. Seed fixtures для tests явно отделены от пользовательских данных. Автоматические tests не сканируют внешние repositories, не отправляют реальные context наружу и не зависят от external mentor availability.

Verification report содержит command, environment, outcome, а при пропуске конкретную причину. «Не запускалось» не равно «прошло». Скриншот подтверждает внешний вид, но не persistence, authority или качество assessment.

## Условный импорт прежнего HTML

Исходник `agentic-engineering-lab-v1.1.html` теперь доступен и исследован read-only. Результат указан в [reference review](../history/discovery/reference-review.md). В нём 20 lessons и browser localStorage protocol, но нет inline learner records. Исходный HTML сохраняется; полезные образовательные приёмы использованы в S01. Миграционный subsystem не создаётся. Если появится реальный storage export и потребность в переносе, сначала исследовать данные и предложить минимальный preview mapping. Отсутствие такого export не блокирует S01.

Acceptance: сохранён оригинал/hash; контент отделён от progress; missing storage явно отмечен; старые IDs, notes, statuses и даты сохраняются, если реально присутствуют. Повторный импорт не дублирует данные. Конфликт с live state не перезаписывается автоматически. Passed status никогда не возникает из наличия страницы или ссылки на урок.

Verification: read-only audit фактического HTML/storage export, fixture извлечённых данных с provenance, preview на копии, backup, idempotent retry и ручная выборочная сверка исходных answers. До получения файла не писать вымышленный parser и не заявлять процент сохранённого контента.

## 15. Условие готовности MVP

Все AC исходной спецификации имеют реальное доказательство либо точное ограничение среды. Основной цикл работает с настоящими материалами и state; secondary modules не содержат декоративных заглушек. Критичные gaps в integrity, authority, safe rendering и restore блокируют заявление «MVP готов». Невыполненная необязательная physical-device проверка указывается отдельно, без скрытия за общим зелёным статусом.
