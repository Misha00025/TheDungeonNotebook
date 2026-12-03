# Переносимый backend

Этот Compose-файл разворачивает штатный backend, включая BFF. Это не Web, Keycloak и не новая платформа. `docker-compose.yaml` можно разместить в любом каталоге сервера; рядом с ним создайте `.env` в редакторе по образцу `.env.example`. Исходники и checkout на сервере не нужны. Все bind-пути относительны каталогу YAML. MySQL-инициализация встроена в Compose; файлы из `apps/` не требуются.

Нужен Docker Compose v2 с поддержкой `configs.content` (начиная с v2.23.1). Compose не собирает и не доставляет application images: образы должны уже присутствовать на Docker host. Имена образов соответствуют каталогу сборки:

| Сервис | Образ |
| --- | --- |
| users-service | `backend-users-service:latest` |
| campaign-service | `backend-campaign-service:latest` |
| account-service | `backend-account-service:latest` |
| api-gateway | `backend-api-gateway:latest` |
| bff-web | `tdn-bff-web:latest` |

Для этих образов по умолчанию задана политика `never`: используются уже имеющиеся локальные образы. При необходимости оператор может выбрать другую политику через `APP_PULL_POLICY` в `.env`.

## Настройки и файлы

Статическая топология сервисов и container paths заданы в Compose. `.env` предназначен для паролей, ключей, имён баз данных, опубликованных host-портов, внешних origins и выбранных оператором эксплуатационных настроек. Обязательные пароли и ключи в образце оставлены пустыми: задайте их до запуска. `ACCOUNT_SERVICE_KEY`, `INTERNAL_SERVICE_KEY` и `PAT_MANAGEMENT_KEY` — отдельные ключи, каждый не короче 32 байт согласно текущему контракту. Перед обновлением штатного backend Compose оператор должен задать новый случайный `PAT_MANAGEMENT_KEY` в `.env`: Account и BFF используют его для частного управления PAT; не переиспользуйте ключи Gateway. Оператор также может выбирать `APP_PULL_POLICY`, `ACCOUNT_SERVICE_TIMEOUT_SECONDS`, `BFF_REDIS_APPENDONLY`, `CAMPAIGN_OPERATIONS_KEY_PREFIX` и `CAMPAIGN_OPERATIONS_RETENTION`; это параметры эксплуатации, а не адреса внутренних сервисов.

Campaign Service использует внутренний `campaign-redis` только в сети backend. Redis включает AOF, `noeviction` и healthcheck; Campaign запускается после готовности Redis. Данные Redis сохраняются в `./data/campaign-redis` рядом с Compose-файлом. Не удаляйте этот каталог при пересоздании контейнера. Redis не публикует host-порт и отдельная аутентификация в этом bundle не настроена.

Настройки внешнего IdP и BFF client заранее не создаются и должны быть предоставлены оператором. Account настраивается в `config/account/accounts.json` через `Oidc.Providers` (issuer и audiences); BFF — в `config/bff/appsettings.json` через `Oidc.Authority`, `Oidc.ClientId`, `Oidc.ClientSecret` и `Bff.ClientAuthentication`. BFF использует внешний OIDC как единственный вход. Пользовательские поля Keycloak — внешний контур и в этот Compose не входят.

Entrypoints Account и BFF создают соответствующие JSON-файлы из templates внутри образов при запуске контейнеров. `config/account/accounts.json` появится, когда запустится Account; пока Account provider пуст, сервис может не пройти startup validation и блокировать зависящие сервисы. `config/bff/appsettings.json` появится при запуске BFF. Нет гарантии, что оба файла созданы после одного незавершившегося первого запуска. Файлы можно заранее подготовить или редактировать обычным редактором.

Каталоги данных, конфигурации, ключей и логов располагаются рядом с Compose-файлом и создаются bind mounts или entrypoints. Для нескольких экземпляров используйте разные каталоги и значения `COMPOSE_PROJECT_NAME`, `GATEWAY_PORT` и `BFF_PORT` в их `.env`. Compose самостоятельно изолирует project-scoped ресурсы; здесь нет фиксированного имени проекта, `container_name` или named volumes.

Если включена проверка исторических group JWT в Account, нужен существующий `public.pem` и настройка `LegacyGroups.PublicKeyPath`. `private.pem` backend больше не нужен: новые групповые токены этот контур не выдаёт. Существующие файлы не удаляются.

MySQL выполняет init-скрипты при пустом `data/mysql`. Существующая база не переинициализируется, а изменение паролей в `.env` само по себе не меняет пароли уже существующих пользователей базы.

Запуск и остановка выполняются из каталога установки:

```sh
docker compose up -d
docker compose down
```
