# @tdn/campaign

## Shared resource links

Use the **Copy link** icon in the header of an open resource to share a rule, catalog item or skill definition, lore entry, location, organization, or character. The link format is `/groups/{groupId}/resources?type={resourceType}&id={resourceId}`. The two query parameters can appear in either order. The link does not grant access.

Following the link opens the resource in the existing GM workspace for a recipient with campaign write access or in the player workspace for a recipient with read-only campaign access, subject to the resource's own access rules. The browser address becomes the normal workspace URL; the shared link is an entry point, not a separate resource page.

## Component Showcase (dev-only)

Отдельная галерея публичных компонентов `@tdn/shared` для ручного изучения и проверки. Она не входит в remote entry, federation или deploy build.

- **CWD:** `apps/web`
- **Запуск:** `npm run dev:showcase --workspace @tdn/campaign`
- **Ожидаемый URL по конфигурации:** `http://127.0.0.1:4177/showcase.html` (не проверен запуском)

Изолированный Vite config — `apps/campaign/vite.showcase.config.ts`; root остаётся Campaign, host ограничен `127.0.0.1`, порт `4177` строгий. Чтобы проверить production-типы галереи, из `apps/web` используйте `npm run typecheck --workspace @tdn/campaign` (не запускалось в этой задаче). Если потребуется отдельная штатная сборка HTML Showcase, её можно предложить отдельно; build scripts и federation entry здесь не менялись.

Галерея использует `BrowserRouter`, настоящий `ThemeProvider` shared SDK и анонимный auth-context без `userId`. Поэтому ThemeProvider применяет выбранную тему и записывает временный ключ `themeConfig` только в localStorage отдельного Showcase origin; user settings API не вызывается. Это отдельное хранилище браузера и не меняет тему продуктивного Web. Общую ширину контейнера можно выбрать по §15.2: 280, 320, 390, 480, 640, 960 или 1440 px; это ширина области примеров, а не viewport устройства. Все игровые данные — статические образцы, без API, сети, backend и авторизации. Фактические Campaign character presentation components находятся в `workspace/character-display/` и не экспортируются из SDK; общие UI primitives остаются в `@tdn/shared`. UI-067/068 используют Campaign `PresentationRenderer` и `PresentationSurfaceFrame` с offline `ComputedSheet`.

### Реестр компонентов по UI-ID

| UI-ID | Точный компонент / пример | Интерактивность, параметры и состояния |
|---|---|---|
| UI-001 | `Button` — Buttons | Все `primary/secondary/outline/ghost/danger/link`, `small/default/large`, disabled, busy, длинная подпись |
| UI-002 | `IconButton` — Buttons | Действия edit/delete; disabled; канонические `small/medium/large`, ghost/secondary/danger из публичного API |
| UI-003 | `Input` — Forms | Контролируемый текст, `single-line`, длинное значение |
| UI-004 | `NumberInput` — Forms | Числовое поле с начальным значением |
| UI-005 | `Textarea` — Forms | `multiline`, rows=3, длинный текст |
| UI-006 | `Field` — Forms | Label, hint, error вокруг связанных контролов |
| UI-007 | `Select` — Forms | Контролируемый выбор из локальных опций |
| UI-008 | `Combobox` — Forms | Поиск, выбор и очистка; props `query/onQueryChange/value/onValueChange` |
| UI-009 | `SearchBar` — Forms | Контролируемый поиск |
| UI-010 | `Checkbox` — Forms | Controlled checked/change |
| UI-011 | `RadioGroup` — Forms | Выбор одного значения |
| UI-012 | `Switch` — Forms | Controlled checked/change |
| UI-013 | `SegmentedControl` — Forms | Переход между локальными сегментами |
| UI-014 | `Slider` — Forms | Controlled диапазон 0–100 |
| UI-015 | `Badge` — Navigation | Обычная и длинная подпись |
| UI-016 | `Avatar` — Navigation | Размеры 24/32/40/48/64 px; имя персонажа даёт accessible name |
| UI-017 | `Divider` — Navigation | Разделитель в группе инструментов |
| UI-018 | `ProgressBar` — Game | Процент выполнения; рядом resource sample |
| UI-019 | `TabBar` — Navigation | Роутерные tabs, controlled active id; `basePath` |
| UI-020 | `WorkspaceTab` — Navigation | Активная вкладка, callbacks activate/close |
| UI-021 | `NavigationListItem` — Navigation | Активная ссылка, tags и description |
| UI-022 | `GlobalSidebar variant="sidebar"` — Navigation | SDK sidebar в sample shell; анонимный auth callback |
| UI-023 | `NavigationTree` — Navigation | Вложенные узлы, длинная подпись |
| UI-024 | `NavigatorPanel` — Navigation | Контекстная панель внутри рабочей области |
| UI-025 | `Breadcrumbs` — Navigation | Путь кампании |
| UI-026 | `BottomNavigation` — Navigation | Router links; компонент видим только при SDK media query до 768px и измеряет реальный viewport |
| UI-027 | `OpenMaterialsList` — Navigation | Локальные строки; activate/close/add callbacks |
| UI-028 | `List` — Collections | Двухколоночный вариант, controlled selectable-композиция и группы с заголовками |
| UI-029 | `ListItem` — Collections | Default/compact density, meta и отдельное действие; selected/clickable управляет строкой |
| UI-030 | `EntityListItem` — Collections | Персонаж с метаданными |
| UI-031 | `DataTable` — Collections | Длинная ячейка и статусная метка |
| UI-032 | `Card` — Collections | Карточка с необязательным описанием |
| UI-033 | `EntityCard` — Collections | Кампания и длинное описание |
| UI-034 | `Section` — Composition | Смысловой раздел |
| UI-035 | `Accordion` — Composition | Раскрытие длинного текста |
| UI-036 | `PropertyList` — Composition | Пары label/value |
| UI-037 | `EntityReference` — Collections | Каноническая ссылка на персонажа |
| UI-038 | `Tooltip` — Overlays | Hover/focus на кнопке |
| UI-039 | `Popover` — Overlays | Контролируемое раскрытие |
| UI-040 | `DropdownMenu` — Overlays | Переименование и disabled пункт |
| UI-041 | `ContextMenu` — Overlays | Контекстная команда на sample surface |
| UI-042 | `ModalPortal` — Overlays | Открытие/закрытие диалога, footer action |
| UI-043 | `ConfirmationDialog` — Overlays | Локально подтверждаемое действие или отмена |
| UI-044 | `BottomSheet` — Overlays | Открытие/закрытие панели |
| UI-045 | `FullscreenEditor` — Overlays | Открытие, сохранение и отмена локального режима |
| UI-046 | `Drawer` — Overlays | Открытие/закрытие боковой панели |
| UI-047 | `MarkdownEditor` — States | Контролируемый локальный markdown, пара рядом `MarkdownViewer` |
| UI-048 | `GlobalSidebar variant="header"` — Navigation | Канонический SDK header variant |
| UI-049 | `Toolbar` — Composition | Toolbar с Button |
| UI-050 | `DropdownMenu` default — Overlays | Канонический default menu, без вымышленного OverflowMenu API |
| UI-051 | `Panel` — Composition | Workspace/default и compact density; header/toolbar slots |
| UI-052 | `PanelHeader` — Composition | Встроен в Panel/Inspector композицию; отдельный дубликат не создаётся |
| UI-053 | `Splitter` — Composition | Контролируемый разделитель, width callback |
| UI-054 | `DockTarget` — Composition | Состояние dragging с активной левой зоной и callbacks |
| UI-055 | `Inspector` — Composition | Read-only выбор и группа свойств |
| UI-056 | `ComponentPalette` — Composition | Группа, элементы и callback add |
| UI-057 | `EditorHierarchy` — Composition | Вложенное дерево |
| UI-058 | `PreviewCanvas` — Composition | Sample content |
| UI-059 | Campaign `Characteristic` (`workspace/character-display/`) — Game | Standard/compact; разные игровые значения |
| UI-060 | Campaign `CharacteristicList` через `PresentationRenderer` — Game | Список 3 полей с offline `ComputedSheet` |
| UI-061 | Campaign `CompositeIndicator` (`workspace/character-display/`) — Game | Sizes compact/medium; renderer демонстрирует large |
| UI-062 | Campaign `Resource` (`workspace/character-display/`) — Game | Sizes compact/medium/large; progress и secondary value |
| UI-063 | Campaign `ResourceGroup` (`workspace/character-display/`) — Game | Разные группы ресурсов |
| UI-064 | Campaign `CatalogView` (`workspace/character-display/`) — Game | Офлайн-наборы 0/1/обычный/много; list/table, дополнительные колонки и числовое количество в таблице; локальные поиск, сортировка и открытие записи, без API |
| UI-065 | SDK `EntityListItem` — Game | Используется как строка каталога; локальное открытие образца |
| UI-066 | Campaign `ViewGroup` (`workspace/character-display/`) — Game | Grid-группа с несколькими характеристиками; каталог показан во вложенной panel-группе |
| UI-067 | Campaign `PresentationSurfaceFrame` + `PresentationRenderer` — Game | Responsive header: identity без renderer и длинная identity с renderer, offline `ComputedSheet` |
| UI-068 | Campaign `PresentationSurfaceFrame` + `PresentationRenderer` — Game | Responsive card и page-примеры: read-only, локальное редактирование КБ/ресурса; offline `ComputedSheet` |
| UI-069 | `Spinner` — States | Размер 24; дополнительно loading StatePanel |
| UI-070 | `Skeleton` — States | Несколько геометрий |
| UI-071 | `StatePanel kind="empty"` — States | Канонический empty variant вместо отдельного EmptyState |
| UI-072 | `StatePanel kind="error"` — States | Канонический error variant вместо отдельного ErrorState |
| UI-073 | `InlineAlert` — States | Warning о несохранённых изменениях |
| UI-074 | `Notification` — States | Интерактивное success toast, локальный eventKey |

### List samples

UI-028 now shows `List` with `groups` (stable group `id`, React `heading`, and `children`) and the existing children-only form. Group headings are rendered as labelled semantic sections; row layout, grid, and divider rendering continue through the shared List renderer. `variant="selectable"` is a composition alias: consumers control `ListItem.selected` and supply `clickable/onClick`; `List` adds no selection state, click handling, or keyboard/listbox contract. The Showcase example changes its selected row through the ListItem's click/Enter/Space behavior. These interactions and responsive geometry have not been checked in a browser.

### Контракт документации и правила чтения примеров (§20)

Showcase в `src/showcase/Showcase.tsx` — интерактивный пример. Фактические Campaign character presentation components находятся в `workspace/character-display/` и не экспортируются из SDK; общие UI primitives и их типы остаются в `packages/shared/src/index.ts`. Для каждого примера назначение и callbacks видны в подписи/действиях выше; variants и размеры перечислены в registry. SDK контролы сохраняют собственную геометрию: галерея задаёт только внешнюю компоновку и изменяет ширину области примеров на точные размеры из §15.2 (280/320/390/480/640/960/1440 px). Формы используют Field/нативные control semantics; ссылки — Router; действия — button; decorative icons имеют aria-hidden семантику в SDK. Компонуйте shared контролы через их children/слоты (`Field`, `Panel`, `Toolbar`, `Section`), не вкладывайте интерактивные компоненты друг в друга. Не все spec-only названия являются отдельным export: canonical variants задокументированы выше, явные пропуски не выдаются за реализованные примеры.

- **Назначение и общий контракт:** каждый реестрный ID связан с точным SDK export либо явно названным canonical variant; соответствующие props/callbacks — публичный контракт в `packages/shared/src/index.ts` и типе компонента. Callback-ы галереи изменяют только локальный React sample. Необязательные slots/данные не подменяются локальной разметкой.
- **Buttons/forms:** `Button` — `variant=primary|secondary|outline|ghost|danger|link`, `size=small|default|large`, `busy/disabled`; `IconButton` — `size=small|medium|large`, варианты primary/secondary/danger/ghost и action `onClick` либо Router `to`. Form native inputs сохраняют native props; `Input/Select/Textarea` поддерживают явные `embedded/single-line/multiline`; `NumberInput` принимает string `value/onValueChange`; Select/Combobox дают выбор через `selectedValue/value` и callback. Field использует `htmlFor`, а потребитель связывает hint/error через `${id}-hint`/`${id}-error` в `aria-describedby`. Disabled/invalid показаны в форменном наборе.
- **Navigation/collections:** навигация использует настоящие Router links; `TabBar` — `tabs/basePath/activeTabId`, `SectionNav` — `items` и обязательное `aria-label`, `NavigationTree` — `nodes/expandedIds/onExpandedChange/onSelect`, `WorkspaceTab` и `OpenMaterialsList` принимают controlled callbacks. `BottomNavigation` зависит от viewport media query (≤768px). `List`/`ResourceGroup` отдают число колонок фактической ширине; DataTable — native `table/thead/tbody`, прокрутка принадлежит table wrapper. Для длинного значения оставлены естественные переносы, фиксированные PreviewSurface widths ограничены отдельным локальным overflow preview.
- **List:** `List` принимает обычные `children` либо `groups` (`id`, `heading`, `children`); группы рендерятся секциями с заголовком и прежней композицией строк. `variant="selectable"` — композиционный alias, выбором и доступностью управляют `ListItem.selected/clickable/onClick`; `List` не содержит состояния данных или keyboard controller. Showcase демонстрирует controlled строку и отдельные группы.
- **Composition/overlays:** `Panel`/`Card` имеют default/compact density и штатные header/toolbar/footer slots; `Accordion` — `open/defaultOpen/onOpenChange`; Inspector различает selection/read-only/error/empty; ComponentPalette сообщает выбор через `onAdd`; DockTarget показывает активную зону только в dragging state; Splitter публикует `onValueChange`. Popover имеет controlled `open/anchor/onOpenChange`; DropdownMenu/ContextMenu используют `MenuItem` callbacks; Dialog/BottomSheet/Drawer/FullscreenEditor оставляют управление open/close/save потребителю. Не создавайте вторую геометрию для menu/dialog.
- **Game/states:** Campaign character presentation components (`Characteristic`, `CharacteristicList`, `CompositeIndicator`, `Resource`, `ResourceGroup`, `CatalogView`, `ViewGroup`) реализованы в `workspace/character-display/` и не экспортируются из SDK; для общих UI primitives используется `@tdn/shared`. Renderer принимает `roots`, optional `sheet`, `sample` и `surface`; Showcase UI-067/068 использует настоящий Campaign `PresentationRenderer`/`PresentationSurfaceFrame` с offline `ComputedSheet` в read-only и локально редактируемых примерах, не sample-ветвь редактора. Responsive header/card examples включают пустую identity-шапку и длинную шапку с renderer; page examples показывают чтение и локальное редактирование КБ/ресурса. В каталоге фактический контракт `items/layout/toolbar/header/emptyState`: list mode использует SDK `EntityListItem`, table mode передаёт `thead` и строки через `items[].content`, включая дополнительную категорию/свойства и числовое количество. Выбор офлайн-набора 0/1/обычный/много, поиск, сортировка и открытие записи меняют только локальный controlled state; открытие показывает `ModalPortal`, ничего не создавая и не записывая, API не вызывается. StatePanel `kind=loading|empty|error|info`, InlineAlert variant и Notification kind сохраняют свои state/ARIA semantics; временное уведомление не заменяет inline recovery-action.
- **Адаптация, границы и доступность:** общие контейнерные размеры представлены отдельно от viewport; это ручная ширинная настройка, не автоматический responsive test. SDK-адаптация не переопределяется CSS; локальные стили задают только layout showcase, а фиксированная ширина renderer ограничена scroll region. Сохраняются настоящие `<button>`, ссылки React Router, label/control association, fieldset/legend, aria labels, keyboard context menu, tooltip render-slot association и нативное dialog поведение SDK. Нефункциональные/невидимые viewport состояния нельзя подтвердить без браузера. Контраст custom theme здесь не оценивается и не считается WCAG-сертификацией.

Кампания — Module Federation remote, который монтирует Hub. У неё нет отдельного HTML-приложения или собственного bootstrap авторизации и сессии. Hub передаёт полный shared auth-контракт; сервисы кампании используют общий authenticated request transport.

Hub проверяет BFF session и наличие профиля TDN до показа маршрутов кампании. Вход в IdP и создание профиля TDN — отдельные шаги. Если профиля нет, Hub показывает `CompleteProfile` поверх текущего URL и после создания профиля продолжает исходный маршрут.

## Сборка и preview

Из корня репозитория запустите сборку remote в watch-режиме, а во втором терминале — статический preview:

```bash
npm --prefix apps/web run dev --workspace @tdn/campaign
npm --prefix apps/web run preview --workspace @tdn/campaign
npm --prefix apps/web run build --workspace @tdn/campaign
```

Для локальной разработки preview раздаёт federation assets на `http://localhost:3000`; это локальный preview port, не опубликованный Docker port. Production remote assets маршрутизирует отдельный Web proxy из runtime env; remote URL не вшивается в Hub build. Это не standalone интерфейс кампании. Hub локально запускается отдельно на `http://localhost:3004`, владеет BFF session, а runtime config генерируется Web proxy.

Общий transport отправляет cookie credentials и CSRF header BFF для unsafe запросов. Ошибочные API-запросы автоматически не повторяются. Выход инициируется shared auth-клиентом: он удаляет локальную BFF session, затем выполняет верхнеуровневый переход через одноразовую BFF logout-ссылку для OIDC logout в IdP. Успешный POST сам по себе не гарантирует, что браузер дошёл до IdP и завершил SSO. Подробности callback и настройки Keycloak — в [README BFF](../../../../apps/bff/web/README.md).

[Публичная HTML-документация](../../../../docs/api/index.html)

## Каталог кампании

Главный каталог в GM- и player-пространствах показывает общий каталог кампании с вкладками «Предметы» (`/gm/catalog/items`, `/player/catalog/items`) и «Навыки» (`/gm/catalog/skills`, `/player/catalog/skills`) внутри текущей кампании. Маршруты `/gm/catalog` и `/player/catalog` перенаправляют на `/gm/catalog/items` и `/player/catalog/items` соответственно. Каждая вкладка показывает доступные пользователю записи своего типа в свёрнутых разделах общих групп; записи без членства показываются в «Без группы». Атрибуты видны компактными тегами с объединёнными значениями повторяющихся атрибутов; содержимое для тегов загружается по мере раскрытия разделов. В каталоге запись, входящая в несколько групп одной ветки, показывается в наиболее глубокой из них; способ включения не влияет. Между независимыми ветками повторения сохраняются. Это правило отображения Web, конфигурация и серверные составы групп не меняются. Создание из соответствующей вкладки сразу открывает форму предмета или навыка без выбора типа. Поиск действует по всему текущему каталогу, а компактные иконки позволяют раскрыть или свернуть все отображаемые разделы; выбор группы как фильтр главного каталога не используется. При открытии записи Web отдельно читает её метаданные и содержимое; автор может редактировать свою запись, а GM с правом управления — создавать записи и менять видимость.

Определение каталога открывается в режиме просмотра, а переход к редактированию выполняется явной командой и зависит от прав. В просмотре GM видит сведения определения, настройки и характеристики раздельно; player не показываются политика количества, видимость и уровни редактирования характеристик. Владелец собственного определения может редактировать его отдельно от личной записи; для предмета расширенные настройки доступны в свёрнутом разделе. Личная запись персонажа также сначала открывается для просмотра: её количество и характеристики редактируются после явного перехода, а сброс характеристики остаётся ожидающим сохранения, пока пользователь не сохранит или не отменит его. При добавлении из каталога сначала выбирают запись, затем работают с её карточкой; при создании своей записи основные характеристики относятся к персонажу, а базовые характеристики и настройки предмета находятся в раскрываемых настройках. Отдельное редактирование исходного определения владельцем изменяет каталог, но не количество или личные характеристики персонажа.

GM также может редактировать общую схему типизированных атрибутов и конфигурацию групп. Схема сохраняет неактивные атрибуты и ключи вариантов; варианты групп и условия не раскрывают служебные идентификаторы в интерфейсе. Записи схемы и групп используют собственные серверные ревизии и явное восстановление после конфликтов или неизвестного результата записи. Каталог не включает управление ценой, экипировкой или автоматическими эффектами.

В листе персонажа мастера доступны встроенные сервисные вкладки «Инвентарь» и «Навыки» (`/gm/characters/:characterId/inventory` и `/gm/characters/:characterId/skills`). Они показывают личные записи персонажа независимо от назначенных игровых страниц: записи можно искать, открывать и просматривать; при подтверждённом праве записи их можно добавлять, создавать и редактировать. Игроку эти GM-сервисные маршруты недоступны; отдельные вкладки личного инвентаря и навыков в его листе пока не подключены. Эти вкладки не заменяют каталог кампании и не добавляют управление экипировкой или эффектами.

## Campaign calendar

The GM opens the same Calendar tab from World or Adventure. Players open Calendar as a separate section after World. Both roles can view the current date and browse months. A GM with confirmed write permission can create or edit calendar rules, delete the calendar, set an exact date, or shift the saved date by one day or a signed number of days. The rules editor uses editable weekday and month rows with Save and Cancel at the top. After a write conflict or an uncertain result, further writes remain blocked until the GM explicitly rereads the calendar; a rejected shift keeps its input available for correction.

## Quests and promises

The GM opens **Adventure** after **World**. Players open **Quests and Promises** after **Calendar**. In Adventure, records appear under separate **Quests** and **Promises** branches in the searchable navigation tree. Each branch has its own add action for a GM with write permission. Selecting a record opens or focuses its work tab; there is no separate GM list page. A GM with write permission opens status management from the navigator header menu. A player's journal uses the current playable character's scope. Opening a journal from another character's sheet is read-only and scoped to that inspected character; it does not change the playable character.

The journal lists quests and promises with independent kind and open/closed filters. Permitted users can create, edit, close, reopen, and delete records. Closing or reopening a record does not change its status. The GM manages the campaign's shared status labels from the journal; eligible record managers can assign or clear a label.

With a configured calendar, record editors can set, replace, or clear a live deadline using the saved calendar date rules. Without a calendar, records can still be saved without a deadline. Details distinguish **No deadline** from **Former deadline**; historical text comes from the server and is not scheduled. Calendar days show accessible live-deadline titles for the GM or current playable character, mark closed records in text, and open the same record detail. Returning from a player calendar link restores the originating calendar context and focus.

If calendar rule changes are blocked by live deadlines, the GM sees the blocking records and dates and can open their existing work tabs. The unsaved calendar draft remains available for an explicit retry after those records are corrected. The calendar deletion confirmation explains that live deadlines become historical text; those dates no longer appear as calendar entries. Record revision conflicts and uncertain write results require an explicit reread before retry; writes are not replayed automatically.
