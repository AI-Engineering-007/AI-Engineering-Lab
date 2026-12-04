# Архитектура MVP

Пользователь одобрил поэтапную реализацию архитектуры 2 декабря 2026 года. Ниже описана целевая архитектура MVP. Реализация дошла до S02. [Спецификация, разделы 8–11](../../agentic-engineering-lab-spec.md).

React/Vite и Fastify работают с одного origin в dev и production. Сервер хранит данные через `node:sqlite`. Миграции S01 и refinement хранят установленный урок, архив редакций, каталог терминов, учебные записи с историей и позицию чтения. Для навигации приложение использует hash routes и общие CSS tokens для оформления. [ADR-20](decisions.md#adr-20-встроенный-sqlite-driver-вместо-внешнего-native-addon), [ADR-21](decisions.md#adr-21-ограниченное-исправление-installed-content).

S02 добавляет запросы и обратную связь наставника. Ask Mentor собирает текстовый промпт в браузере из урока и каталога терминов, полученных из SQLite при загрузке, сохраняет вопрос при копировании и позволяет добавить к нему ответ. Та же функция сериализации урока в Markdown используется для отзыва о уроке для редактора ([ADR-24](decisions.md#adr-24-общая-сериализация-урока-для-ask-mentor-и-экспорта)). Sync Learning State проверяет версионированный JSON и применяет разрешённые изменения в SQLite-транзакции. Private network, auth, Docker и backup/restore остаются будущими slices. [ADR-23](decisions.md#adr-23-контракт-и-хранилище-s02).

## 1. Форма системы

Один Node.js процесс обслуживает React UI и `/api` с одного origin. Он владеет одной SQLite database на локальном диске сервера. Браузеры на desktop и mobile обращаются к этому серверу; собственного авторитетного хранилища у них нет.

```mermaid
flowchart LR
  UI[React browser] -->|same-origin HTTP| API[Fastify API]
  API --> Learning[Learning commands]
  API --> Mentor[Mentor exchange]
  API --> Content[Content publication]
  API --> Recovery[Backup and restore]
  Learning --> DB[(SQLite: state and live content)]
  Mentor --> DB
  Content --> DB
  Recovery --> DB
  Files[Seed and authoring files] -->|validated publication| Content
  Mentor -->|reviewed context export| User[User]
  User --> Chat[External mentor chat]
  Chat -->|JSON carried by user| User
  User -->|preview and import| Mentor
```

Это local-first в согласованном смысле локального размещения. При выключенном сервере другой клиент не сможет продолжить работу. Service worker, offline write queue и multi-device sync в MVP не входят.

## 2. Стек и совместимость

| Слой | Предложение | Причина и ограничение |
| --- | --- | --- |
| UI | React, TypeScript, Vite, Tailwind CSS, выборочные shadcn/ui primitives | Соответствует baseline; компоненты берутся для конкретных нужд, без собственной дизайн-платформы. |
| Routing и state | React Router; локальные формы; небольшой API client | Сервер авторитетен. Глобальный state framework и отдельный cache layer пока не нужны. |
| Backend | Fastify 5, TypeScript, Node.js 24 LTS | Один HTTP server, lifecycle hooks, ограничения запросов и API injection для тестов. Без SSR и второго production-сервера. |
| Storage | SQLite через `node:sqlite` / `DatabaseSync`; SQL migrations | Явные короткие транзакции, отсутствие внешнего native addon. ORM не нужен для небольшой модели. |
| Контракты | Zod 4, экспорт JSON Schema Draft 2020-12 | Один источник структурных правил для API, content и exchange. Семантические проверки выполняются отдельно. |
| Контент | JSON metadata, Markdown strings/files; безопасный renderer | Новый обычный урок не требует нового React-компонента. Нет MDX, raw HTML и произвольного JS. |
| Проверки | Vitest, Fastify injection, Playwright, ESLint, TypeScript | Unit для правил, integration на настоящей SQLite, E2E для пользовательского цикла. |
| Доставка | npm lockfile, Windows dev, production build, будущий Docker Debian-based image | Не требовать Docker для разработки. Runtime отдельно проверить на Windows и Linux. |

Node.js 24 указан в официальной таблице как LTS. Здесь он выбран как baseline, а не как утверждение о самой новой версии. [Node.js releases](https://nodejs.org/en/about/previous-releases).

Fastify 5 требует Node.js 20+; его LTS policy связывает поддержку с поддерживаемыми Node.js release lines. Это документальное основание выбора, но не результат установки в этом workspace. [Migration guide](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/), [LTS policy](https://fastify.dev/docs/latest/Reference/LTS/).

Первоначальный кандидат `better-sqlite3` требует поддерживаемый Node.js и описывает prebuilt binaries для основных платформ. Initial smoke прошёл, но clean `npm ci` на этой Windows попытался выполнить `node-gyp rebuild` и завершился из-за отсутствия Visual Studio. Финальный S01 использует встроенный `node:sqlite`; SQLite version 3.53.1 проверена runtime probe. [Исходный driver README](https://github.com/WiseLibs/better-sqlite3#installation).

Zod поддерживает генерацию JSON Schema. Wire contracts используют только представимые JSON-типы, без transforms, `Date`, функций и скрытой coercion. Ссылочные и authority-проверки документируются рядом со схемой, поскольку JSON Schema не описывает состояние базы. [Zod JSON Schema](https://zod.dev/json-schema).

Официальные страницы просмотрены при анализе 2 декабря 2026 года. В Node.js 24.18.0 `node:sqlite` имеет статус Release Candidate, Stability 1.2. Driver изолирован в `Store`; upgrade runtime требует повторной проверки transactions и persistence. Эта цена принята ради clean Windows setup без внешнего C++ toolchain. [Документация именно Node.js 24.18.0](https://github.com/nodejs/node/blob/v24.18.0/doc/api/sqlite.md).

## 3. Модули и границы

Предлагается один npm package, один lockfile и следующие каталоги. Это план структуры, а не уже существующие файлы.

```text
src/client/                 UI, routes, forms, safe content renderer
src/server/http/            routes, access, limits, error mapping
src/server/learning/        answers, tasks, active lesson, projects, assessments
src/server/mentor/          export, validate, preview, atomic apply, receipts
src/server/content/         revisions, seed installation, file publication
src/server/storage/         connection, SQL repositories, migrations, backup
src/shared/                 Zod contracts, domain types, authority rules
content/seed/               immutable versioned seed release
tests/fixtures/             clearly fictional contract and migration cases
docs/                      decisions and operating instructions
```

HTTP handlers разбирают вход, вызывают domain command и возвращают результат. UI не вычисляет права mentor operations. Transaction owner находится в command/service, а не внутри каждого repository. Межмодульные вызовы обычные in-process функции; DI container, plugin framework и broker не нужны.

На старте database migrations выполняются до открытия write endpoints. Второй экземпляр сервера с тем же data directory должен завершаться с понятной ошибкой. SQLite locking дополняет это ограничение, но не заменяет проверку экземпляра.

## 4. Один источник истины для контента

`content/seed` представляет поставляемый релиз исходного контента. Он используется для первой установки и как кандидат обновления. Рабочие `LessonRevision`, glossary и links живут в SQLite вместе с пользовательским state. Произвольные правки seed не подменяют runtime.

### Реализованное исключение для S01 refinement

При старте `content-refinement.ts` допускает только переход от закреплённого hash revision 1, 2, 3 или 4 к закреплённому hash revision 5 (ADR-25). Проверяются schema, ID урока, сохранение всех learner keys/kinds, разрешённые для этой базы новые поля (одно для revisions 1–3, ни одного для revision 4), типы уцелевших block IDs и glossary references. В одной `BEGIN IMMEDIATE` transaction прежний документ добавляется в `lesson_content_history`, текущий заменяется с проверкой исходного hash, а новое поле создаётся пустым. Ошибка откатывает все три операции. Неизвестная база или изменённый пакет остаются без замены, с предупреждением в UI.

Исправление не выполняет UPDATE/INSERT learner values, receipts или resume. Сохранённые ответы сохраняют прежний `content_revision`; только последующее действие пользователя записывает новую revision. Старый idempotency receipt возвращается без изменения формата. Архив пока не имеет UI просмотра. Это ограниченное release correction, разрешённое текущим запросом, а не публикация любых seed edits.

`glossary_entries` содержит проверенные JSON definitions, по одному stable term ID. Каталог устанавливается только в пустую таблицу; дальнейшие seed edits не заменяют runtime. Урок `lesson-s01/2` хранит `termIds`, а общий React component использует тот же каталог для inline definitions и списка. Raw HTML, scripts и внешние изображения по-прежнему не исполняются. Правила авторинга: [Content Design Guidelines](../product/content-guidelines.md).

### Планируемый общий publication workflow

Процесс authoring следующий.

1. Экспортировать выбранную runtime revision в JSON/Markdown с `lessonId`, `baseContentRevisionId`, `schemaVersion` и hash.
2. Codex меняет только эти authoring files в разрешённой папке. Внешние проекты остаются вне этого процесса.
3. Приложение или локальная CLI-команда читает пакет как данные, проверяет schema, IDs, ссылки, лимиты и authority.
4. Preview показывает diff, изменённые задания и связанные сохранённые результаты.
5. Publication повторно проверяет базовую revision и одной транзакцией добавляет immutable revision, обновляет указатель и журнал.

В будущем workflow ни file watcher, ни перезапуск, ни обновление seed не публикуют произвольные изменения. CLI использует тот же domain command; если сервер запущен, вызывает его localhost API вместо второго прямого writer. Указанное выше S01 correction является отдельным ограниченным исключением.

Одинаковый block/exercise ID означает ту же учебную сущность. Изменение смысла требует нового ID. Старые revisions остаются в базе; ответы хранят ссылку на формулировку, которую пользователь видел. Даже пропавшее из нового содержания задание остаётся доступным в истории. Подробнее: [domain model](domain-model.md).

Для MVP достаточно декларативных diagram blocks из nodes/edges или простых схем. Новые бинарные вложения и remote images не принимаются. Это сохраняет backup самодостаточным без отдельного object storage.

## 5. Хранение и конкурентные изменения

Настройки среды: `LAB_DATA_DIR`, `LAB_HOST` (default `127.0.0.1`), `LAB_PORT` (предлагается `4317`), `LAB_PUBLIC_ORIGIN` и явный `LAB_ACCESS_MODE`. В data directory находятся `lab.sqlite`, backups и временные файлы операции восстановления. Код и данные разделены. Production требует явного постоянного directory; database и secrets не входят в Git.

SQLite настройки: `foreign_keys=ON`, WAL, `synchronous=FULL`, ограниченный `busy_timeout`. Все значения проверяются при открытии соединения. Запросы параметризованы. Миграции нумеруются, имеют checksum и запись в `schema_migrations`; неизвестная более новая версия базы блокирует запись.

WAL database должна лежать на локальном диске сервера, а не на SMB/NFS share; клиенты работают через HTTP. SQLite прямо описывает ограничение WAL для network filesystem. [SQLite WAL](https://www.sqlite.org/wal.html).

Есть три независимых механизма версий.

- `contextRevision`: монотонный счётчик значимых учебных изменений. Ответ, task status, evidence, project summary, content publication и принятие assessment увеличивают его. Он используется как `baseRevision` mentor exchange.
- `rowVersion`: версия изменяемой записи для autosave и защиты от конкурирующих вкладок.
- `contentRevisionId`: immutable версия урока; ссылки из ответов и evidence позволяют восстановить старую формулировку.

Позиция чтения, тема, открытие экранов, создание export request и технический лог не увеличивают `contextRevision`. Выбор capacity сохраняется как настройка сессии и входит в snapshot следующего запроса; его изменение после экспорта делает старый запрос устаревшим. Pending proposals не поднимают уровень; их регистрация вместе с импортом всё же меняет учебный контекст.

Autosave отправляет ожидаемую `rowVersion` и idempotent mutation ID. Предлагаемый debounce 500 мс; blur/navigation запускают flush. Сервер возвращает новую версию. При конфликте выдаёт `409`, не перетирает текст и не выбирает победителя по времени. Интерфейс держит черновик, показывает обе версии и предлагает явное сохранение выбранного результата. Отсутствие server acknowledgement не считается сохранением.

Сохранённые ответы получают append-only versions для просмотра истории, а текущая запись указывает на последнюю. Это ограниченная история редактирования, а не event-sourced архитектура.

## 6. API и транзакционные границы

Предлагаемые API families покрывают команды пользователя, а не CRUD для всех SQL tables.

| API | Семантика |
| --- | --- |
| `GET /api/today`, `/api/lessons/:id` | Актуальное действие, конкретный content revision и learner state. |
| `PUT /api/answers/:blockId`, `/api/tasks/:exerciseId` | Optimistic save с `rowVersion` и mutation ID; task status доступен только learner commands. |
| `POST /api/learning/start`, `/api/learning/pause` | Смена единственного active lesson с сохранением прежнего state. |
| `GET/POST /api/projects`, `/api/evidence` | Заметки, evidence, связи и provenance. Path хранится как строка, не открывается сервером. |
| `GET /api/competencies`, `POST /api/assessments/self` | Карта, основания и отдельная самооценка. |
| `POST /api/mentor/requests` | Финальный отфильтрованный snapshot и схема ответа, без изменения траектории. |
| `POST /api/mentor/preview`, `/api/mentor/apply` | Повторная server validation и atomic import. |
| `POST /api/proposals/:id/accept` или `/reject` | Одно конкретное существенное действие, с актуальными preconditions. |
| `POST /api/content/preview`, `/api/content/publish` | Безопасный authoring import через те же content rules. |
| `POST /api/backups` | Consistent snapshot; restore выполняется в maintenance workflow. |

Смена active lesson атомарно обновляет старый и новый statuses. Mentor import атомарно пишет reply, routine changes, pending proposals, receipt и одну новую context revision. Confirmation атомарно пишет решение, assessment/project change и историю. Отказ не меняет прежний confirmed state.

Preview не резервирует revision. Apply повторяет все проверки внутри `BEGIN IMMEDIATE`, включая stale check, уникальность receipt и references. Транзакция не содержит network/file I/O и `await`. S01 adapter явно выполняет BEGIN/COMMIT/ROLLBACK вокруг synchronous operation; этот же принцип сохраняется для будущего Sync import.

Сначала проверяются повторный `responseId` и hash. Точный retry после уже совершённого commit возвращает receipt даже при выросшей revision. Другой payload с тем же ID получает конфликт. Затем для нового ответа проверяется `baseRevision`. Это сохраняет idempotency при потере HTTP response.

## 7. Mentor boundary и безопасность

Полный контракт: [mentor exchange](domain-model.md#mentor-exchange). В MVP сервер не отправляет context в ChatGPT или куда-либо ещё. Пользователь копирует или скачивает подготовленный пакет и возвращает JSON. Открытие resource link является его действием.

Imported content считается недоверенным независимо от автора. Markdown renderer не допускает raw HTML, scripts, iframes, remote images и опасные URL schemes. Code blocks не исполняются; diagrams имеют закрытую декларативную схему. JSON Schema от наставника не компилируется и не исполняется; принимаются только собственные схемы приложения.

Для первого slice уже нужны Host allowlist, same-origin mutations, JSON-only body, request limits и проверка CSRF. Нельзя считать loopback защитой от запросов вредоносной страницы. CORS по умолчанию закрыт; unsafe методы требуют точный допустимый `Origin` и CSRF token. Reverse proxy headers доверяются только при явной конфигурации.

Стартовые предлагаемые лимиты: 2 MiB на mentor JSON, 100 operations, 256 KiB на отдельный Markdown string; API отдаёт понятный `413`. Это defaults, а не образовательные ограничения. Authoring/restore имеют отдельные лимиты, проверяют общий распакованный размер, число файлов, symlinks и path traversal. Операции импорта не содержат shell commands, SQL или произвольные file paths.

Логи содержат operation/request IDs, status и код ошибки. Тексты ответов, полный context, cookies и secrets не пишутся в технический лог. Пользовательская история exchange хранится в database и попадает в backup.

## 8. Loopback, LAN и cloud-ready

Default mode `loopback` не открывает сетевой доступ. Для LAN предлагается режим `single-user`: password hash в secret configuration (`LAB_PASSWORD_HASH`), server session и HttpOnly/SameSite cookie. Hash создаётся отдельной локальной setup-командой; plain-text пароль не пишется в log/database. Sessions хранятся в памяти процесса, поэтому restart требует нового входа и backup не переносит доступ. Это один пользователь без регистрации, ролей и аккаунтной подсистемы. Сетевой режим без access control должен отказываться запускаться.

Для частного удалённого доступа предпочтителен Tailscale Serve или HTTPS reverse proxy. Приложение остаётся на loopback; доступ ограничивается private tailnet/ACL или proxy control. Если используется прямой LAN bind, документация ограничивает Windows Firewall private profile, конкретной сетью/устройствами и требует защищённый transport для пароля. Router port forwarding и публичные unauthenticated write endpoints не входят в сценарий.

В будущем тот же production process можно разместить на single VPS с persistent local disk, HTTPS и access control. SQLite остаётся допустимым вариантом. Горизонтальные replicas, serverless ephemeral disk и PostgreSQL не нужны до появления соответствующей нагрузки или нового требования.

## 9. Backup, migrations и restore

Будущий backup создаётся через поддерживаемый driver backup API, а не копированием открытого `.sqlite` без WAL. Для `node:sqlite` конкретная обвязка проверяется в S10. SQLite описывает Online Backup API как способ получить consistent snapshot. [SQLite backup](https://www.sqlite.org/backup.html).

Предлагаемый формат archive: `manifest.json`, `lab.sqlite`, checksums. Runtime content, glossary, learner state, requests, receipts и audit находятся в этой базе. Manifest содержит backup format version, DB migration version, content/protocol versions, app version и revision, прочитанную из snapshot. Credentials, sessions и временные preview tokens в переносимый backup не входят.

Во время backup короткий maintenance gate останавливает новые записи, дожидается начатых, выполняет backup вне SQL transaction и проверяет snapshot. Экспорт manifest идёт из snapshot, затем gate снимается в `finally`. UI показывает, что запись временно недоступна, и удерживает черновики. При большом времени операции можно улучшить механизм позже, не ослабляя согласованность.

Restore доступен как отдельный локальный maintenance workflow: проверить archive в staging, checksum, schema compatibility, `integrity_check`, foreign keys и domain references; показать состав и запросить явное подтверждение замены. Поддерживаемые migrations сначала выполняются на staging copy, после чего integrity checks повторяются. До замены сервер останавливает writers, создаёт backup текущего состояния и закрывает database. Затем заменяет её проверенной копией и открывает снова. Ошибка возвращает прежнюю базу. На Windows замена производится только после закрытия handles.

После restore создаётся новый `instanceEpoch`; browser sessions и preview tokens сбрасываются. Старые exchange requests остаются в истории, но становятся недействительными для нового импорта. Это предотвращает применение старого ответа к восстановленной database с совпавшим счётчиком revision. Содержимое переносимого backup не меняется задним числом.

Fresh-instance drill обязателен: восстановить урок, ответ, task status, evidence, content revision и историю. Backup не включает содержимое внешних URL/локальных путей и не обещает восстановить внешние проекты.

## 10. Эксплуатация и проверка

README текущего S01 объясняет install, dev, production, env и verification. Инструкции Docker, private network, content editing, mentor exchange и automatic backup/restore появятся с соответствующими slices. Production Fastify раздаёт собранный UI; Vite нужен для dev/build. Будущий Docker запускается non-root с persistent mount; dependencies устанавливаются под target Linux, а Windows `node_modules` в образ не копируются.

Команды S01 уже определены в `package.json`: `npm ci`, `npm run dev`, `npm run build`, `npm start`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:e2e`. Настройки запуска и ограничения описаны в [README](../../README.md); фактические результаты refinement находятся в [отчёте](../history/s01/s01-refinement.md).

Проверки распределены по [vertical slices](../planning/implementation-plan.md). S01 проверяет clean Windows install, restart и отсутствие потери ответов при конкурентных изменениях. Linux compatibility, restore handles и private-network clipboard остаются будущими проверками. Для clipboard предусмотрены selectable text и download fallback.
