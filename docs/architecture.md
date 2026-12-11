# Архитектура TDN

Карта описывает систему по исходникам и конфигурации в репозитории. Она не подтверждает состав конкретной установки или состояние её миграций.

## Кто за что отвечает

Обычный браузерный запрос идёт из Web через BFF и API Gateway в предметный сервис. Внешний клиент, в том числе TDN MCP, обращается к API Gateway без браузерного BFF. Web proxy раздаёт Hub, remotes и их публичную runtime-конфигурацию; это не API Gateway и он не проксирует BFF.

| Компонент | Ответственность и данные |
| --- | --- |
| [Web](../apps/web/README.md) | Hub владеет навигацией, темой и браузерной интеграцией с BFF; campaign, profile и login — remotes. Общие элементы и правила их использования описаны в [Web CONTRIBUTING](../apps/web/CONTRIBUTING.md). |
| [Web BFF](../apps/bff/web/README.md) | Ведёт браузерную сессию (Redis), хранит OAuth-токены на сервере и передаёт API-запросы в Gateway. Для управления PAT обращается напрямую в Account Service. Не владеет профилем и правами кампании. |
| [API Gateway](../apps/backend/api-gateway/README.md) | Публичная граница HTTP API. Проверяет токен через Account Service, применяет ограничения PAT к маршруту и методу, передаёт Campaign Service проверенный `X-Subject`. Публикация маршрута не заменяет проверку предметных прав. |
| [Account Service](../apps/backend/account-service/README.md) | Связывает внешнюю идентичность OIDC с внутренним ID аккаунта, проверяет токены и управляет PAT; хранит свои данные в отдельной базе MySQL. ID аккаунта — не профиль. |
| [Users Service](../apps/backend/users-service/README.md) | Хранит профиль в MySQL, настройки — в MongoDB. При создании профиля через Gateway ID берётся из проверенного контекста, а не из тела запроса клиента. |
| [Campaign Service](../apps/backend/campaign-service/README.md) | Владеет данными и правами кампании: SQL-метаданными и связями, документами MongoDB и файловыми Markdown-материалами. Redis используется для работы с результатами операций. Сервис сам решает, разрешено ли предметное действие проверенному субъекту. |
| [TDN MCP](../apps/tdn-mcp/README.md) | Отдельный клиент Gateway с PAT. Предоставляет инструменты, но не хранит данные кампании и не выдаёт предметные права. |

Для конфигурации установки см. [deploy](../deploy/README.md); для топологии запуска из исходников — [backend Compose](../apps/backend/docker-compose.yaml) и [Web Compose](../apps/web/docker-compose.yaml).

## Где искать действующие правила и контракты

- **Кампании, участники, персонажи, листы и назначения:** [индекс Campaign API](../apps/backend/campaign-service/docs/README.md), [права ресурсов](../apps/backend/campaign-service/docs/permissions.md) и [Web-сценарии кампании](../apps/web/apps/campaign/README.md).
- **Общий каталог и записи персонажа, шаблоны, формулы, представления и материалы мира:** тематические разделы того же [индекса](../apps/backend/campaign-service/docs/README.md). При изменении чтения проверяйте права и публикацию, при изменении записи — область ревизии и правила неопределённого результата, при удалении — обработку зависимостей.
- **Публичная доступность и транспорт:** [маршруты Gateway](../apps/backend/api-gateway/configs/routes.yaml), [политика PAT](../apps/backend/api-gateway/README.md) и [Campaign API через Gateway](../apps/backend/campaign-service/docs/gateway.md). Наличие контроллера само по себе не означает, что маршрут доступен через Gateway.
