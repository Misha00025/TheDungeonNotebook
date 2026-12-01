# Переносимый MCP

Каталог содержит только runtime Compose-конфигурацию: образ собирается отдельно, а на Docker host не нужны checkout исходников, Python или uv. Контейнер обращается к Gateway по HTTPS и не хранит локальное состояние.

## Собрать и доставить образ

В checkout проекта на машине сборки выполните:

```sh
make build-tdn-mcp IMAGE_TAG=2026-12-01
docker save tdn-mcp:2026-12-01 | gzip > tdn-mcp-2026-12-01.tar.gz
```

Перенесите архив на Docker host и загрузите его:

```sh
gzip -dc tdn-mcp-2026-12-01.tar.gz | docker load
```

Затем перенесите только каталог `deploy/mcp` на целевой host. В `MCP_IMAGE` можно указать полное имя образа с registry, если он используется; публикация образа в registry этой инструкцией не выполняется.

## Настроить и запустить

Перейдите в каталог `mcp` на целевом host. Создайте `.env`, не затирая существующий:

```sh
test -e .env || cp .env.example .env
```

Укажите в `.env` фактический HTTPS URL Gateway, доступный из контейнера. `localhost` внутри MCP-контейнера означает сам контейнер, а не Docker host. Укажите доставленный тег в `IMAGE_TAG`, если он отличается от `latest`.

Создайте файл PAT без показа токена в терминале и без записи его в историю команд:

```sh
mkdir -p secrets
read -rsp "TDN PAT: " TDN_PAT_VALUE
printf '\n'
printf '%s' "$TDN_PAT_VALUE" > secrets/tdn_pat
unset TDN_PAT_VALUE
chmod 600 secrets/tdn_pat
```

Файл должен читаться пользователем контейнера. На Linux задайте UID/GID владельца файла в окружении команды Compose: значения, экспортированные в shell, имеют приоритет над дефолтами `.env`.

```sh
export MCP_UID="$(id -u)"
export MCP_GID="$(id -g)"
docker compose config
docker compose up -d
```

`docker compose config` показывает runtime-конфигурацию и путь к PAT, но не содержимое PAT. Не публикуйте его вывод вместе с секретами окружения.

MCP слушает порт `8000` внутри контейнера. `MCP_PORT` меняет только host-side port; публикация привязана к `127.0.0.1`, поэтому AI-клиент, подключающийся к `http://127.0.0.1:${MCP_PORT:-8000}/mcp`, должен работать на том же host. Не меняйте bind address на `0.0.0.0` для публикации в сеть. SDK Host и Origin проверки остаются включены; списки разрешённых значений настраиваются через `MCP_ALLOWED_HOSTS` и `MCP_ALLOWED_ORIGINS`.

## Обновление и откат

Для обновления соберите и доставьте новый тег, измените `IMAGE_TAG` в `.env` и примените конфигурацию:

```sh
docker compose up -d
```

Для отката верните прежний тег `IMAGE_TAG` и снова выполните `docker compose up -d`. Runtime Compose не собирает образы и не монтирует исходники.
