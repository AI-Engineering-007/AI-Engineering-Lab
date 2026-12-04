# Документация лаборатории

Текущий объём приложения включает S01 и S02. По обратной связи к редакции 4 в ENGI-8 подготовлены новые правила и Markdown-черновик урока. Его учебная приёмка и установка ещё не выполнены.

## Действующие документы

| Папка | Документы |
| --- | --- |
| `product/` | [UX](product/ux-design.md), [Content Design Guidelines](product/content-guidelines.md), [процесс подготовки урока](product/content-authoring-workflow.md). |
| `architecture/` | [Архитектура](architecture/architecture.md), [Domain model](architecture/domain-model.md), [Решения и ADR](architecture/decisions.md). |
| `planning/` | [Implementation plan](planning/implementation-plan.md). Будущие slices описаны, но не разрешены к реализации. |

Основная [спецификация](../agentic-engineering-lab-spec.md) и [инструкции для разработки](../AGENTS.md) остаются в корне workspace. Команды установки и запуска находятся в [README приложения](../README.md).

## История этапов

| Папка | Материалы |
| --- | --- |
| `history/discovery/` | [Первоначальный product review](history/discovery/product-review.md), [исследование прежнего HTML](history/discovery/reference-review.md). |
| `history/s01/` | [Исходная проверка S01](history/s01/s01-verification.md), [UX & Content Refinement](history/s01/s01-refinement.md), [навигация и организация документов](history/s01/navigation-and-docs.md), [screenshots](history/s01/screenshots/). |
| `history/s02/` | [Проверка Mentor Exchange и сценарий M1](history/s02/s02-verification.md), [Mentor UX & Lesson Export Refinement](history/s02/s02-ux-refinement.md), [редакция Brownfield Context Recovery для апробации](history/s02/s02-brownfield-trial.md), [снимки интерфейса](history/s02/screenshots/). |
| `history/engi-8/` | [Исследование и разбор замечаний](history/engi-8/learning-design-review.md), [план нового урока](history/engi-8/lesson-plan.md), [карта ID и проверка редакции](history/engi-8/revision-review.md). |

Исторический отчёт описывает состояние на момент своего этапа. Текущие правила берутся из действующих документов и AGENTS.md. Screenshots S01 сохраняются в общей папке этапа; повторный browser test обновляет соответствующие captures.
