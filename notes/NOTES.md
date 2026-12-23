## 1. Контекст

- **Симптом (`Catalog -> Full-Stack Cohort: Live Track -> Live sessions`):** у стані відкритого розкладу гальмує весь застосунок — меню відкриваються із затримкою, текст у пошуку з'являється ривками.
- **Спостереження:** при першому вході лаг неочевидний візуально, але помітний у профайлері та Task Manager.

## 2. Базові метрики (до змін)

- **Firefox Task Manager (у спокої):** `http://localhost (24096)` — **26% CPU**, **299 МБ RAM**.

![Firefox Task Manager до змін: 26% CPU та 299 МБ RAM](./baseline-firefox-task-manager.png)

- **React DevTools Profiler (Ranked):** щосекунди рендеряться `LiveSessionsPage` (`2 ms`) і десятки `DayStrip` (**12, 11, 7, 7, 3, 2×4, 1 ms** — ~49 ms сумарно).

![React DevTools Profiler (Ranked) до змін](./baseline-react-profiler-ranked.png)

## 3. Виявлені причини

1. **Масове створення `Intl` у рендері (`schedule.ts`):** `formatHour`, `formatStartsIn`, `formatEndsIn`, `formatEndedAgo` щоразу інстанціювали `new Intl.DateTimeFormat` / `RelativeTimeFormat` (~960+ викликів за рендер через 24 клітинки `DayStrip` × 40 сесій).

2. **Щосекундний рендер усієї сторінки:** `useSchedule` -> `useNow()` (`clock-store.ts`) тригерить рендер `LiveSessionsPage`, а нестабільні пропси ламають `memo(SessionRow)` і щосекунди проганяють усі `DayStrip` та `SessionActions`.

## 4. Виконані кроки та заміри

1. **Базові тести (до оптимізацій):**
   - `schedule.test.ts` (14 unit-тестів) + `live-sessions-page.test.tsx` (5 інтеграційних тестів із MSW) — перевіряють фази, countdown, `Live now`, пошук, `Join` і polling.
   - `test` (**19/19**), `typecheck`, `lint` — без помилок.

2. **Кешування `Intl` у `schedule.ts`:**
   - Винесли 5 форматувальників у модульні константи; `test` (**19/19**), `typecheck`, `lint` — ОК.
   - **Після зміни:** `DayStrip` у Profiler впав із **12/11/7 ms** до **1 ms**; CPU у Firefox впав до **9–10%**, але зі сплесками до **20%** кожні кілька секунд (через щосекундні рендери таблиці та 5-секундний polling).

![React DevTools Profiler (Ranked) після кешування Intl](./after-intl-react-profiler-ranked.png)

3. **Оптимізація `DayStrip` (`day-strip.tsx`, без змін у `session-row.tsx`):**
   - Додали `day-strip.test.tsx` (5 тестів) -> `test` (**24/24**), `typecheck`, `lint` — ОК.
   - Загорнули `DayStrip` у `memo(..., areDayStripPropsEqual)` із перевіркою поточної години (`activeHourAt`), закешували `dayStart` і 24 слоти дня (`useMemo`), замінили `cn()` (`twMerge`) у циклі на 4 статичні константи класів.
   - **Після зміни (Firefox Task Manager):** різкі сплески зникли, навантаження тримається в межах **8–15% CPU** (залишок дає щосекундний рендер `LiveSessionsPage` / `SessionRow` через `useNow()`).

4. **Ізоляція підписок на таймер і стабілізація пропсів (`use-schedule.ts`, `session-row.tsx`, `next-session-banner.tsx`, `session-actions.tsx`, `day-strip.tsx`, `live-sessions-page.tsx`):**
   - Додали `use-schedule.test.ts` (2 тести) і розширили `live-sessions-page.test.tsx` (до 7 тестів: секундний декремент countdown, перехід `Live now -> Finished`, меню дій) -> `test` (**28/28**), `typecheck`, `lint` — ОК.
   - `useSchedule` підписано лише на переходи фазових меж `startsAt`/`endsAt` (`countPassedTransitions`), прибравши щосекундний ререндер `LiveSessionsPage`.
   - Секундні оновлення перенесено в листові компоненти `NextSessionCountdown` та `SessionTiming` (`useClockStore` з `Object.is` за відформатованим рядком), `DayStrip` читає лише активну годину з `useClockStore`, `SessionActions` і `NextSessionBanner` обгорнуто в `memo`, а в `SessionRow` передаються стабільні `session`, `phase`, `handleJoin` (`useCallback`) і `ROW_STYLES`.
   - **Після зміни (Firefox Task Manager у спокої):** навантаження швидко спадає до **0,033% CPU** та **260 МБ RAM** (проти початкових **26% CPU** та **299 МБ RAM**).

![Firefox Task Manager після ізоляції таймерів: 0,033% CPU та 260 МБ RAM](./after-clock-isolation-firefox-task-manager.png)

## 5. Використання AI та відхилені пропозиції

- **Інструменти:** Antigravity (агент у редакторі для read-only аналізу кодової бази, написання тестів та ітеративних змін) і Gemini (для планування методології вимірювань, пріоритизації гіпотез та структурування звіту).
- **Підхід:** замість запиту «пофікси перформанс» агент спочатку виконав read-only дослідження та сформував список із 6 гіпотез із посиланнями на код. Далі зміни вносилися ітеративно (по одній гіпотезі за раз) із обов'язковою перевіркою через тести (`pnpm test`, `typecheck`, `lint`) та повторними замірами у Firefox Task Manager і React DevTools Profiler.

### Що запропонував AI і було прийнято

1. **Кешування `Intl.DateTimeFormat` / `Intl.RelativeTimeFormat`** на рівні модуля в `schedule.ts` (найшвидший виграш на CPU).
2. **Оптимізація `DayStrip`** (`memo` з порівнянням за активною годиною, кешування слотів, заміна `cn()`/`twMerge` у циклі на статичні класи).
3. **Ізоляція підписки на таймер (`useClockStore`)** у листові компоненти (`NextSessionCountdown`, `SessionTiming`, `DayStrip`) та стабілізація пропсів `SessionRow`.
4. **Покриття регресійними тестами** перед і після кожного кроку (кількість тестів зросла з 19 до 28).

### Що запропонував AI, але я відхилив (і чому)

1. **Додати `debounce` (300 мс) на поле пошуку (`live-sessions-page.tsx`)** — _відхилено_, оскільки `debounce` лише маскує повільний рендер і погіршує відчуття миттєвого відгуку. Після усунення основних вузьких місць (`Intl` + ізоляція `useNow`) фільтрація 40 рядків працює плавно без штучної затримки.
2. **Окремий рефакторинг 40 інстансів `DropdownMenu` (`SessionActions`)** — _відхилено_, бо затримка відкриття меню була наслідком забитого Main Thread, а не проблемою самого Radix DropdownMenu. Після стабілізації пропсів і мемоїзації `SessionActions` меню відкривається миттєво.
3. **Виправлення N+1 SQL-запитів у `LiveSessionsService.listForCourse` (40 запитів `findAttendance` кожні 5 с)** — _відхилено в межах цього завдання_, оскільки асинхронний polling раз на 5 с не блокує Main Thread браузера і не є причиною симптомів із тікета. Зафіксовано як пріоритет для наступного кроку.
4. **Видалення CSS-анімації `animate-ping` на бейджі `Live now` та зміни у фоновому polling сповіщень (20 с)** — _відхилено_, бо `animate-ping` працює на рівні композитора (мінімальний вплив на Main Thread) і є частиною UI-індикації, а polling раз на 20 с не впливає на щосекундні фризи.

## 6. Чому саме такий порядок змін

1. **Спочатку — тести:** зафіксували поточну поведінку, щоб гарантовано не зламати countdown, `Live now`, пошук і polling.
2. **Далі — кешування `Intl`:** найбільший ефект за мінімальний диф (1 файл), одразу прибрав ~960 важких інстанціювань за рендер.
3. **Потім — `DayStrip`:** у React Profiler саме `DayStrip` був найважчим компонентом (до 12 ms на рядок), тому оптимізували його ізольовано перед зміною архітектури таймера.
4. **Наостанок — ізоляція `useNow` і стабілізація пропсів:** наймасштабніша архітектурна зміна (6 файлів), яка повністю прибрала щосекундні рендери сторінки і звела навантаження в спокої до 0,033% CPU.

## 7. Що б я зробив далі, якби мав більше часу

- **Виправити N+1 на бекенді (`LiveSessionsService.listForCourse`):** замінити 40 паралельних `findAttendance` на один batch-запит (`IN (...)`) або `LEFT JOIN`, щоб розвантажити PostgreSQL при масштабуванні кількості студентів.
- **Перехід із polling на WebSockets (або SSE):** замість періодичного опитування API кожні 5 секунд налаштувати WebSocket-з'єднання для миттєвої доставки змін розкладу, статусів сесій (`Live now` / `Finished`) та кількості учасників без зайвих HTTP-запитів. _(Якщо потрібен лише односторонній потік оновлень від сервера — легшою альтернативою може бути SSE)._
