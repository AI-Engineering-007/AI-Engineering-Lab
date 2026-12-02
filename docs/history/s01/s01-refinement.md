# S01 UX & Content Refinement

2 декабря 2026 года. Refinement выполнен в пределах Today и Core Learning Workspace. Предварительная пользовательская оценка проведена; полная образовательная приёмка урока остаётся открытой. S02 не реализован.

## Что изменилось

| Область | Результат |
| --- | --- |
| Today | Отдельная большая project card убрана. Компетенция Context Engineering отделена от темы Brownfield Context Recovery. Учебная цель, ближайшее действие, ожидаемый результат и CTA находятся в основной карточке. Предварительный контекст HetmanInvest раскрывается компактной строкой ниже, включая mobile. Повторяющий контекст в sidebar убран. |
| Весь урок | Перечисления стали списками, процедуры пронумерованы, сравнения оформлены таблицами. Выводы, ограничения и условный пример выделены callouts. Сохранены объяснения, примеры, практика, editable answers, reflection и материалы проверки. Четыре вопроса явно представлены нумерованным списком. |
| Терминология | Общий каталог содержит 17 профессиональных терминов. Inline component и список glossary используют одни definitions из SQLite. Есть расшифровки SDD, LLM, CSV и API, русские объяснения, English examples и ограничения. Определение открывается по hover, focus, click, tap, Enter/Space; закрывается по Escape, кнопке или внешнему click. |
| Язык интерфейса | Обычные англицизмы заменены русскими формулировками: кабинет инвестора, границы налоговой функции, наблюдения, источники, препятствия. Названия технологий, профессиональные понятия и interview question на английском сохранены. Learner text не редактировался. |
| Документация | Добавлены [Content Design Guidelines](../../product/content-guidelines.md), ссылка в [AGENTS.md](../../../AGENTS.md), уточнения UX, architecture, domain model, implementation plan, decisions, product review и README. |

Сохранены существующий visual design, светлая и тёмная темы, свободное чтение разделов и loopback security. Новых разделов продукта, endpoints, mentor workflows или изменений внешних repositories нет. Гипотетический сервис отчётов явно отделён от фактического состояния HetmanInvest.

## Existing installation и целостность данных

Текущий installed lesson: `brownfield-context-recovery-3`, schema `lesson-s01/2`. SHA-256 нормализованного JSON: `899939ef0a8905c04ddafeb6284db2548dcc843c56a6913d2d416599ec783b09`.

Добавлены только `glossary_entries` для единого каталога и `lesson_content_history` для прежних документов. При старте допускается один проверенный переход от известной исходной revision 1 либо известной промежуточной revision 2 к revision 3. Архивирование и замена выполняются одной transaction. Неизвестный или изменённый runtime content сохраняется с предупреждением, произвольные seed edits не публикуются.

Исправление не пишет в learner values, save history или resume. IDs разделов, блоков, полей и заданий сохранены; цель и образовательный смысл заданий не заменены. Существующие revision links и idempotency receipts остаются прежними. Последующее сохранение пользователем связывает новую запись с текущей revision.

Read-only проверка рабочей `.local-data` подтвердила revision 3, правильный hash и отсутствие ошибки кодировки. Хеши learner values и save history совпали с исходными снимками, полученными до refinement; личные тексты в отчёт не выгружались. Reading position в работающей сессии менялась, поэтому её live hash не выдаётся за неизменный. Код исправления её не восстанавливает и не переписывает; точное сохранение resume при переходе отдельно проверено на изолированной базе с существующими данными.

### Обнаруженные и исправленные ошибки

Первый одноразовый скрипт редактирования прошёл через PowerShell pipe с неподходящей кодировкой. Кириллица превратилась в `?`, и dev restart успел установить этот промежуточный текст как revision 2. Проверка содержимого обнаружила ошибку. Контент заново сформирован через UTF-8-файл; отдельный проверенный переход восстановил revision 3 без learner writes. Прежние documents сохранены в архиве. Добавлены тест восстановления с повреждённой revision 2 и проверка кодировки текущего lesson/UI source.

Browser test также обнаружил закрытие glossary при автоматической прокрутке к термину. Теперь popup пересчитывает позицию при прокрутке/resize и закрывается, когда термин выходит за viewport. Повторные проверки click, hover, keyboard и touch проходят. Одновременно открывается одно определение.

## Фактические проверки

Среда: Windows x64, Node.js 24.18.0, npm 11.16.0. Browser tests использовали production build, headless Microsoft Edge и изолированные временные profiles/data directories. Рабочая база не использовалась для тестовых записей.

| Команда | Фактический результат |
| --- | --- |
| `npm run typecheck` | Успех, client/server/tests. |
| `npm run lint` | Успех, без diagnostics. |
| `npm test` | 6 files, 35 tests passed. |
| `npm run build` | Успех, client и server собраны. |
| `npm run test:e2e` | Полный прогон: 12 tests passed, 32.3 s. |
| `npm run test:e2e -- --grep "four questions"` | После добавления проверки открытого popup: 1 test passed; axe в обеих темах и дополнительный dark screenshot. |

После последнего полного прогона application code не менялся. Browser test дополнен открытием glossary во время axe scan и сохранением dark screenshot; этот изменённый сценарий выполнен отдельно. Ранние неуспешные прогоны описаны выше и не считаются passed.

| Сценарий | Результат |
| --- | --- |
| Today hierarchy и project disclosure | Проверены desktop/mobile 1440/390/320 px, свёрнутое состояние, раскрытие и порядок относительно действия. |
| Структура урока | `ol` содержит ровно четыре вопроса; callouts и glossary отображаются. Текст всех девяти разделов просмотрен. |
| Inline definitions | Проверены hover, перевод указателя в карточку, click, tap, Enter, Space, Escape, возврат focus, placement на 320 px и expansion CSV. |
| Accessibility | Keyboard flow и axe WCAG A/AA tags в обеих темах, в том числе с открытым glossary, прошли без violations в проверенных состояниях. |
| Upgrade существующей базы | Integration сравнивает raw learner rows, receipts и resume до/после; browser открывает revision 3 с прежними answers/notes и revision links. |
| Restart, re-run и atomicity | Повторный запуск не меняет исправленный lesson; retry старого mutation возвращает прежний receipt. Искусственная ошибка UPDATE откатывает content archive/замену. Неизвестная база/изменённый пакет не применяются. |
| Persistence regressions | Answers, notes, tasks и resume переживают reload/restart. Две вкладки показывают конфликт, failed save сохраняет draft и позволяет download/retry. |
| Security regressions | API tests Host/Origin/CSRF/JSON/limits проходят; user markup остаётся текстом; неизвестные mutations не меняют progress. |
| Исходные reference files | SHA-256 spec и HTML совпадают с исходными значениями из [первого отчёта](s01-verification.md#целостность-исходников). |

## Screenshots запущенного приложения

Все captures получены из настоящего production app в изолированном тестовом браузере. В них пустое либо явно тестовое learner state.

- [Today desktop](screenshots/s01-today-desktop.png).
- [Today mobile](screenshots/s01-today-mobile.png).
- [Learning Workspace desktop](screenshots/s01-workspace-desktop.png).
- [Learning Workspace mobile](screenshots/s01-workspace-mobile.png).
- [Today dark](screenshots/s01-today-dark.png).
- [Inline glossary mobile и четыре вопроса](screenshots/s01-glossary-mobile.png).
- [Урок с открытым glossary в dark theme](screenshots/s01-lesson-glossary-dark.png).

## Решения и ограничения

Общий каталог и hash-проверенное content correction зафиксированы в [ADR-21 и ADR-22](../../architecture/decisions.md#6-s01-ux--content-refinement). Новая таблица архива сохраняет прежний текст, но UI просмотра revisions/diff ещё отсутствует. Общего publication API, редактора glossary и автоматического обновления его runtime definitions нет.

Inline annotation использует известные названия/aliases с границами слов и подсвечивает первое употребление в смысловом блоке. Это не автоматический поиск всех профессиональных понятий. Код, ссылки и editable learner values намеренно остаются без аннотации.

Clean `npm ci` повторно не выполнялся: dependencies и lockfile в этом refinement не менялись; результат первоначального clean install сохранён в первом отчёте. Физический телефон, Safari/Firefox, Linux и ручной screen reader проход не проверялись. Touch проверен эмуляцией браузера. Автоматический accessibility scan не заменяет полную ручную проверку.

Полная образовательная приёмка остаётся за пользователем. Tests подтверждают техническое поведение, но не доказывают, что объём объяснений и примеров достаточен для обучения.

## Короткая ручная оценка

1. Перезапусти приложение с прежним data directory и обнови страницу. Базу удалять не нужно. Если dev server уже подхватил изменения, достаточно reload.
2. На Today проверь, различаются ли компетенция и тема, понятно ли ближайшее действие. Раскрой проект только при необходимости.
3. Прочитай четыре вопроса, ментальную модель и условный пример. Проверь, помогают ли списки, сравнения и выводы быстро восстановить главное.
4. Открой Claims и SDD мышью или клавиатурой; на узком экране проверь tap. Сравни объяснения в тексте и разделе терминов.
5. Проверь прежние answers/notes; при желании дополни один ответ, дождись сохранения и обнови страницу. Реальные задания отмечай выполненными только при наличии результата.

Работа остановлена после S01 refinement. Переход к S02 ожидает отдельного одобрения.
