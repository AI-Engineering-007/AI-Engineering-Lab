# Agentic Software Engineering Lab

Лаборатория открывает урок Brownfield Context Recovery, сохраняет учебную работу и поддерживает ручной обмен с наставником в ChatGPT. Учебные данные хранятся в SQLite на этом компьютере. Приложение рассчитано на одного пользователя и слушает только `127.0.0.1`.

[Оглавление документации](docs/README.md) разделяет действующие product/architecture документы, implementation plan и историю этапов.

## Установка и запуск

Проверенная среда: Windows, Node.js 24.18.0, npm 11.16.0. Нужна поддерживаемая Node.js 24 версии не ниже 24.18.0. Dependencies закреплены в `package-lock.json`; build script разрешён только для конкретной версии esbuild. SQLite driver встроен в Node.js (`node:sqlite`); отдельный C++ toolchain не нужен.

Из корня repository:

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Открой [локальную лабораторию](http://127.0.0.1:4317). Используй именно `127.0.0.1`, а не `localhost`: Host/Origin проверяются точно. Dev server обслуживает UI и API с одного origin и обновляет интерфейс при изменении source files. Docker и external API key не нужны.

Остановить сервер можно через `Ctrl+C` в его terminal. Перед следующим запуском дождись завершения процесса. Два экземпляра с одним data directory не запускаются одновременно.

Для production build:

```powershell
npm run build
npm start
```

Перед запуском production останови dev server. URL остаётся тем же. В production Vite dev middleware не запускается; Fastify раздаёт `dist/client` и API. Публичный deployment в этом slice не настраивается.

## Настройки и данные

`.env` используется в обоих режимах. Пример настроек:

```dotenv
LAB_HOST=127.0.0.1
LAB_PORT=4317
LAB_DATA_DIR=H:/LearningData/AgenticLab
```

`LAB_DATA_DIR` может быть абсолютным directory вне source checkout. Если его нет, используется `.local-data/` в корне repository. Относительные paths вычисляются от рабочей директории; запускай команды из корня. Port допускается от 1024 до 65535. Non-loopback bind запрещён в S01. Не используй reverse proxy или port forwarding, чтобы открыть этот slice в сеть: network access/auth относятся к будущему scope.

Database, WAL files, `server.lock`, `.env`, test data и build output исключены из Git. Browser localStorage хранит выбранную тему и свёрнутое состояние desktop menu; answers и progress от него не зависят. Не удаляй data directory при обновлении кода.

При старте выполняются migrations с checksum, content/schema validation и SQLite integrity checks. Произвольное изменение seed JSON не перезаписывает installed lesson. Для текущего S01 refinement предусмотрено одно проверенное исправление известных revisions до `brownfield-context-recovery-3`: прежний документ архивируется, а answers, task states, notes, save history и resume не переписываются. Если установленный текст отличается от известной базы, приложение сохраняет его и показывает предупреждение. Полный Content Publication subsystem пока не реализован.

Чтобы увидеть исправление в существующей установке, перезапусти приложение с прежним `LAB_DATA_DIR` и обнови страницу. Не удаляй базу. Glossary также хранится в SQLite; seed-каталог устанавливается один раз и не заменяет runtime definitions при каждом запуске.

Если процесс аварийно завершился, следующий запуск удаляет только его известный stale lock после проверки, что owner PID больше не существует. Если PID занят или lock некорректен, запуск прекращается. Проверяй, что прежний процесс остановлен, прежде чем вручную вмешиваться в lock.

Автоматический backup/restore ещё не реализован. Для ручной страховочной копии сначала полностью останови приложение, затем скопируй весь data directory в отдельное место. Не копируй один открытый `.sqlite`, игнорируя WAL. Приложение не хранит копии внешних файлов, на которые указывают заметки.

## Что работает

- Today разделяет компетенцию Context Engineering и тему Brownfield Context Recovery. Учебная цель и ближайшее действие находятся в основной карточке; предварительный контекст HetmanInvest раскрывается ниже по запросу.
- Learning Workspace содержит self-contained theory, mental model, source comparison, гипотетический engineering example, vocabulary, проверенные resource links, три practice exercises, knowledge/interview answers, reflection и evidence notes.
- Все секции доступны сразу. Списки, таблицы и выделенные выводы помогают изучению и повторению. Подчёркнутые термины открывают общий glossary по hover, click, tap и с клавиатуры; определения содержат расшифровки аббревиатур, русское объяснение и English example. Resource links необязательны для понимания основы.
- Answers, notes, reflection, evidence notes и task states сохраняются после 500 мс паузы и при уходе из изменённого текстового поля. `Ctrl+S` / `Cmd+S` отправляет ожидающие записи.
- «Сохранено локально» появляется после server acknowledgement. Есть состояния ошибки, retry, copy/download черновика и разрешение конфликта двух вкладок.
- Reading position сохраняет section и относительную точку внутри неё после 400 мс паузы прокрутки. Она восстанавливается после reload/restart.
- Light/dark themes, responsive layout, mobile menu/section select, focus states и skip link доступны с первой версии.
- На desktop кнопка в верхней панели сворачивает боковое меню до иконок и разворачивает его обратно. Выбор сохраняется в этом браузере; mobile использует отдельное раскрываемое меню с полными подписями.

## Обмен с наставником

- **Спросить наставника.** Открой форму в уроке или под учебным блоком, задай вопрос и подготовь промпт. Скопируй его в ChatGPT. Обычный текст или Markdown ответа можно сохранить в истории этого урока или блока.
- **Синхронизация обучения.** Выбери урок или блок, просмотри учебный контекст и скопируй пакет либо скачай готовый промпт. Отдельно доступны JSON контекста и схема ответа. Вставь ответ или открой JSON-файл, просмотри предложения и нажми «Применить предложения». История хранит экспорт и квитанцию. Если наставник предложил следующее действие, оно появится на экране «Сегодня».
- Личные записи и сводка проекта включаются по выбору. Приложение сохраняет именно отфильтрованный контекст. Сверь промпт перед переносом в чат, особенно если добавил подробности в сам вопрос.
- Если после экспорта изменились учебные данные, подготовь свежий пакет. Текст устаревшего ответа можно отдельно сохранить в истории. Повтор принятого JSON показывает ту же квитанцию.

Fresh state соответствует разделу 12 specification: recovery lesson активен, получение сводки уже `in_progress`, реальная сводка/evidence ещё не предоставлены. Остальные практические задачи не начаты, собственные поля пусты. Problem Framing остаётся paused без придуманных материалов. Отметка задания не присваивает уровень компетенции.

`agentic-engineering-lab-v1.1.html` сохранён как read-only reference. Найдено 20 уроков, но embedded learner progress отсутствует; browser storage не исследовался. Подробнее: [reference review](docs/history/discovery/reference-review.md).

## Проверки

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

`npm run test:e2e` требует уже собранного production app. На Windows tests используют установленный Microsoft Edge с отдельным временным browser profile. На другой OS нужен Playwright Chromium:

```sh
npx playwright install chromium
```

На Windows без Edge можно изменить `channel` в `playwright.config.ts` и использовать установленный Playwright Chromium. Обычный пользовательский browser profile tests не открывают. Test servers используют свободные loopback ports и уникальные directories внутри `.test-data/`; их записи не попадают в `.local-data/`. Cleanup проверяет, что удаляется именно test directory.

`npm run verify` последовательно запускает полный набор. HTML report находится в `playwright-report/`, traces при ошибках в `test-results/`. Screenshots сценария сохраняются в `docs/history/s01/screenshots/`; это реальные captures запущенного приложения с пустыми либо явно тестовыми данными, а не mock screens.

Результаты S02, снимки интерфейса и сценарий учебной сессии M1 описаны в [отчёте S02](docs/history/s02/s02-verification.md). Историю S01 и правила подготовки материалов можно найти в [оглавлении документации](docs/README.md).

## Security boundary

Сервер слушает loopback. Запросы записи проверяют Host/Origin, CSRF, JSON и лимиты размера. Сохранение учебной записи использует версию строки, идентификатор изменения и SQLite-транзакцию с историей. Приложение не обращается к ChatGPT и внешним репозиториям.

Markdown отображается с отключённым raw HTML и опасными URL schemes. Examples не исполняются; user text остаётся текстом. Production использует строгую CSP без inline scripts. Vite dev mode разрешает необходимый для HMR inline runtime, но закрывает `.env`, database/test directories и Git metadata от file serving.

## Границы S02

Sync поддерживает `feedback.add` и одну рекомендацию по текущему уроку. Оценка компетенций, публикация уроков, смена проекта, настройка нагрузки, сетевой доступ и автоматический backup/restore относятся к последующим slices. Материалы проверки пока хранятся как учебные записи.

## Короткая ручная приёмка

1. Открой Today и проверь, что контекст не приписывает тебе созданный recovery report.
2. Открой урок. Прочитай mental model и гипотетический пример без внешних ссылок; проверь, помогают ли они принять инженерное решение.
3. Перейди сразу к interview question, напиши свой ответ и дождись «Сохранено локально».
4. Добавь заметку и точку остановки, измени статус одного задания только если он соответствует реальной работе. Reload и restart должны сохранить записи.
5. Открой этот ответ в двух вкладках. Измени его сначала в одной, затем в другой и проверь явный conflict review.
6. Проверь чтение на узком экране и с клавиатуры. Оцени, достаточно ли теории и понятно ли ближайшее действие.

Проверка с реальным ответом наставника описана в [сценарии M1](docs/history/s02/s02-verification.md#сессия-m1).
