# Read-only review прежнего приложения

Исследован `agentic-engineering-lab-v1.1.html`, добавленный после первоначального product review. SHA-256 исходника: `987899A6E814CC933F0B94EE4D126711837B783C7C23C9D72406604643946194`. Прочитан весь файл, включая CSS, 20 lesson objects и JavaScript. Файл не изменялся и не запускался для доступа к browser storage.

## Что содержится в HTML

Каждый lesson содержит stage, title, why, objective, theory, example, pitfall, reading, recall, три practice steps с отдельными stepGoals, prompt example, proof, interview question и sources. UI поддерживает Today, линейную карту уроков, journal, notes, reflection, interview answers, short mode, manual contextual mentor prompt, JSON backup и Markdown journal export.

| Индекс legacy | Содержание | Полезность для нового продукта |
| --- | --- | --- |
| 0–2 | Первый управляемый сеанс; проверка результата; выбор полезного продукта | Agent loop, независимая проверка и product value. Новые эксперименты с Job Search Workbench не назначаются: пользователь уже сообщил об отсутствии added value. |
| 3–4 | Инструкции репозитория; передача контекста между сессиями | Проверенные commands, короткий постоянный контекст, handoff, checkpoint, факты против предположений. Эти приёмы использованы в S01. |
| 5–6 | Спецификация фичи; архитектурные ограничения | Acceptance criteria, non-goals, ADR и migration triggers. Материал сохранён в reference, в текущий active lesson не превращён. |
| 7–9 | Quality gate; независимый review; мини-evals | Evidence, false positives, ограничения тестов и сравнений. Использованы принципы, а не вымышленные результаты прогонов. |
| 10–12 | Reusable Skill; MCP; permissions/hooks | Кандидаты будущих тем. Их актуальность и ссылки нужно проверять перед публикацией. |
| 13–16 | Worktrees; Orca/ADE; subagents/handoffs; Multica | Scope, baseline, ownership и человеческий review. Инструменты не становятся обязательными. |
| 17–19 | CI; переносимый workflow; инженерный кейс | Воспроизводимость, честные metrics и portfolio evidence. Сохранены как будущий материал. |

## Что известно о progress

HTML содержит код, который читает `localStorage['agentic-engineering-lab-v1']`. Формат state: `version`, `mode`, `project`, `records`. Records адресуются индексами уроков и могут содержать checks, notes, minutes, fixes, cost, answer, reflection, questionDraft и completed timestamp. `clean()` задаёт пустые records и пробный Job Search Workbench; это default, а не факт текущего learner state.

В самом файле нет встроенного storage export или пользовательских records. Из него нельзя вывести completed lessons, текст ответов, текущий выбранный проект или реальные dates/metrics. Browser localStorage не исследовался и не подменялся значениями из `clean()`.

Название «Problem Framing & Scope Definition» из актуальной specification не имеет надёжного прямого mapping на legacy indexes. Совпадение тем не подтверждает прохождение. S01 использует только известные факты раздела 12 specification.

## Что сохранено и что отложено

Оригинальный HTML остаётся в repository как reference. Новый lesson сохраняет полезную структуру objective → mental model → substantive theory → examples/trade-offs → vocabulary/resources → practice → own answers → reflection/evidence. Legacy handoff и verification ideas переработаны под текущий Context Recovery blocker.

Linear lesson locking, обязательные три checks для завершения, metrics form и автоматическое заполнение программы двадцатью уроками не перенесены. Архитектура localStorage не используется для learning data. Ask Mentor остаётся лёгким workflow в плане; structured Sync описан отдельно.

Dedicated migration subsystem сейчас не нужен. Если позднее пользователь захочет перенос и предоставит реальный JSON export, достаточно сначала исследовать его и показать ограниченный mapping с preview/backup. Наличие HTML или отсутствие export не блокирует текущее обучение.
