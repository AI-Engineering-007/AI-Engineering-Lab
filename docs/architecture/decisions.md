# Decision log

Статус: архитектура и core decisions одобрены пользователем 2 декабря 2026 года с уточнениями ADR-16/17. Разрешена реализация только S01. Подтверждённые образовательные и продуктовые решения сохраняются из [спецификации](../../agentic-engineering-lab-spec.md).

`Сохранено` означает прямое следование согласованному направлению. `Выбрано для плана` означает техническое решение автора анализа; оно может быть пересмотрено по результату проверки реализации без повторного discovery всего продукта.

## 1. Сохранённые решения

| ID | Статус | Решение | Основание |
| --- | --- | --- | --- |
| C01 | Сохранено | Competency-driven Adaptive Learning; 70/30 как ориентир, без квоты часов. | Раздел 1, provenance. |
| C02 | Сохранено | Hybrid Mentor во внешнем чате; приложение хранит state и проверяет обмен. | Разделы 1, 8, 9. |
| C03 | Сохранено | Evidence-based Hybrid Assessment с отдельными self/proposed/accepted слоями. | Разделы 1, 7. |
| C04 | Сохранено | Bounded Autonomy с осознанным routine import и отдельным существенным consent. | Разделы 1, 8, 9. |
| C05 | Сохранено | Adaptive Learning Workspace, один активный урок, без learning debt. | Разделы 1, 2, 4. |
| C06 | Сохранено | Локальный single-user full-stack сервер, optional private access и future cloud deployment. | Разделы 1, 10. |
| C07 | Сохранено | Русские объяснения, английские термины/источники, полноценная теория и полезная практика. | Разделы 1, 2, 5. |
| C08 | Сохранено | Brownfield Context Recovery active; Problem Framing paused; HetmanInvest provisional. | Раздел 12. Это известное начальное состояние, а не новая оценка прогресса. |

## 2. Архитектурные решения

### ADR-01. Один сервер и один источник данных

**Статус:** выбрано для плана.

React SPA и API обслуживаются одним Fastify process; SQLite хранится на локальном диске этого сервера. Это соответствует single-user модели и позволяет переносить тот же экземпляр на VPS. LAN clients используют HTTP API, а не shared database file.

Цена решения: сервер должен работать для всех устройств. Offline clients, sync и горизонтальное масштабирование потребуют отдельного проекта. Основание: local-first в разделе 10 прямо определён как локальное размещение. Подробности: [architecture](architecture.md#1-форма-системы).

### ADR-02. Node.js 24 LTS, Fastify 5 и better-sqlite3

**Статус:** выбор Node.js/Fastify сохранён; driver пересмотрен в ADR-20 после clean-install проверки.

Стек близок предложенному в спецификации. Fastify даёт небольшой HTTP слой и удобные integration tests; synchronous SQLite driver делает короткие atomic commands явными. Версии библиотек и patch Node закрепляются после Windows/Linux smoke, не угадываются в документах.

Цена: native addon требует проверки packaging. Если этот путь не воспроизводится на целевой Windows, driver пересматривается до развития features. Product/domain contracts при этом сохраняются. Официальные основания и ссылки указаны в [architecture](architecture.md#2-стек-и-совместимость).

### ADR-03. SQL и migrations без ORM

**Статус:** выбрано для плана.

Используются parameterized SQL, небольшие repositories и versioned migrations. Это позволяет видеть transaction boundaries mentor import и restore без дополнительного model layer.

Цена: часть queries и mapping пишется вручную. ORM имеет смысл пересмотреть при заметном усложнении queries или смене database, а не заранее. JSON lesson documents валидируются отдельно от SQL constraints.

### ADR-04. Runtime content хранится в SQLite

**Статус:** выбрано для плана.

Live lesson revisions находятся рядом с progress и receipts. Поэтому mentor reply, content updates и pending proposals можно записать атомарно. Immutable seed и authoring files предназначены для поставки и редактирования, затем проходят publication.

Цена: после Codex file edit нужен явный import, а файлы не являются живым зеркалом database. Это устраняет неоднозначность владения контентом. Обновление seed предлагает revision и не переписывает live data.

### ADR-05. Стабильные IDs и immutable revisions

**Статус:** выбрано для плана.

Lesson/block/exercise IDs живут независимо от заголовков и порядка. Answer/evidence ссылаются на конкретную формулировку или версию. Удалённый из текущей страницы блок остаётся доступен через историю.

Цена: база хранит несколько versions и UI должен показать старую формулировку. Это необходимо для объяснимой оценки и сохранения результатов после адаптации. Полный event sourcing не вводится.

### ADR-06. Один contract source и две стадии validation

**Статус:** выбрано для плана.

Zod описывает JSON shapes; из них генерируется response JSON Schema для наставника. Domain validation отдельно проверяет IDs, revisions, authority и ссылки на текущее state. Arbitrary JSON Patch не принимается.

Цена: schema validation недостаточно для всего импорта. Schema/contract tests должны показать совпадение wire shapes, а integration tests доказывают state-dependent правила. Точный schema version включается в каждый export.

### ADR-07. Atomic import и отдельный существенный consent

**Статус:** выбрано для плана, следует C04.

Один Apply применяет routine-набор и регистрирует pending proposals в одной транзакции. Assessment и active-project change принимаются отдельными командами с конкретными preconditions. Для goals, principles, competency map и удаления MVP не предоставляет write operations.

Цена: mixed response не может содержать routine action, зависящее от pending change. Такой пакет возвращается наставнику для исправления или разбивается на два exchange. Это сохраняет понятное значение «Применить».

### ADR-08. Консервативный stale policy и idempotent retry

**Статус:** выбрано для плана.

Учебные изменения увеличивают `contextRevision`. Новый structured response должен совпасть с revision request и текущего context. Cursor и theme не меняют её. Exact repeated response возвращает прежний receipt до проверки stale. Restore меняет instance epoch.

Цена: после нового learner answer иногда потребуется свежий exchange, даже если изменение кажется небольшим. Auto-rebase не вводится в MVP. Scoped proposal preconditions позволяют принять всё ещё актуальное существенное предложение после unrelated changes.

### ADR-09. Адаптацию выбирает внешний наставник

**Статус:** сохранено C02; уточнение выбрано для плана.

Приложение хранит одну NextAction и authored capacity variants с небольшим набором prerequisites. Оно не выводит персональную траекторию из скрытого score и не генерирует отсутствующий short lesson.

Цена: новый содержательный шаг иногда требует ручного обмена. При отсутствии данных UI показывает unknown и обратимый путь продолжения. Это соответствует роли приложения как хранителя контекста и границ, заданной разделом 8.

### ADR-10. Assessment подтверждается человеком

**Статус:** отложено до S06. Границы применения уточнены в ENGI-6, см. [раздел 7 спецификации](../../agentic-engineering-lab-spec.md#7-evidence-based-hybrid-assessment).

Self-assessment хранится отдельно. Mentor proposal содержит rationale, versioned basis refs и limitations. Выше `not_assessed` нужен хотя бы один basis ref, но его достаточность оценивает человек. Accepted/rejected history сохраняется; task completion и term familiarity не повышают level.

Цена: приложение не обещает автоматической сертификации и не определяет универсальную достаточность evidence. Rubric остаётся качественной; её можно уточнить на реальных результатах без изменения уровням смысла.

### ADR-11. Минимальный и просматриваемый context export

**Статус:** выбрано для плана.

JSON и prompt строятся из одного фильтрованного snapshot. Project paths и полные artifacts не включаются по умолчанию. В MVP контекст переносит пользователь; сервер не вызывает LLM, browser research и repositories автоматически.

Цена: два ручных переноса между приложениями. Они являются известной частью Hybrid Mentor MVP. Будущая API integration должна сохранить тот же domain protocol и правила consent.

### ADR-12. Безопасный ограниченный content renderer

**Статус:** выбрано для плана.

Markdown, typed blocks и declarative diagrams покрывают обычный урок. Нет executable MDX/HTML/JS и arbitrary lesson runtime. Code examples только отображаются. Новые attachments и remote images отложены; evidence хранится как text/reference.

Цена: сложный interactive demo потребует нового проверяемого block type после появления реального материала. Сейчас это сохраняет понятную границу между учебным текстом и исполняемым приложением.

### ADR-13. Loopback default и простой private access

**Статус:** сохранено C06; конкретный режим выбран для плана.

Локальный запуск не требует account system. Non-loopback mode требует явного single-user access control; для удалённого частного доступа предложен Tailscale/HTTPS proxy. CORS, Host/Origin checks и CSRF нужны также в loopback mode.

Цена: LAN setup требует настройки transport/firewall и секрета. Нет регистрации, ролей и multi-tenancy. Публичный unauthenticated режим не предлагается. Конкретный private hostname можно выбрать при настройке без изменения архитектуры.

### ADR-14. Самодостаточный snapshot и maintenance restore

**Статус:** выбрано для плана.

Backup через SQLite backup API содержит state и live content. Restore проверяет staging copy, требует explicit consent, сохраняет текущее состояние и меняет epoch. Прямое копирование открытой базы не является backup workflow.

Цена: на время согласованного snapshot/restore возможна короткая пауза записи. Fresh-instance restore drill важнее наличия кнопки Download. External files по reference не входят в backup.

### ADR-15. Один полезный урок и incremental delivery

**Статус:** выбрано для плана, следует разделам 12–13.

Первый рабочий контент посвящён текущему context-recovery blocker. Реальный end-to-end loop появляется в S01–S02; остальные функции добавляются как проверяемые slices. Полный курс заранее не генерируется.

Цена: learning trajectory будет расти после feedback. Это ожидаемое поведение adaptive продукта. Польза проверяется на реальной сессии, а не на количестве screens или seeded lessons.

## 3. Открытые решения и когда они нужны

| ID | Что ещё неизвестно | Предлагаемый default | Когда требуется решение или факт |
| --- | --- | --- | --- |
| U01 | Получена ли сводка Multica и что она содержит | Не создавать report; оставить получение сводки `in_progress`. | До адаптации практики по реальным project findings. Нужен материал или явное сообщение о его недоступности. |
| U02 | Будет ли HetmanInvest долгосрочным учебным проектом | Provisional active selection из спецификации. | До фактической смены/долгосрочного выбора. Наставник может предложить, пользователь принимает конкретное действие. |
| U03 | Где находится старый learner storage | HTML v1.1 найден и исследован; embedded progress отсутствует, browser storage неизвестен. | Только при реальной потребности в переносе нужны storage export и preview. Migration subsystem сейчас не нужен. |
| U04 | Какие специализации доводить до mastery | Сохранять общий ориентир, без новой шкалы и обязательного экзамена. | После первых evidence и уточнения карьерных задач. |
| U05 (решено в S01) | Точные runtime/library patches и Windows installation | Node.js 24.18.0 + Fastify 5.12.8 + node:sqlite; packages закреплены lockfile. | Clean npm ci и Windows smoke. Linux проверяется отдельно при соответствующем slice. |
| U06 | Private network address, host OS firewall и способ доступа | Loopback; для удалённого доступа Tailscale/HTTPS proxy с control. | S09 deployment configuration. Это не блокирует локальное использование. |
| U07 | Поддерживается ли реальным external mentor output целевая схема с нужной надёжностью | Strict JSON, copy-ready prompt, repair flow; free text только feedback. | Пробная ручная сессия на M1. Не заменять результат mock-тестом. |

Ни U01–U07 не требует ответа для завершения текущего planning task. В будущей реализации отсутствующий факт блокирует только зависящий от него шаг. Архитектура не должна превращать provisional status в согласие или неизвестное в вымышленное evidence.

## 4. Что проверено на этапе первоначального review

Спецификация прочитана полностью. Workspace проверен рекурсивно, включая hidden files. Найден только исходный spec; Git repository отсутствует. Официальная документация Node.js, Fastify, better-sqlite3, Zod и SQLite просмотрена для обоснования выбранных механизмов, ссылки находятся в [architecture](architecture.md).

Созданы шесть planning artifacts. Реализация, dependency installation, application tests, Docker build, исследование HTML и внешних project repositories не проводились. Проверка согласованности этих документов не является доказательством выполнения MVP acceptance criteria.

Проверены 20 локальных Markdown links, включая anchors, парность code fences и синтаксис двух JSON examples. Ошибок в этих проверках нет. JSON examples не проверялись ещё не созданной application schema. Hash исходной спецификации после подготовки документов совпадает с исходным.

## 5. Уточнения для S01

### ADR-16. Реализовывать модель по потребности slice

**Статус:** подтверждено пользователем. S01 создаёт только installed lesson, learner values/history, resume position и необходимые endpoints. Goal/map/project/mentor tables, publication, auth, Docker и backup не создаются заранее. Два экрана используют hash navigation, UI использует CSS tokens и semantic native controls. Ближайшее действие Today следует порядку реально сохранённых заданий текущего урока; это не adaptive scheduler.

### ADR-17. Ask Mentor и Sync Learning State

**Статус:** подтверждено пользователем. Ask Mentor готовит contextual prompt и позволяет optional Markdown feedback без JSON. Sync Learning State отдельно применяет structured curriculum/content/assessment/next-action changes с прежними privacy, authority, validation, atomicity и idempotency rules. В S01 оба workflow остаются документацией; неработающих controls для них нет.

### ADR-18. Read-only legacy reference

HTML v1.1 полностью прочитан; его hash и образовательная структура описаны в [reference review](../history/discovery/reference-review.md). Источник сохранён без изменений. Подходы к objectives, handoff, review, interview answers и reflection использованы при подготовке нового recovery lesson. Старый linear unlock и localStorage architecture не перенесены. Dedicated migration subsystem не создаётся; подтверждённого progress payload нет.

### ADR-19. Минимальный S01 persistence и проверка среды

**Статус:** выбрано при реализации. Initial smoke better-sqlite3 прошёл, но driver заменён после clean-install проверки, см. ADR-20. Versions dependencies закреплены lockfile. Production и dev используют один origin; dev подключает Vite middleware к Fastify. Data directory по умолчанию `.local-data/`, исключён из Git; production может указать `LAB_DATA_DIR` вне checkout. Server lock ограничивает запуск одним process на directory. Password/auth/network exposure не добавляются, разрешён только `127.0.0.1`.

### ADR-20. Встроенный SQLite driver вместо внешнего native addon

**Статус:** выбрано по результату обязательной проверки S01. Clean `npm ci` с better-sqlite3 13.2.0 выполняет `node-gyp rebuild` и требует Visual Studio C++ Build Tools, отсутствующие в среде. Приложение переведено на `DatabaseSync` из `node:sqlite` установленной Node.js 24.18.0; runtime probe подтверждает SQLite 3.53.1. SQL schema, WAL/FULL, transactions, row versions и mutation receipts сохраняются. Native dependency и её script approval удалены. Clean npm ci с новым lockfile прошёл.

Trade-off: `node:sqlite` в этой версии имеет статус Release Candidate, Stability 1.2. Runtime baseline ограничен Node.js 24; driver изолирован в storage adapter и покрыт integration tests. Upgrade Node требует проверки API, а adapter backup проверяется отдельно в S10. [Versioned Node.js documentation](https://github.com/nodejs/node/blob/v24.18.0/doc/api/sqlite.md).

## 6. S01 UX & Content Refinement

### ADR-21. Ограниченное исправление installed content

**Статус:** выбрано для текущего разрешённого refinement. Изменение seed само по себе не обновляет существующий SQLite lesson. Вместо сброса базы или преждевременного Content Publication subsystem добавлен один переход между известными hashes: исходная revision 1 либо известная промежуточная revision 2 с ошибкой кодировки → исправленная revision 3. Прежний document/hash архивируются, замена выполняется атомарно и проверяет stable IDs, цель, learner fields и references. Неизвестный runtime сохраняется с предупреждением. Learner rows, revision links, receipts и resume не переписываются.

Цена решения: новая будущая правка не публикуется автоматически; для неё потребуется отдельное решение или будущий publication workflow. Архив доступен в базе, UI просмотра пока нет. Подробности и фактические regression checks: [refinement report](../history/s01/s01-refinement.md).

### ADR-22. Одно определение термина для текста и glossary

**Статус:** требование пользователя; способ реализации выбран в текущем slice. Definition принадлежит общему каталогу, а урок хранит stable `termIds`. Минимальная таблица `glossary_entries` устанавливается из seed один раз и сохраняет авторитет SQLite. Общие `GlossaryTerm` / `GlossaryDefinition` показывают одни данные в тексте, интерфейсе и списке. Создавать определения для обычных английских слов или копировать их по урокам запрещено [Content Design Guidelines](../product/content-guidelines.md).

Выбран matcher известных названий и aliases с границами слов и приоритетом длинного названия. Он работает только с безопасными React text nodes, пропускает code/links/form controls и не меняет learner text. Первое употребление в смысловом блоке подчёркивается, чтобы не перегружать чтение. Отдельный Markdown dialect, MDX и общий Knowledge Base subsystem для этого не нужны.

## 7. S02 Mentor Exchange

### ADR-23. Контракт и хранилище S02

Ask Mentor и Sync используют общий выбор контекста и существующие ограничения локального API. Ask сохраняет ответ отдельно. Sync перед экспортом сохраняет учебные черновики, строит preview из SQLite и сверяет отпечаток выбранных данных при регистрации. Промпт содержит JSON контекста и схему ответа. Все три файла доступны для скачивания по отдельности.

Миграция 3 добавляет постоянный ID экземпляра и счётчик версии контекста, а также таблицы запросов, импортов и обратной связи. Триггеры SQLite повышают версию при новой версии учебной записи или изменении установленного урока. Позиция чтения, тема, экспорт и сохранение обычного ответа версию не меняют. Смена ID экземпляра при восстановлении относится к будущему backup/restore.

Сервер разбирает ответ по строгой схеме Zod и сверяет ссылки с сохранённым запросом. Apply повторяет проверки под `BEGIN IMMEDIATE`. В одной транзакции он пишет обратную связь, рекомендацию, запись аудита с полным ответом и квитанцией, затем повышает версию. Уникальность пары запроса и импорта поддерживает SQLite. Повтор того же нормализованного ответа возвращает прежнюю квитанцию после проверки ID экземпляра. [Поддерживаемый контракт](domain-model.md#контракт-который-поддерживает-s02).

Кнопка «Применить предложения» подтверждает обратную связь и рекомендацию. Ответы ученика, статусы заданий, содержание урока, оценки и проект остаются под управлением своих отдельных сценариев.

### ADR-24. Общая сериализация урока для Ask Mentor и экспорта

**Статус:** выбрано в уточнении S02 по обратной связи после начала сессии M1. Функции в `src/shared/lesson-markdown.ts` превращают установленный урок и каталог терминов в читаемый Markdown. На них построены два текста: prompt Ask Mentor и «Отзыв о уроке для редактора». Вход функций не содержит learner values, поэтому ответы на задания, заметки и статусы заданий не могут попасть в эти тексты. Сводка проекта `projectContext` тоже не сериализуется.

Отзыв для редактора дополнительно получает комментарий ученика и выбранные им вопросы Ask Mentor с сохранёнными ответами наставника. Это сигналы о том, где урок не сработал, поэтому инструкция просит исправить эти места и не переписывать остальное. Вопросы выбраны по умолчанию, потому что диалог существует только для этой передачи и показывает каждый вопрос с галочкой перед копированием. Отдельное действие «Копировать урок» убрано по решению пользователя: полный урок уже входит в оба prompt.

Ask сохраняет вопрос в момент копирования prompt (`PUT /api/mentor/feedback` без `markdown`). Ответ наставника позже записывается в ту же запись один раз; другой ответ к тому же вопросу отклоняется с `answer_exists`. Так история вопросов не зависит от того, вернулся ли ученик с ответом. `DELETE /api/mentor/feedback/:id` удаляет запись вопроса Ask вместе с ответом без восстановления; записи Sync удалить нельзя (`feedback_not_deletable`), они связаны с квитанцией и аудитом импорта.

Ask Mentor больше не вызывает сервер для сборки prompt: урок и термины уже пришли из SQLite через bootstrap, а личные данные в Ask не передаются. Поэтому `PUT /api/mentor/ask` удалён. Prompt собирается синхронно, копирование и просмотр показывают один и тот же текст. Sync Learning State по-прежнему строит свой JSON snapshot на сервере и сохраняет его при экспорте.

Отзыв для редактора включает действующий [`docs/product/content-guidelines.md`](../product/content-guidelines.md) целиком. Файл загружается отдельным chunk при открытии диалога, а диалог наставника загружается через `React.lazy`; так основной bundle остаётся меньше 500 КБ.

Цена решения: полный урок занимает около 25 000 символов в prompt. Контекст не сокращается; длина показана рядом с просмотром prompt.

### ADR-25. Установка редакции Brownfield Context Recovery для апробации

**Статус:** выбрано в ENGI-4. Product Owner принял черновик `content/drafts/brownfield-context-recovery.md` (коммит `16c4703`) для практической апробации. Редакция 4 собрана из него в существующие типы блоков без нового renderer и без изменения schema. ADR-21 расширен одним переходом: закреплённые hashes revisions 1, 2 и 3 → закреплённый hash revision 4. Универсальный импорт и Content Publication subsystem не добавляются.

**Уточнение ENGI-7.** Процесс оценки компетенций отложен до S06, поэтому из критериев освоения убрана фраза «Отметка задания сама по себе уровень компетенции не меняет.». Остальной текст, ID, задания и поля совпадают с редакцией 4. Текущая редакция теперь `brownfield-context-recovery-5`; закреплённые hashes revisions 1–4 переходят в неё тем же механизмом. Для revision 4 новых полей нет, её документ уходит в `lesson_content_history`. Документ revision 4 сохранён в `tests/fixtures/brownfield-context-recovery-4.json`.

Задания, вопросы, рефлексия и материалы проверки сохраняют прежние ID по карте из `docs/history/s02/content-quality-review.md`, поэтому сохранённые ответы остаются при своих заданиях и со своей `content_revision`. Вопрос на перенос получил новый ID `transfer-retry-answer` и пустое поле; ответ на `knowledge-answer` в него не переносится. Новое содержание получило новые block IDs. Уцелевший ID обязан сохранить тип блока. Section ID `orientation`, `mental-model`, `engineering-example`, `practice`, `assessment`, `reflection` и `vocabulary` сохранены; `core-concepts` и `resources` больше не существуют.

Цена решения: записи наставника, привязанные к удалённым блокам, остаются в базе и видны в «Истории синхронизации». В вопросах Ask Mentor по уроку их уже не видно, и в «Отзыв о уроке для редактора» они не попадают: эти списки строятся по блокам текущей редакции. Позиция чтения в удалённом разделе не переписывается; урок открывается с начала. Код без этого изменения покажет на revision 4 предупреждение «Установленный урок сохранён без замены», но данные не изменит.

Замечания к уроку во время апробации пользователь пишет в существующее поле «Личные заметки» и копирует одной пачкой кнопкой «Копировать заметки». Отдельная система комментариев не нужна, а заметка не превращается в ответ наставника. [Отчёт](../history/s02/s02-brownfield-trial.md). Этот способ заменён ADR-26.

### ADR-26. Замечания для редактора у блока вместо раздела «Личные заметки»

**Статус:** выбрано в ENGI-5 по отзыву Product Owner. Замечания к тексту удобнее оставлять там, где они возникли, а раздел «Личные заметки» в конце урока дублировал рефлексию и требовал прокрутки до конца.

Диалог иконки у блока получил второй режим «Замечание для редактора». Замечание хранится в существующей таблице `mentor_feedback` с `source: 'remark'`: новой migration и новой таблицы не нужно, а отзыв для редактора уже читает эту историю. Записи синхронизации и вопросы Ask Mentor замечаний не показывают. Раздел «Личные заметки» убран из урока, но значение `lesson-notes` осталось в learner values: оно не удаляется, доступно в синхронизации как личная запись и показывается в отзыве для редактора. В prompt редактора заметки входят только по явной отметке, потому что раньше они считались личными.

Цена решения: в одной таблице лежат записи разных авторов, наставника и ученика; их различает `source`. Поле «Где продолжить» осталось только на экране «Сегодня».

По тому же отзыву результат практического задания пишется под самим заданием, в поле «Мой результат» (`<exercise-id>-result`). Поле выводится из типа блока, поэтому новые уроки получают его без изменения контента. При запуске приложение добавляет недостающие пустые поля результата и ничего больше; строгая проверка полноты learner state остаётся. Блок `evidence` в конце урока пока остаётся в контенте редакции 4: его удаление относится к новой редакции урока (ENGI-8). Сохранённый в нём текст не удаляется.
