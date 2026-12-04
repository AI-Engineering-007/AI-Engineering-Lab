# Domain model, content model и mentor exchange

Статус: целевой контракт MVP, одобренный с incremental implementation, 2 декабря 2026 года. Имена сущностей и полей на английском. Полный набор сущностей не создаётся заранее. S01 реализует installed lesson, learner values/history и reading position. Текущий refinement добавил общий glossary и архив прежнего lesson document для одного проверенного content correction; assessment, mentor и project management tables отложены.

Фактический S01 contract использует `lesson-s01/2`: те же sections и learner keys, Markdown explanation, comparison, glossary references, resource, exercise, answer и выделенный `callout` (`takeaway`, `boundary`, `example`). Definition хранится один раз в `glossary_entries` как `id`, `term`, `aliases`, `expansion?`, `explanation`, `example`, `caveat`. `lesson_content_history` архивирует `lesson_id`, `revision`, `document`, `hash`, `archived_at`; текущий документ остаётся в `lessons`. Это не реализация всех revision entities из целевой модели ниже. Описание одноразового перехода: [architecture](architecture.md#реализованное-исключение-для-s01-refinement).

Описанный далее versioned mentor protocol относится к **Sync Learning State**. **Ask Mentor** использует copy-ready contextual prompt для свободного внешнего диалога и optional Markdown feedback. Он не требует JSON, не меняет curriculum/assessment/next action и не создаёт structured import receipt. Prompt строится из установленного урока, каталога терминов и вопроса; learner values в эту функцию не передаются. Запись `MentorFeedback` хранит `scope` (урок или блок), `contentRevision`, `question` и необязательные `markdown` и `answeredAt`. Ask создаёт запись с вопросом при копировании prompt; ответ наставника дописывается в неё один раз. Ученик может удалить свою запись Ask; записи Sync не удаляются. Sync сохраняет цель синхронизации как `question`, если она заполнена. Записи, сохранённые до этого изменения, могут не иметь `question`; интерфейс показывает их как «Вопрос неизвестен». У каждого exercise есть второе learner value: текстовое поле `<exercise-id>-result` для результата задания рядом со статусом. Установки, созданные до этого поля, при запуске получают его пустым; остальные значения не меняются. Замечание для редактора хранится в той же таблице `mentor_feedback` с `source: 'remark'`, `scope` блока, `contentRevision` и текстом в `remark`; вопроса и ответа наставника у него нет. Замечание сохраняется командой `PUT /api/mentor/remarks` с UUID записи, повтор с тем же текстом возвращает ту же запись. Ученик может удалить своё замечание так же, как свой вопрос.

## 1. Основные правила

1. В workspace не больше одного active lesson и одной актуальной рекомендации. Чтение другого урока не меняет active lesson.
2. В будущем S06 `TaskState`, `SelfAssessment`, `AssessmentProposal` и `ConfirmedAssessment` независимы. Границы применения описаны в [разделе 7 спецификации](../../agentic-engineering-lab-spec.md#7-evidence-based-hybrid-assessment).
3. Пользователь владеет ответами, заметками и отметками выполнения. Mentor import не имеет операции их перезаписи или удаления.
4. Evidence хранит источник и ограничения. URL, file path и слова наставника не означают, что содержимое проверено.
5. Контент версионируется; сохранённое рассуждение связано с формулировкой на момент ответа.
6. Целевая модель проводит изменения live content через один publication command и SQL transaction. До его реализации S01 допускает только конкретное hash-проверенное correction с архивом. Произвольная новая версия seed не перезаписывает рабочую.
7. Отсутствие наблюдений не создаёт оценку. История не содержит вымышленных результатов.

## 2. Сущности и отношения

```mermaid
erDiagram
  Workspace ||--o| Lesson : active
  Workspace ||--o| Project : active
  Workspace ||--o| NextAction : recommends
  Lesson ||--o{ LessonRevision : versions
  LessonRevision ||--|{ ContentBlock : contains
  ContentBlock ||--o{ AnswerVersion : answered
  ContentBlock ||--o| TaskState : tracks
  Lesson ||--o| LessonState : tracks
  Project ||--o{ Evidence : contextualizes
  Evidence }o--o{ Competency : supports
  Evidence }o--o{ ContentBlock : relates
  Competency ||--o{ SelfAssessment : self
  Competency ||--o{ AssessmentProposal : proposed
  Competency ||--o{ ConfirmedAssessment : history
  MentorRequest ||--o| ImportReceipt : consumed
  ImportReceipt ||--o{ PendingProposal : stages
```

ContentBlock в этой диаграмме является типизированным объектом внутри lesson revision. Отдельная SQL table для каждого вида блока не требуется. Внешние связи используют stable ID и revision ID; application validation проверяет их существование в JSON document.

| Сущность / предлагаемое хранение | Существенные поля | Правило |
| --- | --- | --- |
| `Workspace` / `workspace` singleton | `id`, `instanceEpoch`, `contextRevision`, `learningGoal`, `mentorRules`, `activeLessonId?`, `activeProjectId?`, `capacity`, `timezone` | Goal/rules/map read-only через mentor protocol MVP. `instanceEpoch` меняется после restore. |
| `Competency` / `competencies` | `id`, `group`, `title`, `definition`, `provenance`, `mapVersion` | Направления из раздела 6. Cross-cutting является группой, не новым треком с квотой. |
| `Lesson` / `lessons` | `id`, `title`, `liveRevisionId?`, `contentAvailability` | Возможен `unavailable` stub для известного paused урока. Нельзя выдавать stub за готовый урок. |
| `LessonRevision` / `lesson_revisions` | `id`, `lessonId`, `parentRevisionId?`, `schemaVersion`, `document`, `hash`, `origin`, `sourceRef?`, `recordedAt` | Immutable document. `origin`: seed, mentor, authoring, legacy. |
| `LessonState` / `lesson_states` | `lessonId`, `status`, `lastBlockId?`, `lastSeenContentRevisionId?`, `stopNote?`, `rowVersion` | `not_started / active / paused / completed`; active pointer и status меняются вместе. |
| `TaskState` / `task_states` | `exerciseId`, `lessonId`, `status`, `seenContentRevisionId`, `rowVersion` | `not_started / in_progress / completed`; actor только user либо явно известный seed state. |
| `LearnerEntry` / `learner_entries`, `entry_versions` | `id`, `kind`, `lessonId?`, `blockId?`, `projectId?`, `currentVersionId`, `rowVersion`; version содержит `text`, `contentRevisionId?`, `recordedAt` | Виды: interview answer, open answer, reflection, lesson note, project note. Старый текст сохраняется. |
| `GlossaryEntry` / `glossary_entries`, `glossary_revisions` | `id`, `term`, `expansion?`, `explanationRu`, `englishExample`, `context`, `caveats`, `relatedIds`, `sourceRefs` | Знакомство с термином хранится отдельной learner отметкой и не меняет assessment. |
| `Project` / `projects` | `id`, `name`, `goal?`, `status`, `selectionStatus`, `location?`, `summary?`, `unknowns`, `provenance`, `rowVersion` | `selectionStatus`: provisional/confirmed. Path/link является метаданными, а не правом сканировать. |
| `Evidence` / `evidence` | `id`, `description`, `text?`, `url?`, `localPathLabel?`, `source`, `author?`, `observedAt?`, `recordedAt`, `reviewStatus`, `reviewedBy?`, `reviewMethod?`, `limitations`, `rowVersion` | Нужен text или reference. `observedAt=null`, если дата события неизвестна; `recordedAt` не подменяет её. |
| `EvidenceLink` / link tables | `evidenceId`, `competencyId?`, `exerciseId?`, `answerVersionId?`, `contentRevisionId?` | Хотя бы одна осмысленная связь. У evidence может не быть project. |
| `SelfAssessment` / `self_assessments` | `id`, `competencyId`, `level`, `rationale?`, `recordedAt` | Самооценка сохраняется отдельно, в том числе при расхождении с наставником. |
| `AssessmentProposal` / `assessment_proposals` | `id`, `competencyId`, `level`, `rationale`, `basisRefs`, `limitations`, `status`, `expectedConfirmedVersion`, `sourceResponseId` | `proposed / accepted / rejected / superseded`; UI называет proposed «Ожидает решения». |
| `ConfirmedAssessment` / `assessment_history` | `id`, `competencyId`, `level`, `rationale`, `basisRefs`, `limitations`, `acceptedBy`, `recordedAt`, `previousId?` | Append-only accepted history. До первого принятия current level вычисляется как `not_assessed`. |
| `NextAction` / `next_action` singleton + history | `id`, `kind`, `lessonId?`, `blockId?`, `exerciseId?`, `projectId?`, `evidenceRefs?`, `objective`, `reason`, `expectedResult`, `sourceRef`, `variants` | Не queue и не календарный план. Существование рекомендации не завершает прежний урок. |
| `MentorRequest` / `mentor_requests` | `requestId`, `instanceEpoch`, `baseRevision`, `timestamp`, `snapshot`, `responseSchemaId`, `schemaHash`, `status` | Хранится точный экспорт после исключения приватных полей; старый snapshot не пересобирается по текущей базе. |
| `MentorResponse`, `ImportReceipt` | `responseId`, `requestId`, `payloadHash`, `payload`, `reply`, `appliedRevision`, `operationResults`, `recordedAt` | Уникальны `responseId` и применённый `requestId`. Hash считается по нормализованному JSON, не по whitespace. |
| `PendingProposal` / `pending_proposals` | `id`, `kind`, `payload`, `payloadHash`, `targetPreconditions`, `status`, `decisionAt?` | Generic envelope только для известных assessment/project proposals, не произвольный workflow engine. |
| `AuditEntry` / `audit_log` | `id`, `actor`, `command`, `targetIds`, `beforeRefs`, `afterRefs`, `rationale?`, `sourceResponseId?`, `recordedAt` | История фактических изменений. Не используется для replay всей database. |

`Evidence.reviewStatus`: `unreviewed / reviewed_with_limits`. Отдельные поля отвечают, кто и что проверил. Рутинный импорт не меняет learner evidence и не может выставить `reviewedBy=user`. Сообщение наставника о проверке сохраняется как его claim, а не как факт независимого review.

`basisRefs` имеют discriminated вид: `{kind: "evidence", id, version}` или `{kind: "answer", id, version}`. Так assessment не начинает ссылаться на текст, который пользователь уже переписал. Mentor claims и resources хранятся отдельно и не выдаются за evidence самостоятельного применения.

## 3. Оценка компетенций

Сохраняются уровни из спецификации.

| Level | Значение |
| --- | --- |
| `not_assessed` | Данных недостаточно. |
| `awareness` | Пользователь понимает проблему и термин. |
| `understanding` | Объясняет принцип, ограничения и пример. |
| `application` | Самостоятельно применяет в реальной задаче. |
| `mastery` | Проектирует, сравнивает и улучшает подход; может объяснить другим. |

Schema не задаёт числовой порядок для автоматического продвижения. Предложение обязано содержать rationale и ограничения. Для предложения уровня выше `not_assessed` требуется хотя бы один существующий basis ref; если оснований нет, наставник оставляет feedback и unknowns. Даже с references приложение проверяет существование, а не педагогическую достаточность evidence.

Acceptance пользователем создаёт новую confirmed запись. Rejection сохраняет rationale предложения и прежний уровень. Пересмотр вниз также требует подтверждения. Новая самооценка не отменяет ранее принятую оценку и не скрывает разногласие.

## 4. Content model

Предлагаемый lesson document содержит следующие поля.

```text
schemaVersion: "lesson/1"
lessonId: stable string
title, objective, whyNow, careerRelevance: non-empty text
competencyIds: existing IDs
sections: ordered {id, title, blockIds[]}
blocks: discriminated ContentBlock[]
sessionVariants: authored variants with prerequisites
resourceRefs: resource definitions or stable references
provenance: origin and uncertainty
```

У всех blocks есть `id`, `type`, `title?`. В lesson document нет `completed`, learner answers, confirmed levels, active project, global goal или mentor permissions. Текст Markdown не заменяет эти авторитетные fields.

| Block type | Поля сверх общих | Поведение |
| --- | --- | --- |
| `explanation` | `markdown`, `role: theory / mental_model` | Безопасное чтение Markdown. |
| `comparison` | `columns`, `rows`, `caption?` | Простая семантическая таблица; нет HTML cells. |
| `diagram` | `nodes`, `edges`, `description` | Ограниченный declarative renderer с текстовой альтернативой. |
| `code-example` | `language`, `code`, `explanation`, `limitations?` | Только вывод кода; нет кнопки серверного запуска. |
| `glossary` | `termIds` | Inline definitions и ссылки на полную карточку. |
| `resource` | `resourceId`, `titleEn`, `url`, `publisher`, `whyRead`, `required`, `estimatedMinutes?`, `verification` | `verification`: unverified/checked с датой и методом, не оценка истинности текста. |
| `exercise` | `objective`, `instructions`, `expectedArtifact`, `doneCriteria[]`, `competencyIds`, `difficulty?` | Состояние задания отдельно. ID сохраняется только при той же образовательной цели. |
| `open-question` | `prompt`, `purpose`, `rubric?`, `role: knowledge / interview` | Свой ответ хранится отдельно от mentor feedback. |
| `reflection` | `prompts[]` | Сохраняет learner entry; не требует обязательного сочинения после каждого шага. |
| `evidence` | `prompt`, `suggestedExerciseIds`, `suggestedCompetencyIds` | Создание/привязка реального evidence; пустой блок не создаёт запись. |

Полноценный seed lesson покрывает Learning Objective, Mental Model, Core Concepts, Professional Vocabulary, Learning Resources, Practical Application, Knowledge Assessment, Interview Preparation, Reflection & Evidence. Разделы могут объединяться, если содержимое остаётся полезным. Пустые блоки ради структуры не нужны.

Новый URL из mentor/authoring import получает `unverified`; сообщение импортируемого документа о проверке сохраняется только как source claim. Статус `checked` устанавливается отдельным действием публикации с явным reviewer, датой и методом после фактической проверки. Смена URL сбрасывает старую проверку. Runtime автоматически не обращается к внешним источникам.

`SessionVariant` содержит `id`, `capacity: short / standard / extended`, `objective`, `actionRefs`, `estimatedMinutes?`, `prerequisites[]`. Prerequisites используют небольшой закрытый набор, например `evidence_present`, `task_state`, `answer_present`; не исполняют выражения или JS. Сложный dependency engine не нужен.

Короткий вариант recovery lesson «прочитать сводку и выделить одно неизвестное» требует самой сводки. При fresh seed её нет. UI показывает эту причину и предлагает продолжить получение сводки; не отмечает short variant доступным на основании одного `in_progress`.

Обычная последовательность секций задаёт порядок чтения, но не закрывает будущие части. Dependent actions нельзя отметить доступными при отсутствующих prerequisites; читать их объяснения всё равно можно.

### Stable IDs и revision rules

- Seed IDs человекочитаемые и стабильные; runtime IDs выдаёт приложение. Display title и порядок блоков не являются ID.
- Content update содержит `baseContentRevisionId`. Изменение поверх другой версии отклоняется без merge.
- Повтор block ID в одном документе, reuse ID другого типа, несуществующий term/competency и битая section reference являются ошибкой.
- Изменение формулировки сохраняет старую revision. `exercise.adjust` не меняет `objective` и `competencyIds`; существенная смена задачи создаёт новый ID.
- Отсутствующий в новой revision блок не удаляет answers/evidence. UI показывает «Ответ на предыдущую версию». Для блока с результатами предлагается `retired` отображение в истории вместо потери доступа.
- Изменение `doneCriteria` помечает результат как выполненный по прежним критериям. Оно не сбрасывает статус и не переносит его на новый ID.
- Seed upgrade предлагает новую revision и diff. Уже редактировавшийся live content автоматически не сливается.

Semantic validation и publication общие для authoring и mentor import. Экспорт старой revision остаётся доступен, пока на неё есть ссылки.

## 5. Начальные записи

Seed содержит карту направлений из раздела 6 и один полноценный Brownfield Context Recovery lesson. Все confirmed competencies показываются как `not_assessed`; self-assessments и assessment proposals отсутствуют.

Active lesson: Brownfield Context Recovery. Первое exercise «получить сводку Multica» имеет `in_progress` с provenance `specification §12, user-reported`. Остальные задания не начаты. Сводка и recovery report не создаются. Позиция чтения неизвестна; открывается начало урока, без утверждения о прочтении.

Problem Framing & Scope Definition представлен paused lesson stub без выдуманной revision, заданий и ответов. HetmanInvest имеет provisional selection и пользовательскую сводку с unknowns. Дата фактической проверки проекта отсутствует. Историческая запись «примерно 30 unread messages» сохраняет контекст источника, не используется как live counter.

## Mentor exchange

### Контракт, который поддерживает S02

Рабочий источник схемы ответа находится в [`src/shared/mentor.ts`](../../src/shared/mentor.ts). Сервер генерирует её для каждого пакета и отдаёт через `GET /api/mentor/schema`. S02 принимает `mentor-response/1` с `feedback.add` и одной необязательной рекомендацией. В следующих разделах описан целевой контракт для дальнейших slices. Для пробного обмена используй схему из приложения.

- Контекст содержит редакцию урока, выбранный блок целиком или сводки разделов, доступные цели, статусы заданий в выбранном объёме и явно включённые личные записи. Сводка проекта включается отдельно. Неизвестные уровень и время на сессию остаются неизвестными.
- Ссылки имеют вид `lesson:<id>`, `block:<id>` и `value:<key>:<rowVersion>`. Схема задаёт форму, сервер проверяет каждую ссылку по сохранённому пакету. `evidenceRefs` ссылаются на включённые личные записи. `feedback.add.scope` допускает урок, блок или версию личной записи.
- `read_block`, `answer_question` и `continue_task` указывают на блок подходящего типа. Продолжение требует незавершённое задание. `review_evidence` указывает на включённую запись блока материалов проверки. `ask_mentor` открывает форму для урока или блока.
- Сервер сохраняет каждый принятый `reply` и записи `feedback.add` отдельно от ответов ученика. При импорте без рекомендации Today показывает прежнюю рекомендацию, если она ещё применима. Завершение рекомендованного задания или новая версия рекомендованной записи для проверки возвращает действие по учебному порядку.
- Схема ответа ограничивает один текст Markdown 50 000 символами, входную строку JSON 256 000 символами и количество операций двадцатью. HTTP-лимит для структурированного импорта составляет 2 МиБ. [Решение S02](decisions.md#adr-23-контракт-и-хранилище-s02).

## 6. Wire envelope и export

Предлагаются отдельно версионируемые contracts `mentor-request/1`, `mentor-response/1`, `lesson/1`, DB migration version и backup format version. Неизвестная версия не интерпретируется по догадке.

| Request field | Тип и назначение |
| --- | --- |
| `schemaVersion` | Literal `mentor-request/1`. |
| `requestId`, `instanceEpoch` | Непустые application-generated IDs; связывают exchange с конкретным экземпляром после restore. |
| `timestamp`, `baseRevision` | ISO 8601 UTC и неотрицательное целое context revision финального snapshot. |
| `learningGoal`, `mentorRules` | Текущая цель, образовательные ограничения и границы полномочий. |
| `currentLesson` | Nullable snapshot выбранной revision, выбранного блока и релевантных задач; явные unknowns при отсутствии содержимого. |
| `taskStates`, `answers` | Только выбранные актуальные состояния/версии. Не вся история по умолчанию. |
| `userQuestion` | Вопрос пользователя; при export из блока содержит этот блок. |
| `assessments`, `evidence` | Выбранные оценки с provenance и основаниями; отсутствие данных обозначено явно. |
| `projectContext` | Nullable summary, selection status и unknowns. Пути и полные артефакты только при явном включении. |
| `recentDecisions`, `capacity` | Релевантные решения и short/standard/extended. |
| `requestedResponseFormat` | Literal `mentor-response/1`; схема этого формата приложена к export. |

Пользователь выбирает scope, просматривает поля, исключает приватные фрагменты и нажимает Copy/Download. Приложение сначала сохраняет текущие черновики, затем получает согласованный snapshot одной read transaction. Если данные изменились между preview и окончательным экспортом, preview обновляется и требует нового осознанного экспорта.

Оба представления строятся из одного отфильтрованного snapshot. Download предлагает пакет `context.json`, `response.schema.json`, `mentor-prompt.md`. Copy копирует один готовый prompt, включающий тот же JSON, правила ответа и точную схему. Это ручной обмен; никаких автоматических вызовов external LLM.

Если исключён источник, зависимые references также исключаются либо отмечаются как withheld с объяснением отсутствия. В response нельзя ссылаться на скрытые неизвестные наставнику IDs. История хранит именно переданный snapshot; старые exports не изменяются новым redaction.

Рабочая схема S02 генерируется из Zod. `additionalProperties: false` действует на всех объектах. Правила, зависящие от данных пакета, добавляются к промпту.

## 7. Response и разрешённые operations

| Response field | Тип и назначение |
| --- | --- |
| `schemaVersion` | Literal `mentor-response/1`. |
| `responseId` | Стабильный уникальный ID этого ответа, без привязки к file path. |
| `requestId`, `instanceEpoch`, `baseRevision` | Точное эхо request; сервер дополнительно сверяет их со своей записью. |
| `reply` | Безопасный Markdown ответ человеку. |
| `findings` | Массив `{text, basisRefs[]}`; пустой массив допустим. |
| `unknowns` | Массив строк, отличающий отсутствие данных от отрицательного вывода. |
| `rationale` | Объяснение общей рекомендации. |
| `evidenceRefs` | Существующие versioned evidence/answer references, использованные ответом. |
| `operations` | Закрытый discriminated union; пустой массив допустим. |
| `nextAction` | Опциональный один объект с kind, target refs, objective, reason, expectedResult и подготовленными variants. |

Все operations содержат уникальный внутри response `opId`, `type`, `rationale`, `evidenceRefs`. Authority определяется сервером по типу и изменяемым полям; поле `authority` из внешнего JSON не принимается.

| Operation | Typed payload | Что происходит при Apply |
| --- | --- | --- |
| `lesson.add` | Новый `lessonId`, полный `LessonDocument` | Создаётся content, но урок не активируется и прогресс не появляется. |
| `lesson.revise` | `lessonId`, `expectedContentRevisionId`, полный новый `LessonDocument` | Добавляется revision; защищённые IDs и learner state не изменяются. |
| `exercise.adjust` | `lessonId`, `exerciseId`, `expectedContentRevisionId`, `instructions`, `expectedArtifact`, `doneCriteria`, `difficulty?` | Создаётся новая lesson revision; objective и competency mapping задания сохраняются. |
| `glossary.upsert` | `termId`, `expectedRevisionId` или null для нового, полный `GlossaryEntry` | Создаётся revision термина. Знакомство и assessment не меняются. |
| `feedback.add` | `scope` с существующим lesson/block/answer version ref, `markdown` | Добавляется отдельная обратная связь; собственный ответ пользователя остаётся отдельным. |
| `assessment.propose` | `competencyId`, `level`, `basisRefs`, `limitations`, `expectedConfirmedVersion` | Регистрируется `proposed`; confirmed assessment не меняется. |
| `project_change.propose` | `expectedActiveProjectId`, `targetProjectId` или null, `reason` | Регистрируется pending switch. Project должен уже существовать; создание реального проекта выполняет пользователь. |

`nextAction` сам является routine recommendation. Он не меняет active lesson/project, не завершает задания и не записывает оценку. Target должен существовать либо создаваться в этом же допустимом routine-наборе. Текст reason и objective обязателен.

Закрытый набор `kind`: `continue_task`, `read_block`, `answer_question`, `review_evidence`, `ask_mentor`, `start_lesson`. `continue_task` требует exercise, `read_block` требует существующий block, `answer_question` требует open-question; `review_evidence` требует существующих versioned `evidenceRefs`; `start_lesson` требует lesson с опубликованным content; `ask_mentor` может относиться ко всему workspace. `projectId`, если указан, должен совпадать с текущим active project. Рекомендация `start_lesson` ожидает отдельного Start пользователя.

`variants` содержит references `{lessonId, variantId}` на `sessionVariants` опубликованного или создаваемого в этом routine-наборе урока. Объём и prerequisites определяются в одном месте, в lesson content. Mentor меняет их через content revision, а не второй независимый вариант задания в recommendation. Пустой массив допустим; отсутствие варианта для выбранной capacity отображается честно.

Нет операций generic JSON Patch, удаления, записи learner answers, `set_assessed_level`, запуска commands, смены goal/rules/map или открытия внешних repositories. Предложение неподдерживаемой смены может остаться в `reply`, но структурированная неизвестная operation отклоняет весь пакет.

В одном ответе допускается не более одной content mutation для одного lesson ID. Например, `lesson.revise` и `exercise.adjust` того же урока конфликтуют. Mentor объединяет их в одну revision. Новые lessons и terms проверяются как единый кандидат графа references, независимо от порядка operations. Дублированные writes к одной сущности отклоняются.

Routine operation не может зависеть от ещё не принятой существенной смены. Например, рекомендация практики для нового active project не применяется вместе с pending project switch. Пакет с такой зависимостью получает понятную ошибку; после решения пользователя нужен свежий request. Это проще неявного частичного выполнения dependent operations.

## 8. Preview, Apply и confirmation

1. Получить JSON из textarea/file. Допустимо снять одну внешнюю ограду `json`; смешанный prose не извлекается эвристически и не «исправляется» автоматически.
2. Проверить размер, JSON, schema version, strict shape и limits.
3. Проверить существование request, epoch, response ID/hash, revision и все references/preconditions.
4. Проверить authority, конфликтующие writes и dependency на pending actions.
5. Показать безопасный diff с routine-набором и отдельными pending proposals. Preview не пишет учебные данные.
6. По нажатию Apply повторить проверки под transaction, применить весь routine-набор, сохранить reply/receipt и pending proposals, увеличить context revision один раз.
7. Для каждого существенного proposal отдельно показать исходное и предлагаемое состояние, rationale и evidence; Accept/Reject привязаны к конкретным proposal ID и payload hash.

Confirmation проверяет версии своего target, evidence и current active project, а не старый глобальный `baseRevision` всего exchange. Иначе собственный routine commit сразу сделал бы proposal непригодным. Если относящиеся к proposal данные изменились, он становится `superseded` и требует нового обсуждения; unrelated autosave не отменяет согласие автоматически.

Повтор `responseId` с тем же canonical hash возвращает исходный receipt без новых записей, даже если global revision уже выросла. Другой hash с тем же ID является конфликтом. Для нового response уже consumed request не применяется снова. Idempotency поддерживается DB uniqueness, не только кнопкой в UI.

При stale `baseRevision` structured import полностью отклоняется. UI объясняет, что изменилось, и предлагает свежий export. Отдельное явное действие может сохранить `reply` как feedback без operations, с пометкой stale. Оно не делает старый response применённым и не переносит оценки/рекомендации.

Неструктурированный Markdown также можно сохранить только как feedback с provenance `unstructured`. Он не меняет программу. Invalid input остаётся в форме для исправления/скачивания, но не попадает автоматически в технический лог или историю успешных imports.

## 9. Пример обмена

Далее приведён вымышленный пример целевого контракта с `example-*` IDs и условным временем. Для проверки S02 используй фактический экспорт и схему из приложения. Пример иллюстрирует поля, которые появятся в последующих slices.

Request:

```json
{
  "schemaVersion": "mentor-request/1",
  "requestId": "example-request-1",
  "instanceEpoch": "example-epoch-1",
  "timestamp": "2026-12-02T10:00:00Z",
  "baseRevision": 7,
  "learningGoal": "Научиться восстанавливать проверяемое состояние brownfield-проекта",
  "mentorRules": [
    "Не выдумывать результаты и evidence",
    "Не менять ответы пользователя и подтверждённые оценки",
    "Предложить одно ближайшее действие"
  ],
  "currentLesson": {
    "lessonId": "example-recovery",
    "contentRevisionId": "example-content-1",
    "objective": "Отделить сообщения агента от проверенных результатов",
    "selectedBlock": {
      "id": "example-exercise-1",
      "type": "exercise",
      "objective": "Получить сводку с источниками",
      "instructions": "Запросить, что сделано, что осталось, какие решения нужны и где остановились",
      "expectedArtifact": "Сводка с IDs сообщений и списком неизвестного",
      "doneCriteria": ["Источники и неизвестное указаны явно"],
      "competencyIds": ["example-context-engineering"]
    }
  },
  "taskStates": [{"exerciseId": "example-exercise-1", "status": "in_progress"}],
  "answers": [],
  "userQuestion": "Сводки ещё нет. Как ограничить первый запрос?",
  "assessments": [{"competencyId": "example-context-engineering", "confirmedLevel": "not_assessed"}],
  "evidence": [],
  "projectContext": null,
  "recentDecisions": [],
  "capacity": "standard",
  "requestedResponseFormat": "mentor-response/1"
}
```

Response:

```json
{
  "schemaVersion": "mentor-response/1",
  "responseId": "example-response-1",
  "requestId": "example-request-1",
  "instanceEpoch": "example-epoch-1",
  "baseRevision": 7,
  "reply": "Запроси сводку по четырём пунктам из задания. Попроси IDs сообщений и отдельный список неизвестного. До получения сводки не считай утверждения проверенными.",
  "findings": [],
  "unknowns": ["Содержание агентских сообщений пока не предоставлено"],
  "rationale": "Сначала нужен ограниченный набор утверждений для последующей сверки",
  "evidenceRefs": [],
  "operations": [
    {
      "opId": "example-feedback-1",
      "type": "feedback.add",
      "rationale": "Уточнить ближайшее действие без оценки компетенции",
      "evidenceRefs": [],
      "payload": {
        "scope": {"kind": "block", "lessonId": "example-recovery", "blockId": "example-exercise-1", "contentRevisionId": "example-content-1"},
        "markdown": "Сохрани ссылки или IDs исходных сообщений рядом с каждым утверждением."
      }
    }
  ],
  "nextAction": {
    "kind": "continue_task",
    "lessonId": "example-recovery",
    "blockId": "example-exercise-1",
    "exerciseId": "example-exercise-1",
    "objective": "Получить сводку с provenance",
    "reason": "Без сводки пока нечего сопоставлять с реализацией",
    "expectedResult": "Сводка или явно зафиксированная причина её недоступности",
    "variants": []
  }
}
```

Копируемый prompt дополнительно содержит точную полную response schema и объясняет, что нужно вернуть один JSON object. Содержимое `reply` является словами наставника; оно не получает автоматически статус проверенного факта.

## 10. Проверки целостности модели

SQL constraints обеспечивают unique IDs, singleton pointers, уникальность receipt и foreign keys нормализованных таблиц. Domain validation обеспечивает references внутри content JSON, запрет learner writes из mentor operations, совместимость revisions, единственный active lesson и запрет зависимостей на pending consent.

При startup/migration/restore выполняется domain integrity check. Если ошибка требует исправления, приложение не продолжает запись в повреждённое состояние. Unit и integration сценарии, включая mid-transaction failure и повтор после потери HTTP response, перечислены в [implementation plan](../planning/implementation-plan.md).
