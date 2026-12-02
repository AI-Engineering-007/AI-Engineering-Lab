# S01: реализация и фактическая проверка

Дата: 2 декабря 2026 года. Этот документ сохраняет результаты первоначальной реализации S01. После предварительной пользовательской оценки выполнен отдельный [UX & Content Refinement](s01-refinement.md); актуальные результаты и screenshots описаны там. Полная образовательная приёмка ещё не завершена. S02–S10 не реализованы.

## Что реализовано

Today показывает реальный active recovery lesson, provisional context HetmanInvest, ближайшее незавершённое задание в заданном порядке и заметку о точке остановки. Статусы берутся из SQLite; отсутствующие достижения и evidence не создаются.

Learning Workspace содержит девять свободно доступных разделов. В уроке есть objective и career relevance, mental model, substantive core concepts, source comparison, явно гипотетический engineering example с trade-offs, восемь glossary terms с English examples/expansions, два проверенных необязательных resource links, три practice exercises, knowledge/interview answers, reflection и evidence notes. Основную концепцию можно понять без внешнего чтения и копирования промпта.

Learner answers, notes, reflection, evidence notes, task states и stop note хранятся в SQLite. Installed content не перезаписывается seed при старте. Saves используют row version, mutation ID, history и transaction. Очередь autosave сохраняет новый текст, появившийся во время предыдущего запроса. При ошибке доступны retry/copy/download; при конфликте показываются серверный текст и собственный draft. Reading position хранится как section и относительная точка в ней.

Интерфейс использует light/dark themes, responsive layout, semantic controls, keyboard glossary, mobile menu/section select, focus states и skip link. В навигации только работающие Today и текущий урок. Ask Mentor и Sync Learning State разделены в документах; кнопки этих будущих workflows не добавлены.

Созданы Git repository (`main`), `AGENTS.md`, README, lockfile, build/test commands. Никаких push/deploy и изменений внешних project repositories не выполнялось.

## Среда и команды

Windows x64, Node.js 24.18.0, npm 11.16.0, встроенная SQLite 3.53.1. Playwright 1.65.2 использовал headless Microsoft Edge с отдельным временным profile. Tests запускали production entry `dist/server/index.js` на свободных loopback ports с отдельными временными data directories.

| Проверка | Фактический результат |
| --- | --- |
| `npm ci` с финальным lockfile | Успех: 330 packages установлены; audit сообщил 0 vulnerabilities. C++ Build Tools не потребовались. |
| `npm run typecheck` | Успех для client, server и tests. |
| `npm run lint` | Успех, 0 errors/warnings. |
| `npm test` | 4 test files, 23 tests passed. |
| `npm run build` | Успех, production client и server собраны. |
| `npm run test:e2e` | 7 tests passed, итоговый прогон 21.5 s. |
| `npm run dev`, после clean install | Сервер запущен, UI/real bootstrap доступны на `http://127.0.0.1:4317`. После smoke server остановлен. |
| GET страницы dev / bootstrap | HTTP 200; настоящий Brownfield Context Recovery из installed database. |
| GET `/.local-data/lab.sqlite` в dev | HTTP 403, database напрямую не отдаётся. |
| Запуск с `LAB_HOST=0.0.0.0` | Отказ, exit code 1, сервер не открывает LAN access. |
| Git ignore | `.local-data/`, `.test-data/`, `.env` исключены. |
| Read-only reference и spec | SHA-256 исходных файлов остались прежними, см. ниже. |

Sandbox блокировал test/build subprocesses с `spawn EPERM`. Соответствующие команды повторены с разрешённым запуском вне sandbox. Это ограничение среды не выдано за failure приложения и не скрывает пропущенные tests.

## Acceptance criteria S01

| Критерий | Доказательство | Статус |
| --- | --- | --- |
| Windows install и dev запуск без Docker | Clean npm ci, driver probe, повторный dev smoke; README содержит команды. | Проверен. |
| Production build работает отдельно от Vite | Build и browser fixtures запускают compiled server со static production client. | Проверен. |
| Seed не придумывает progress | Integration проверяет первый `in_progress`, остальные `not_started`, пустые text entries и неизвестную position. Actual data directory также содержит 0 непустых learner text entries. | Проверен. |
| Полезный урок и свободное чтение | E2E открывает objective, glossary и будущий assessment section до completion. Self-contained theory и явная граница гипотетического примера просмотрены при подготовке. | Реализован и технически проверен; учебную полезность оценивает пользователь. |
| Answers, task states, notes и resume переживают reload/restart | Store integration и E2E с restart настоящего server process, затем reload и Browser Back. | Проверен. |
| Видимый save state и recovery при failure | E2E прерывает `/api/values`, проверяет сохранение draft при navigation, настоящий download и успешный retry. | Проверен. |
| Две вкладки не перетирают ответ молча | E2E получает conflict, сохраняет local draft, показывает server value и явно принимает выбранную версию. | Проверен. |
| Idempotency и atomic save/history | Integration возвращает прежний receipt при retry и откатывает learner update, когда trigger вызывает failure записи history. | Проверен. |
| Редактирование во время запроса не теряется | Client queue tests проверяют последовательные acknowledgements и retry исходного mutation ID с последующим сохранением нового текста. | Проверен. |
| Loopback, Host/Origin/CSRF, JSON и limits | API tests, non-loopback CLI rejection, 400/403/413/415 negative cases. | Проверен. |
| User markup не исполняется | E2E сохраняет HTML/script как textarea value, reload сохраняет текст, глобальный test marker не появляется. Raw HTML в Markdown отключён renderer configuration. | Проверен для learner text; arbitrary content import в S01 отсутствует. |
| Responsive и accessibility | Reflow 320/390/768/1440 px, keyboard glossary/menu/skip link, theme controls; axe scans Today light/dark и Workspace light без violations в выбранных WCAG A/AA tags. | Проверен в Edge automation; это не полный accessibility certification. |

## Что обнаружили и исправили проверки

Первоначальный clean install с better-sqlite3 требовал Visual Studio C++ Build Tools. Driver заменён встроенным `node:sqlite`; затем clean install и все проверки повторены. Исходная успешная driver probe не выдаётся за доказательство clean installation.

Первый browser прогон выявил bug blur/autosave: recovery button исчезала перед click. Blur теперь сохраняет только dirty field, error recovery не уничтожается повторным автоматическим запросом. Download/retry test после исправления проходит.

Keyboard test сначала действовал до готовности данных. После корректного ожидания и полноценного перехода по skip link проверены focus и сохранение lesson route. Последний полный browser suite прошёл целиком. Ранние неуспешные прогоны не считаются passed.

## Решения, принятые при реализации

- Использован `node:sqlite` вместо внешнего native addon ради воспроизводимой Windows установки. В Node.js 24.18.0 API имеет статус Release Candidate, Stability 1.2; driver изолирован в storage adapter. См. [ADR-20](../../architecture/decisions.md#adr-20-встроенный-sqlite-driver-вместо-внешнего-native-addon).
- Добавлены только installed lessons, learner values/history, resume positions и migration metadata. Полный domain model не создавался заранее.
- Для двух экранов применены hash navigation, CSS tokens и semantic native controls; отдельный router, Tailwind pipeline и UI platform не понадобились.
- Dev подключает Vite middleware и WebSocket к Fastify, поэтому клиент использует один origin и относительные API URLs. Vite не обслуживает database/secrets и не следит за test reports/data directories; browser console forwarding отключён.
- Data directory по умолчанию `.local-data/`, можно вынести через `LAB_DATA_DIR`. Один server lock защищает directory от двух экземпляров.
- Legacy HTML сохранён как source reference. Его educational structure использована, migration subsystem не создан. Browser storage не читался.

## Screenshots запущенного приложения

- [Today desktop](screenshots/s01-today-desktop.png).
- [Learning Workspace desktop](screenshots/s01-workspace-desktop.png).
- [Today mobile](screenshots/s01-today-mobile.png).
- [Learning Workspace mobile](screenshots/s01-workspace-mobile.png).
- [Today dark](screenshots/s01-today-dark.png).

Это реальные screenshots из финального Playwright прогона. Browser host для встроенного preview был недоступен; screenshots получены из изолированного test browser, без пользовательского profile.

## Ограничения

- Учебная полезность материала, желаемая плотность и субъективная удобность ещё требуют личной оценки. Tests не заменяют эту оценку.
- `node:sqlite` имеет Release Candidate API; baseline ограничен Node.js 24. Upgrade Node должен проходить regression suite. Сам SQLite file format не заменялся собственным форматом.
- Неподтверждённый сервером draft остаётся в памяти вкладки. При уходе есть browser warning и download; crash/принудительное закрытие вкладки может потерять pending текст. Offline sync не реализован.
- Resume приблизительный, по section/ratio. Положение caret, раскрытые details и пользовательская высота textarea не восстанавливаются.
- Linux, Docker, LAN/Tailscale, физический телефон, Safari/Firefox и ручной screen reader проход не проверялись. Они не объявляются passed.
- Formal evidence linking/assessment, Ask Mentor, Sync Learning State, capacity adaptation, content publication и automatic backup/restore относятся к S02–S10 и отсутствуют.
- Старые browser records неизвестны. В HTML нет inline progress, поэтому фактические ответы/достижения не перенесены.

## Целостность исходников

`agentic-engineering-lab-spec.md`: `015BEA9B83F40172516600D705BCD4A820826C071C3561615C100678208AFD04`.

`agentic-engineering-lab-v1.1.html`: `987899A6E814CC933F0B94EE4D126711837B783C7C23C9D72406604643946194`.

Оба файла сохранены без изменений. Внешние learning project repositories не исследовались и не менялись.

## Ручная приёмка для learner

1. Выполни команды из [README](../../../README.md#установка-и-запуск) и открой Today.
2. Прочитай mental model и пример без перехода к внешним источникам. Оцени, можешь ли теперь объяснить, что сводка агента доказывает и чего ещё не доказывает.
3. Напиши interview answer, добавь заметку, дождись saved status. Прокрути к выбранному разделу, reload и restart server должны сохранить результат и resume.
4. В двух вкладках измени один ответ; проверь conflict review. Не отмечай реальные задания завершёнными только ради теста, если нет соответствующего результата.
5. Проверь mobile layout и keyboard flow. Оцени, понятно ли ближайшее действие и достаточно ли практических объяснений.

Работа остановлена на S01. Дальнейшие slices требуют отдельного одобрения после этой оценки.
