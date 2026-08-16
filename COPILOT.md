# Mover Platform — Copilot Instructions

## Project identity

- Название: Mover Platform
- Продукт: Telegram-сервис для заказа грузчиков и разнорабочих в Москве и Московской области.
- Основной сценарий: клиент создаёт заказ в Telegram → администратор видит заказ → назначает исполнителя → исполнитель выполняет работу → заказ закрывается → клиент оставляет отзыв.

## Current repository status

Проект уже существует и частично реализован. Не создавать новый проект и не переписывать архитектуру целиком.

Что уже есть:
- monorepo
- backend foundation
- Telegram Mini App foundation
- admin panel foundation
- Prisma schema
- database migrations
- shared packages
- production build

### Audit principle

Перед изменениями необходимо:
1. изучить существующий код в связанной области;
2. определить зависимости и patterns;
3. использовать готовые спеки, DTO, services, Prisma models, enums, routes и UI-компоненты;
4. вносить минимально необходимое изменение.

## Core business rules

### User roles

- CLIENT
- WORKER
- ADMIN

### Client requirements

Клиент должен иметь возможность:
- авторизоваться через Telegram;
- выбрать услугу;
- выбрать количество работников;
- выбрать дату и время;
- выбрать длительность;
- указать адрес;
- указать комментарий;
- увидеть предварительную стоимость;
- создать заказ;
- получить номер заказа;
- видеть статус заказа;
- видеть историю заказов;
- получать Telegram-уведомления;
- оставить отзыв;
- повторить прошлый заказ.

UX principle: максимально быстро, без лишнего текста, минимум шагов.

### Worker requirements

- Telegram auth;
- создать профиль;
- указать имя и телефон;
- указать услуги и районы работы;
- видеть доступные заказы;
- открыть детали заказа;
- принять заказ;
- видеть свои заказы;
- начать и завершить работу;
- видеть историю заказов;
- получать Telegram-уведомления.

### Admin requirements

- Dashboard;
- список заказов и детали заказа;
- информация о клиенте и исполнителях;
- назначение исполнителя;
- смена статуса заказа;
- создание/редактирование услуг;
- управление базовыми ценами;
- просмотр отзывов;
- выявление проблемных заказов.

## Order model and lifecycle

Использовать существующую модель заказа и существующие статусы. Не создавать параллельную систему статусов.

Основной lifecycle:

NEW → SEARCHING_WORKERS → WORKERS_ASSIGNED → WORK_STARTED → WORK_COMPLETED → CLOSED

Допустимый аварийный статус:
- CANCELLED

## Pricing

На MVP использовать базовую модель:

base_price × workers × hours

Архитектура должна допускать расширение в будущем, но на MVP не усложнять pricing engine.

Планируемые расширения позже:
- срочность;
- Московская область;
- ночные часы;
- дополнительные услуги;
- коэффициенты;
- расстояние;
- этаж;
- тяжелые предметы.

## Telegram integration

Нужно реализовать:
- Telegram authentication;
- Telegram Mini App;
- Telegram Bot;
- уведомления клиента;
- уведомления исполнителя;
- уведомления администратора.

Основные уведомления:
- Client: заказ создан, исполнитель назначен, работа началась, заказ завершён, просьба оставить отзыв;
- Worker: новый доступный заказ, заказ назначен, напоминание о заказе, статус заказа;
- Admin: новый заказ, заказ без исполнителя, изменение статуса, проблемный заказ.

## MVP priority

Приоритет разработки:
1. Backend/API
2. Order domain
3. Client order flow
4. Admin order management
5. Worker flow
6. Telegram integration
7. Notifications
8. Reviews
9. Tests
10. UX polish
11. Production hardening

## Explicitly do not implement yet

Не реализовывать до успешного MVP:
- сложный автоматический dispatch;
- онлайн-платежи;
- реферальную систему;
- сложную аналитику;
- микросервисную архитектуру;
- сложную геолокацию;
- enterprise-функции.

Сначала доказать, что основной бизнес-сценарий работает.

## Core business flow

CLIENT
↓
Telegram
↓
создаёт заказ
↓
ORDER NEW
↓
ADMIN видит заказ
↓
ADMIN назначает WORKER
↓
WORKER получает уведомление
↓
WORKERS_ASSIGNED
↓
WORK_STARTED
↓
WORK_COMPLETED
↓
CLOSED
↓
CLIENT оставляет REVIEW

Этот сценарий должен работать end-to-end.

## Database rules

- Использовать существующую Prisma schema.
- Не удалять существующие сущности только потому, что они пока не используются.
- Не создавать дубликаты моделей.
- Перед изменением Prisma:
  1. изучить existing schema;
  2. проверить relations;
  3. проверить migrations;
  4. добавить только действительно необходимые изменения.

## Security requirements

Обязательно:
- Telegram auth validation;
- RBAC;
- backend validation;
- DTO validation;
- API protection;
- корректная обработка ошибок;
- secrets only through environment variables;
- не коммитить реальные secrets;
- не доверять данным от клиента;
- проверять права пользователя на backend.

## Code quality requirements

Код должен быть:
- понятным;
- типизированным;
- поддерживаемым;
- модульным;
- без дублирования;
- без ненужной сложности.

Использовать strict TypeScript.

Не оставлять критические TODO.
Не создавать фиктивные API ради вида.

## Testing requirements

После каждого крупного изменения проверять:
- typecheck;
- build;
- tests.

Особое внимание:
- создание заказа;
- изменение статусов;
- permissions;
- назначение исполнителя;
- завершение заказа;
- pricing.

## UI/UX requirements

### Mini App
- mobile-first;
- современный интерфейс;
- минимум шагов;
- большие понятные кнопки;
- понятные статусы;
- loading states;
- empty states;
- error states.

### Admin
- максимально функциональный;
- простая навигация;
- понятный список заказов;
- быстрые действия.

Не тратить время на декоративные элементы до того, как основной flow работает.

## Development rules

Перед изменением существующего кода:
1. изучить связанный код;
2. определить зависимости;
3. использовать существующие patterns;
4. внести минимально необходимое изменение.

Правила:
- не переписывать файлы полностью, если достаточно изменить часть;
- не удалять существующую рабочую функциональность;
- не менять package manager;
- не менять архитектуру без необходимости.

## Work mode

Нужно провести аудит текущего repository и затем последовательно реализовать roadmap.

Цель аудита:
1. что уже работает;
2. что частично реализовано;
3. что отсутствует;
4. какие есть ошибки;
5. какие архитектурные риски;
6. что требуется для MVP.

После аудита составить краткий roadmap и затем последовательно реализовать его.

После каждого крупного блока:
- проверить код;
- typecheck;
- build;
- tests;
- исправить ошибки.

## Final MVP definition

MVP считается готовым только тогда, когда реальный тестовый пользователь может пройти полный путь:

Telegram
→ авторизация
→ создание заказа
→ заказ появляется в Admin
→ Admin назначает Worker
→ Worker получает заказ
→ Worker начинает работу
→ Worker завершает работу
→ заказ закрывается
→ клиент получает уведомление
→ клиент оставляет отзыв.

Не считать MVP готовым, пока этот сценарий не работает end-to-end.

## Tech stack

Использовать существующий стек проекта.

Основные технологии:
- TypeScript
- NestJS
- React
- Vite
- PostgreSQL
- Prisma
- pnpm
- Turborepo
- Telegram Bot API
- Telegram Mini App

## Implementation strategy for this repository

- Сначала понять, что уже существует в backend, mini app, admin, Prisma.
- Не создавать новые сущности и маршруты, если есть уже близкий аналог.
- Для нового функционала расширять существующие modules и services минимально.
- Для UI слоёв держать flow простым и линейным; основное внимание — заказ + статусы + уведомления.
- Проверять каждую итерацию на типах и сборке, не ждать финального релиза.

## Decision policy for AI coding assistant

- Prefer existing patterns over new abstractions.
- Prefer minimal edits over full rewrites.
- Prefer correctness and business flow over extra features.
- Prefer explicit validation and RBAC checks over trusting client data.
- Prefer reuse of Prisma models, enums, and existing services over duplicating schemas.
- If a feature is not required for MVP, do not implement it yet.

## Delivery gate

Before calling the work complete, ensure:
- backend supports order creation and status changes;
- admin can see and assign orders;
- worker can accept and complete assigned orders;
- Telegram notifications are triggered for required stages;
- client can review completed order;
- typecheck/build/tests pass;
- entire flow is demonstrable by a manual end-to-end test.
