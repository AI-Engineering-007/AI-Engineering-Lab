# S01: боковое меню и организация документации

2 декабря 2026 года. Выполнены две дополнительные правки по запросу пользователя. Учебный контент, SQLite schema и серверные endpoints не менялись.

## Документы

- `docs/product/`: действующие UX и Content Design Guidelines.
- `docs/architecture/`: architecture, domain model и decisions.
- `docs/planning/`: implementation plan.
- `docs/history/discovery/`: первоначальный product review и исследование HTML.
- `docs/history/s01/`: отчёты S01 и screenshots.

Добавлено [общее оглавление](../../README.md). Обновлены относительные ссылки, указатели в AGENTS.md/README и пути screenshots в Playwright/Vite. Спецификация и исходный HTML остались в корне; их SHA-256 не изменились.

## Боковое меню

Кнопка в верхней панели сворачивает desktop menu до иконок. Контент получает освободившуюся ширину. Ссылки сохраняют доступные названия, native title и выделение текущего раздела. Кнопка работает через Enter/Space и сообщает состояние через `aria-expanded`.

Выбор сохраняется в `localStorage['lab-sidebar-collapsed']` и восстанавливается после reload. Если browser storage недоступен, меню продолжает работать в текущей вкладке. На mobile остаётся отдельное раскрываемое меню с полными подписями; desktop preference не скрывает их. Learner data остаются в SQLite.

## Проверки

- `npm run typecheck`, `npm run lint`, `npm run build`: успешно.
- `npm test`: 35 tests passed, 6 files.
- `npm run test:e2e`: 13 tests passed. Новый сценарий проверяет сворачивание/разворачивание клавиатурой, navigation, reload, mobile labels, reflow 768/1024/1440 px и axe в обеих темах. Остальные сценарии проверяют прежние saves, conflicts, glossary, content upgrade и responsive behavior.
- Относительные Markdown links и anchors проверены после перемещения документов.

Проверки использовали отдельные temporary data directories и browser profiles. Физический телефон, Safari/Firefox и ручной screen reader проход не выполнялись. Clean install не повторялся, dependencies не менялись.

## Screenshots

- [Свёрнутое меню, light](screenshots/s01-sidebar-collapsed-light.png).
- [Свёрнутое меню, dark](screenshots/s01-sidebar-collapsed-dark.png).
- [Mobile menu с полными подписями](screenshots/s01-mobile-menu.png).

Полная образовательная приёмка S01 остаётся открытой. S02 не реализован.
