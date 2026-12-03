#!/usr/bin/env bash

declare -A MENU_PATHS=([backend]="" [web]="" [keycloak]="")
declare -A MENU_DRAFT=([backend]="" [web]="" [keycloak]="")
declare -A MENU_PLAN_SERVICES=([backend]="" [web]="" [keycloak]="")
declare -A MENU_PLAN_DIR=([backend]="" [web]="" [keycloak]="")
declare -A MENU_PLAN_PROJECT=([backend]="" [web]="" [keycloak]="")
declare -A MENU_PLAN_COMPOSE=([backend]="" [web]="" [keycloak]="")
declare -A MENU_UPDATE_LEAVES=([backend]="" [web]="" [keycloak]="")
declare -A MENU_UPDATE_DISABLED=([backend]="" [web]="" [keycloak]="")
declare -A MENU_UPDATE_EXPANDED=([backend]=1 [web]=1 [keycloak]=1)
declare -A MENU_UPDATE_SELECTED=()
declare -A MENU_DOTENV_VALUES=()
declare -a MENU_COMPOSE_ARGS=() MENU_COMPOSE_FILES=() MENU_SCREEN_BODY=() MENU_SCREEN_ACTIONS=() MENU_MAIN_NOTICE_LINES=()
declare -a MENU_DOTENV_KEYS=() MENU_DOTENV_ORDER=() MENU_TEMP_DIRS=()
declare -a MENU_COMPOSE_MISSING_KEYS=() MENU_COMPOSE_REQUIRED_KEYS=()
declare -a MENU_COMPOSE_CANDIDATES=() MENU_COMPOSE_UPDATE_FILES=() MENU_COMPOSE_UPDATE_BACKUPS=() MENU_COMPOSE_UPDATE_ORIGINALS=()
declare -a MENU_COMPOSE_UPDATE_BACKED_UP=()
MENU_COMPOSE_UPDATE_TARGET_INSTALLED=0
declare -a MENU_OUTPUT_LINES=() MENU_SERVICES=() MENU_PROJECTS=() MENU_PROJECT_OPTIONS=()
declare -a MENU_UPDATE_LOG_LINES=() MENU_UPDATE_ROWS=() MENU_UPDATE_ROW_TYPE=() MENU_UPDATE_ROW_AREA=() MENU_UPDATE_ROW_SERVICE=()
declare -a MENU_TEMP_FILES=()
MENU_SCRIPT=
MENU_CONFIG=
MENU_SOURCE_DIR=
MENU_SAVED_SOURCE_DIR=
MENU_REPOSITORY=
MENU_REF=
MENU_RAW_URL=
MENU_UPDATE_CHECK_DIR=
MENU_UPDATE_CHECK_PID=
MENU_UPDATE_CHECK_STATE=not-started
MENU_UPDATE_CHECK_NOTICE=
MENU_BACKEND_REVISION_STATE=unmanaged
MENU_WEB_REVISION_STATE=unmanaged
MENU_BACKEND_COMPOSE_STATE=unmanaged
MENU_WEB_COMPOSE_STATE=unmanaged
MENU_KEYCLOAK_COMPOSE_STATE=unmanaged
MENU_COMPOSE_RESOLVED_ACTIVE=
MENU_COMPOSE_RESOLVE_ERROR=
MENU_COMPOSE_UPDATE_ACTIVE=
MENU_STTY=
MENU_SCREEN=0
MENU_CHILD=
MENU_LOG=
MENU_ROWS=24
MENU_COLS=80
MENU_CHOICE=0
MENU_FOCUS=0
MENU_SCROLL=0
MENU_HOFFSET=0
MENU_ACTION_SCROLL=0
MENU_SMALL=0
MENU_BODY_AREA=0
MENU_RC=0
MENU_CANCELLED=0
MENU_AREA=
MENU_COMPOSE_FILE=
MENU_PROJECT=
MENU_DIRECTORY=
MENU_COMPOSE_ERROR=
MENU_RUN_REDACT=0
MENU_TITLE=
MENU_ACTION=
MENU_CONFIG_WARNING=
MENU_EDITING=0
MENU_EDIT_VALUE=
MENU_EDIT_POS=0
MENU_EDIT_AREA=
MENU_EDIT_SECRET=0
MENU_EDIT_TITLE=
MENU_EDIT_HELP=
MENU_UPDATE_PICKING=0
MENU_RUN_BATCH=0
MENU_UPDATE_FOCUS=0
MENU_UPDATE_SCROLL=0
MENU_UPDATE_HOFFSET=0
MENU_UPDATE_HINT=
MENU_UPDATE_BODY_AREA=0
MENU_PROGRESS=0
MENU_TREE_SEPARATOR='────────────────────────────────────────────────────────────────'
MENU_SELECTED_AREAS=()

menu_usage() {
    printf '%s\n' 'Использование: bash menu.sh [--help] [--config PATH]'
}

menu_require() {
    local command_name
    for command_name in "$@"; do
        if ! command -v "$command_name" >/dev/null 2>&1; then
            MENU_OUTPUT_LINES+=("Не найдена необходимая команда: $command_name")
            return 1
        fi
    done
}

menu_paths_overlap() {
    local left=$1 right=$2
    [[ $left == "$right" || $left == / || $right == / || $left == "$right"/* || $right == "$left"/* ]]
}

menu_update_check_stop() {
    if [[ -n $MENU_UPDATE_CHECK_PID ]]; then
        kill -TERM "$MENU_UPDATE_CHECK_PID" 2>/dev/null || :
        wait "$MENU_UPDATE_CHECK_PID" 2>/dev/null || :
        MENU_UPDATE_CHECK_PID=
    fi
    [[ -z $MENU_UPDATE_CHECK_DIR ]] || rm -rf -- "$MENU_UPDATE_CHECK_DIR"
    MENU_UPDATE_CHECK_DIR=
    if ((${#MENU_TEMP_DIRS[@]})); then
        rm -rf -- "${MENU_TEMP_DIRS[@]}"
        MENU_TEMP_DIRS=()
    fi
}

menu_cleanup() {
    menu_update_check_stop
    if [[ -n $MENU_CHILD ]]; then
        kill -TERM -- "-$MENU_CHILD" 2>/dev/null || :
        kill -TERM "$MENU_CHILD" 2>/dev/null || :
        sleep .2 2>/dev/null || :
        kill -KILL -- "-$MENU_CHILD" 2>/dev/null || :
        kill -KILL "$MENU_CHILD" 2>/dev/null || :
        wait "$MENU_CHILD" 2>/dev/null || :
        MENU_CHILD=
    fi
    [[ -z $MENU_LOG ]] || rm -f -- "$MENU_LOG"
    if ((${#MENU_TEMP_FILES[@]})); then rm -f -- "${MENU_TEMP_FILES[@]}"; MENU_TEMP_FILES=(); fi
    if ((MENU_SCREEN)); then
        tput cnorm 2>/dev/null || :
        printf '\033[?1049l'
        [[ -z $MENU_STTY ]] || stty "$MENU_STTY" 2>/dev/null || :
        MENU_SCREEN=0
    else
        [[ -z $MENU_STTY ]] || stty "$MENU_STTY" 2>/dev/null || :
    fi
}

menu_geometry() {
    MENU_ROWS=$(tput lines 2>/dev/null) || MENU_ROWS=24
    MENU_COLS=$(tput cols 2>/dev/null) || MENU_COLS=80
}

menu_enter() {
    MENU_STTY=$(stty -g) || return 1
    stty -echo -icanon || return 1
    printf '\033[?1049h'
    tput civis 2>/dev/null || :
    MENU_SCREEN=1
    menu_geometry
}

menu_compose_write_status() {
    local directory=$1 area=$2 state=$3 temp=$1/$2.compose-status.tmp
    printf '%s\n' "$state" > "$temp" && mv -fT -- "$temp" "$directory/$area.compose-status"
}

menu_compose_resolve_primary() {
    local area=$1 install_dir=$2 candidate path
    local -a candidates=()
    MENU_COMPOSE_CANDIDATES=()
    MENU_COMPOSE_RESOLVED_ACTIVE=
    MENU_COMPOSE_RESOLVE_ERROR=
    case $area in
        backend|web) candidates=(compose.yaml compose.yml docker-compose.yaml docker-compose.yml) ;;
        keycloak) candidates=(compose.yaml compose.yml docker-compose.yaml docker-compose.yml) ;;
        *) MENU_COMPOSE_RESOLVE_ERROR='неизвестная область'; return 1 ;;
    esac
    for candidate in "${candidates[@]}"; do
        path=$install_dir/$candidate
        [[ -e $path || -L $path ]] || continue
        if [[ -L $path || ! -f $path ]]; then
            MENU_COMPOSE_RESOLVE_ERROR="неподдерживаемый Compose-файл: $path"
            MENU_COMPOSE_CANDIDATES=()
            return 1
        fi
        MENU_COMPOSE_CANDIDATES+=("$path")
    done
    if ((${#MENU_COMPOSE_CANDIDATES[@]} == 0)); then
        MENU_COMPOSE_RESOLVE_ERROR='не установлено'
        return 1
    fi
    MENU_COMPOSE_RESOLVED_ACTIVE=${MENU_COMPOSE_CANDIDATES[0]}
}

menu_compose_canonical_name() {
    case $1 in
        backend|web) MENU_COMPOSE_CANONICAL_NAME=docker-compose.yaml ;;
        keycloak) MENU_COMPOSE_CANONICAL_NAME=docker-compose.yml ;;
        *) MENU_COMPOSE_CANONICAL_NAME=; return 1 ;;
    esac
}

menu_compose_check_snapshot() {
    local repository_dir=$1 target_revision=$2 area=$3 install_dir=$4 compose_name source_path installed_path source_file normalized_file managed_line count status
    MENU_COMPOSE_RESULT=unknown
    menu_compose_canonical_name "$area" || return
    compose_name=$MENU_COMPOSE_CANONICAL_NAME
    menu_compose_resolve_primary "$area" "$install_dir" || return
    installed_path=$MENU_COMPOSE_RESOLVED_ACTIVE
    source_path=deploy/$area/$compose_name
    source_file=$MENU_UPDATE_CHECK_DIR/$area.compose
    normalized_file=$MENU_UPDATE_CHECK_DIR/$area.normalized-compose
    if ! git -C "$repository_dir" show "$target_revision:$source_path" > "$source_file" 2>/dev/null; then return; fi
    if [[ $area == keycloak ]]; then
        managed_line='      TDN_BFF_CLIENT_SECRET: ${TDN_BFF_CLIENT_SECRET:?Set TDN_BFF_CLIENT_SECRET in .env}'
        if ! awk -v managed="$managed_line" '$0 == managed { count++; next } { print } END { if (count > 1) exit 2 }' "$installed_path" > "$normalized_file"; then return; fi
        if cmp -s -- "$source_file" "$normalized_file"; then MENU_COMPOSE_RESULT=current
        else status=$?; ((status == 1)) && MENU_COMPOSE_RESULT=available
        fi
    elif cmp -s -- "$source_file" "$installed_path"; then
        MENU_COMPOSE_RESULT=current
    else
        status=$?
        ((status == 1)) && MENU_COMPOSE_RESULT=available
    fi
}

menu_update_check_worker() {
    local directory=$1 source=$2 target=$3 repository=$4 ref=$5 backend_dir=$6 web_dir=$7 keycloak_dir=$8
    local downloaded=$1/menu.sh status_tmp=$1/status.tmp first compare_rc result=unavailable
    local repo_dir=$1/revisions.git target_revision area area_dir area_result
    local -A fetched_revisions=()
    if command -v curl >/dev/null 2>&1 && command -v cmp >/dev/null 2>&1; then
        if curl --connect-timeout 2 --max-time 5 --fail --location --silent --output "$downloaded" "$source" 2>/dev/null &&
            [[ -s $downloaded ]] &&
            IFS= read -r first < "$downloaded" &&
            [[ $first == '#!/usr/bin/env bash' || $first == '#!/bin/bash' ]] &&
            bash -n "$downloaded" 2>/dev/null; then
            if cmp -s -- "$downloaded" "$target"; then
                result=current
            else
                compare_rc=$?
                ((compare_rc == 1)) && result=available
            fi
        fi
        printf '%s\n' "$result" > "$status_tmp" && mv -fT -- "$status_tmp" "$directory/status"
    fi
    for area in backend web; do
        case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; esac
        [[ -n $area_dir && -d $area_dir ]] || continue
        if [[ ! -f $area_dir/.tdn-deployed-revisions.tsv || -L $area_dir/.tdn-deployed-revisions.tsv || ! -s $area_dir/.tdn-deployed-revisions.tsv ]]; then
            menu_revision_write_status "$directory" "$area" unknown
        fi
    done
    for area in backend web keycloak; do
        case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; keycloak) area_dir=$keycloak_dir ;; esac
        [[ -n $area_dir && -d $area_dir ]] || continue
        menu_compose_write_status "$directory" "$area" unknown
    done
    if ! command -v git >/dev/null 2>&1 || ! command -v timeout >/dev/null 2>&1; then
        for area in backend web; do
            case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; esac
            [[ -n $area_dir && -d $area_dir && -f $area_dir/.tdn-deployed-revisions.tsv && ! -L $area_dir/.tdn-deployed-revisions.tsv && -s $area_dir/.tdn-deployed-revisions.tsv ]] || continue
            menu_revision_write_status "$directory" "$area" unknown
        done
        return
    fi
    local has_targets=0
    for area in backend web keycloak; do
        case $area in
            backend) area_dir=$backend_dir ;;
            web) area_dir=$web_dir ;;
            keycloak) area_dir=$keycloak_dir ;;
        esac
        [[ -n $area_dir && -d $area_dir ]] || continue
        if [[ -f $area_dir/.tdn-deployed-revisions.tsv && ! -L $area_dir/.tdn-deployed-revisions.tsv && -s $area_dir/.tdn-deployed-revisions.tsv ]]; then has_targets=1; fi
        menu_compose_resolve_primary "$area" "$area_dir" && has_targets=1
    done
    ((has_targets)) || return
    if ! GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false SSH_ASKPASS=/bin/false timeout --signal=TERM 10s git init --bare --quiet "$repo_dir" 2>/dev/null ||
        ! GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false SSH_ASKPASS=/bin/false timeout --signal=TERM 10s git -C "$repo_dir" fetch --quiet --depth=1 --no-tags "$repository" "$ref" 2>/dev/null; then
        for area in backend web; do
            case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; esac
            [[ -n $area_dir && -d $area_dir && -f $area_dir/.tdn-deployed-revisions.tsv && ! -L $area_dir/.tdn-deployed-revisions.tsv && -s $area_dir/.tdn-deployed-revisions.tsv ]] || continue
            menu_revision_write_status "$directory" "$area" unknown
        done
        return
    fi
    target_revision=$(git -C "$repo_dir" rev-parse --verify 'FETCH_HEAD^{commit}' 2>/dev/null) || target_revision=
    if [[ ! $target_revision =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ ]]; then
        for area in backend web; do
            case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; esac
            [[ -n $area_dir && -d $area_dir && -s $area_dir/.tdn-deployed-revisions.tsv ]] || continue
            menu_revision_write_status "$directory" "$area" unknown
        done
        return
    fi
    for area in backend web keycloak; do
        case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; keycloak) area_dir=$keycloak_dir ;; esac
        [[ -n $area_dir && -d $area_dir ]] || continue
        menu_compose_check_snapshot "$repo_dir" "$target_revision" "$area" "$area_dir"
        menu_compose_write_status "$directory" "$area" "$MENU_COMPOSE_RESULT"
    done
    for area in backend web; do
        case $area in backend) area_dir=$backend_dir ;; web) area_dir=$web_dir ;; esac
        [[ -n $area_dir && -d $area_dir && -f $area_dir/.tdn-deployed-revisions.tsv && ! -L $area_dir/.tdn-deployed-revisions.tsv && -s $area_dir/.tdn-deployed-revisions.tsv ]] || continue
        menu_revision_check_area "$repo_dir" "$repository" "$target_revision" "$area" "$area_dir" fetched_revisions
        area_result=$MENU_REVISION_RESULT
        menu_revision_write_status "$directory" "$area" "$area_result"
    done
}

menu_revision_write_status() {
    local directory=$1 area=$2 state=$3 temp=$1/$2.status.tmp
    printf '%s\n' "$state" > "$temp" && mv -fT -- "$temp" "$directory/$area.status"
}

menu_revision_check_area() {
    local repo_dir=$1 repository=$2 target=$3 area=$4 area_dir=$5 fetched_name=$6
    local marker=$area_dir/.tdn-deployed-revisions.tsv line service revision extra status=current changed=0
    local -a expected=()
    local -A seen=() revisions=()
    local -n fetched_ref=$fetched_name
    [[ -f $marker && ! -L $marker && -r $marker ]] || { MENU_REVISION_RESULT=unknown; return; }
    case $area in
        backend) expected=(users-service campaign-service account-service api-gateway bff-web) ;;
        web) expected=(campaign profile login hub nginx) ;;
    esac
    while IFS= read -r line || [[ -n $line ]]; do
        if [[ $line != *$'\t'* || $line == *$'\t'*$'\t'* ]]; then status=unknown; continue; fi
        service=${line%%$'\t'*}
        revision=${line#*$'\t'}
        [[ $revision =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ ]] || { status=unknown; continue; }
        local known_service=0
        for extra in "${expected[@]}"; do [[ $service != "$extra" ]] || known_service=1; done
        ((known_service)) || continue
        [[ -z ${seen[$service]+x} ]] || { status=unknown; continue; }
        seen[$service]=1
        revisions[$service]=$revision
    done < "$marker"
    for service in "${expected[@]}"; do
        if [[ -z ${revisions[$service]+x} ]]; then status=unknown; continue; fi
        revision=${revisions[$service]}
        if [[ $revision != "$target" && -z ${fetched_ref[$revision]+x} ]]; then
            if GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false SSH_ASKPASS=/bin/false timeout --signal=TERM 10s git -C "$repo_dir" fetch --quiet --depth=1 --no-tags "$repository" "$revision" 2>/dev/null &&
                git -C "$repo_dir" cat-file -e "$revision^{commit}" 2>/dev/null; then
                fetched_ref[$revision]=1
            else
                fetched_ref[$revision]=0
            fi
        fi
        if [[ $revision != "$target" && ${fetched_ref[$revision]:-0} != 1 ]]; then status=unknown; continue; fi
        local -a paths=()
        if [[ $area == backend ]]; then paths=(apps/backend apps/bff deploy/backend docker-compose.build.yaml Makefile)
        else paths=(apps/web deploy/web docker-compose.build.yaml Makefile); fi
        if git -C "$repo_dir" diff --quiet "$revision" "$target" -- "${paths[@]}" 2>/dev/null; then
            :
        else
            extra=$?
            if ((extra == 1)); then changed=1; else status=unknown; fi
        fi
    done
    if ((changed)); then MENU_REVISION_RESULT=available
    elif [[ $status == unknown ]]; then MENU_REVISION_RESULT=unknown
    else MENU_REVISION_RESULT=current
    fi
}

menu_update_check_start() {
    MENU_UPDATE_CHECK_STATE=pending
    if ! command -v curl >/dev/null 2>&1 || ! command -v cmp >/dev/null 2>&1; then
        MENU_UPDATE_CHECK_STATE=unavailable
        MENU_UPDATE_CHECK_NOTICE='Проверка обновления menu.sh недоступна.'
    fi
    if [[ -z ${MENU_PATHS[backend]} ]]; then MENU_BACKEND_REVISION_STATE=unmanaged
    elif [[ -d ${MENU_PATHS[backend]} ]]; then MENU_BACKEND_REVISION_STATE=pending
    else MENU_BACKEND_REVISION_STATE=missing; fi
    if [[ -z ${MENU_PATHS[web]} ]]; then MENU_WEB_REVISION_STATE=unmanaged
    elif [[ -d ${MENU_PATHS[web]} ]]; then MENU_WEB_REVISION_STATE=pending
    else MENU_WEB_REVISION_STATE=missing; fi
    if [[ -z ${MENU_PATHS[backend]} ]]; then MENU_BACKEND_COMPOSE_STATE=unmanaged
    elif [[ -d ${MENU_PATHS[backend]} ]]; then MENU_BACKEND_COMPOSE_STATE=pending
    else MENU_BACKEND_COMPOSE_STATE=missing; fi
    if [[ -z ${MENU_PATHS[web]} ]]; then MENU_WEB_COMPOSE_STATE=unmanaged
    elif [[ -d ${MENU_PATHS[web]} ]]; then MENU_WEB_COMPOSE_STATE=pending
    else MENU_WEB_COMPOSE_STATE=missing; fi
    if [[ -z ${MENU_PATHS[keycloak]} ]]; then MENU_KEYCLOAK_COMPOSE_STATE=unmanaged
    elif [[ -d ${MENU_PATHS[keycloak]} ]]; then MENU_KEYCLOAK_COMPOSE_STATE=pending
    else MENU_KEYCLOAK_COMPOSE_STATE=missing; fi
    if ! command -v git >/dev/null 2>&1 || ! command -v timeout >/dev/null 2>&1; then
        [[ ${MENU_BACKEND_REVISION_STATE} != pending ]] || MENU_BACKEND_REVISION_STATE=unknown
        [[ ${MENU_WEB_REVISION_STATE} != pending ]] || MENU_WEB_REVISION_STATE=unknown
        [[ ${MENU_BACKEND_COMPOSE_STATE} != pending ]] || MENU_BACKEND_COMPOSE_STATE=unknown
        [[ ${MENU_WEB_COMPOSE_STATE} != pending ]] || MENU_WEB_COMPOSE_STATE=unknown
        [[ ${MENU_KEYCLOAK_COMPOSE_STATE} != pending ]] || MENU_KEYCLOAK_COMPOSE_STATE=unknown
    fi
    MENU_UPDATE_CHECK_DIR=$(umask 077; mktemp -d "${TMPDIR:-/tmp}/tdn-menu-check.XXXXXX") || {
        [[ $MENU_UPDATE_CHECK_STATE != pending ]] || { MENU_UPDATE_CHECK_STATE=unavailable; MENU_UPDATE_CHECK_NOTICE='Проверка обновления menu.sh недоступна.'; }
        [[ $MENU_BACKEND_REVISION_STATE != pending ]] || MENU_BACKEND_REVISION_STATE=unknown
        [[ $MENU_WEB_REVISION_STATE != pending ]] || MENU_WEB_REVISION_STATE=unknown
        [[ $MENU_BACKEND_COMPOSE_STATE != pending ]] || MENU_BACKEND_COMPOSE_STATE=unknown
        [[ $MENU_WEB_COMPOSE_STATE != pending ]] || MENU_WEB_COMPOSE_STATE=unknown
        [[ $MENU_KEYCLOAK_COMPOSE_STATE != pending ]] || MENU_KEYCLOAK_COMPOSE_STATE=unknown
        return
    }
    menu_update_check_worker "$MENU_UPDATE_CHECK_DIR" "$MENU_RAW_URL" "$MENU_SCRIPT" "$MENU_REPOSITORY" "$MENU_REF" "${MENU_PATHS[backend]}" "${MENU_PATHS[web]}" "${MENU_PATHS[keycloak]}" >/dev/null 2>&1 &
    MENU_UPDATE_CHECK_PID=$!
}

menu_update_check_refresh() {
    local result area state
    if [[ $MENU_UPDATE_CHECK_STATE == pending && -s $MENU_UPDATE_CHECK_DIR/status ]]; then
        IFS= read -r result < "$MENU_UPDATE_CHECK_DIR/status" || result=unavailable
        case $result in
            available)
                MENU_UPDATE_CHECK_STATE=available
                MENU_UPDATE_CHECK_NOTICE='Доступно обновление menu.sh — Управление конфигурацией → Обновить menu.sh.'
                ;;
            current)
                MENU_UPDATE_CHECK_STATE=current
                MENU_UPDATE_CHECK_NOTICE=
                ;;
            *)
                MENU_UPDATE_CHECK_STATE=unavailable
                MENU_UPDATE_CHECK_NOTICE='Проверка обновления menu.sh недоступна.'
                ;;
        esac
    fi
    for area in backend web; do
        case $area in backend) state=$MENU_BACKEND_REVISION_STATE ;; web) state=$MENU_WEB_REVISION_STATE ;; esac
        [[ $state == pending && -s $MENU_UPDATE_CHECK_DIR/$area.status ]] || continue
        IFS= read -r result < "$MENU_UPDATE_CHECK_DIR/$area.status" || result=unknown
        case $result in available|current|unknown) state=$result ;; *) state=unknown ;; esac
        if [[ $area == backend ]]; then MENU_BACKEND_REVISION_STATE=$state; else MENU_WEB_REVISION_STATE=$state; fi
    done
    for area in backend web keycloak; do
        case $area in
            backend) state=$MENU_BACKEND_COMPOSE_STATE ;;
            web) state=$MENU_WEB_COMPOSE_STATE ;;
            keycloak) state=$MENU_KEYCLOAK_COMPOSE_STATE ;;
        esac
        [[ $state == pending && -s $MENU_UPDATE_CHECK_DIR/$area.compose-status ]] || continue
        IFS= read -r result < "$MENU_UPDATE_CHECK_DIR/$area.compose-status" || result=unknown
        case $result in available|current|unknown) state=$result ;; *) state=unknown ;; esac
        case $area in
            backend) MENU_BACKEND_COMPOSE_STATE=$state ;;
            web) MENU_WEB_COMPOSE_STATE=$state ;;
            keycloak) MENU_KEYCLOAK_COMPOSE_STATE=$state ;;
        esac
    done
}

menu_read_key() {
    local raw next timeout=${1-} read_rc
    MENU_KEY= MENU_KEY_MOD=
    if [[ -n $timeout ]]; then
        IFS= read -rsn1 -t "$timeout" raw
        read_rc=$?
        if ((read_rc > 128)); then MENU_KEY=IDLE; return 0; fi
        ((read_rc == 0)) || return 1
    else
        IFS= read -rsn1 raw || return 1
    fi
    if [[ -z $raw ]]; then MENU_KEY=ENTER; return 0; fi
    if [[ $raw == $'\t' ]]; then MENU_KEY=TAB; return 0; fi
    if [[ $raw != $'\e' ]]; then MENU_KEY=$raw; return 0; fi
    IFS= read -rsn1 -t .08 next || { MENU_KEY=ESC; return 0; }
    [[ $next == '[' || $next == 'O' ]] || { MENU_KEY=ESC; return 0; }
    IFS= read -rsn1 -t .08 raw || { MENU_KEY=ESC; return 0; }
    if [[ $raw =~ [0-9] ]]; then
        MENU_KEY_MOD=$raw
        while IFS= read -rsn1 -t .02 next && [[ $next =~ [0-9] ]]; do MENU_KEY_MOD+=$next; done
        [[ $next == ';' ]] && { IFS= read -rsn1 -t .02 next || :; }
        [[ $next == '~' ]] || :
        case $MENU_KEY_MOD in 1|7) MENU_KEY=HOME ;; 4|8) MENU_KEY=END ;; 5) MENU_KEY=PGUP ;; 6) MENU_KEY=PGDN ;; 3) MENU_KEY=DELETE ;; *) MENU_KEY=UNKNOWN ;; esac
        return 0
    fi
    case $raw in A) MENU_KEY=UP ;; B) MENU_KEY=DOWN ;; C) MENU_KEY=RIGHT ;; D) MENU_KEY=LEFT ;; H) MENU_KEY=HOME ;; F) MENU_KEY=END ;; Z) MENU_KEY=BACKTAB ;; *) MENU_KEY=UNKNOWN ;; esac
}

menu_draw_lines() {
    local i text row action_count max_actions body_area action_start idx width title_text separator footer
    printf '\033[H\033[2J'
    MENU_SMALL=0
    if ((MENU_ROWS < 10 || MENU_COLS < 40)); then
        MENU_SMALL=1
        text='Окно мало — увеличьте его. Esc — назад.'
        text=${text:0:MENU_COLS-1}
        printf '\033[1;1H%s' "$text"
        return
    fi
    action_count=${#MENU_SCREEN_ACTIONS[@]}
    width=$((MENU_COLS-1))
    title_text=${MENU_TITLE:0:width}
    separator='────────────────────────────────────────────────────────────────'
    separator=${separator:0:width}
    footer='↑/↓ выбор  PgUp/PgDn прокрутка  ←/→ горизонтально  Enter выбрать  Esc назад'
    footer=${footer:0:width}
    max_actions=$(((MENU_ROWS-4)/2))
    ((max_actions < 1)) && max_actions=1
    ((action_count > max_actions)) && action_count=$max_actions
    body_area=$((MENU_ROWS-4-action_count))
    ((body_area < 0)) && body_area=0
    MENU_BODY_AREA=$body_area
    menu_limit_vertical
    menu_limit_horizontal
    ((MENU_ACTION_SCROLL > MENU_CHOICE)) && MENU_ACTION_SCROLL=$MENU_CHOICE
    ((MENU_CHOICE >= MENU_ACTION_SCROLL+action_count)) && MENU_ACTION_SCROLL=$((MENU_CHOICE-action_count+1))
    ((MENU_ACTION_SCROLL < 0)) && MENU_ACTION_SCROLL=0
    ((MENU_ACTION_SCROLL+action_count > ${#MENU_SCREEN_ACTIONS[@]})) && MENU_ACTION_SCROLL=$((${#MENU_SCREEN_ACTIONS[@]}-action_count))
    printf '\033[1;1H%s' "$title_text"
    printf '\033[2;1H%s' "$separator"
    for ((i=0; i<body_area; i++)); do
        row=$((i+2))
        idx=$((MENU_SCROLL+i))
        if ((idx < ${#MENU_SCREEN_BODY[@]})); then
            text=${MENU_SCREEN_BODY[idx]}
            text=${text:MENU_HOFFSET:MENU_COLS-2}
            printf '\033[%d;1H\033[K%s' "$((row+1))" "$text"
        else
            printf '\033[%d;1H\033[K' "$((row+1))"
        fi
    done
    row=$((2+body_area))
    printf '\033[%d;1H%s' "$((row+1))" "$separator"
    for ((i=0; i<action_count; i++)); do
        action_start=$((MENU_ACTION_SCROLL+i))
        text=${MENU_SCREEN_ACTIONS[action_start]:0:MENU_COLS-4}
        printf '\033[%d;1H\033[K' "$((row+2+i))"
        if ((action_start == MENU_CHOICE)); then printf '\033[7m  %s  \033[0m' "$text"; else printf '  %s' "$text"; fi
    done
    printf '\033[%d;1H\033[K%s' "$MENU_ROWS" "$footer"
}

menu_redraw() {
    menu_geometry
    if ((MENU_UPDATE_PICKING)); then
        menu_draw_update_tree
    elif ((MENU_EDITING)); then
        menu_draw_editor
    elif ((MENU_PROGRESS)); then
        menu_draw_progress
    else
        menu_draw_lines
    fi
}

menu_update_rebuild_rows() {
    local area service label selected total all
    MENU_UPDATE_ROWS=() MENU_UPDATE_ROW_TYPE=() MENU_UPDATE_ROW_AREA=() MENU_UPDATE_ROW_SERVICE=()
    for area in backend web keycloak; do
        case $area in backend) label='Backend + BFF' ;; web) label='Web' ;; keycloak) label='Keycloak' ;; esac
        if [[ -n ${MENU_UPDATE_DISABLED[$area]} ]]; then
            MENU_UPDATE_ROWS+=("[—] $label — ${MENU_UPDATE_DISABLED[$area]}")
            MENU_UPDATE_ROW_TYPE+=(disabled) MENU_UPDATE_ROW_AREA+=("$area") MENU_UPDATE_ROW_SERVICE+=( '')
            continue
        fi
        total=0 selected=0
        for service in ${MENU_UPDATE_LEAVES[$area]}; do
            ((total++))
            [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]] && ((selected++))
        done
        all=' '
        if ((total > 0 && selected == total)); then all=x; elif ((selected > 0)); then all=-; fi
        if ((${MENU_UPDATE_EXPANDED[$area]:-1})); then label+=" ▾"; else label+=" ▸"; fi
        MENU_UPDATE_ROWS+=("[$all] $label")
        MENU_UPDATE_ROW_TYPE+=(root) MENU_UPDATE_ROW_AREA+=("$area") MENU_UPDATE_ROW_SERVICE+=( '')
        if ((${MENU_UPDATE_EXPANDED[$area]:-1})); then
            for service in ${MENU_UPDATE_LEAVES[$area]}; do
                all=' '
                [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]] && all=x
                MENU_UPDATE_ROWS+=("  [$all] $service")
                MENU_UPDATE_ROW_TYPE+=(leaf) MENU_UPDATE_ROW_AREA+=("$area") MENU_UPDATE_ROW_SERVICE+=("$service")
            done
        fi
    done
    ((${#MENU_UPDATE_ROWS[@]})) || return 1
    ((MENU_UPDATE_FOCUS >= ${#MENU_UPDATE_ROWS[@]})) && MENU_UPDATE_FOCUS=$((${#MENU_UPDATE_ROWS[@]}-1))
    ((MENU_UPDATE_FOCUS < 0)) && MENU_UPDATE_FOCUS=0
    return 0
}

menu_update_selection_count() {
    local area service count=0
    for area in backend web keycloak; do
        for service in ${MENU_UPDATE_LEAVES[$area]}; do
            [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]] && ((count++))
        done
    done
    MENU_UPDATE_COUNT=$count
}

menu_draw_update_tree() {
    local i row capacity context area service width text title counter footer hint maxoffset
    printf '\033[H\033[2J'
    MENU_SMALL=0
    if ((MENU_ROWS < 10 || MENU_COLS < 40)); then
        MENU_SMALL=1
        text='Окно мало — увеличьте его. Esc — назад.'
        text=${text:0:MENU_COLS-1}
        printf '\033[1;1H%s' "$text"
        return
    fi
    menu_update_rebuild_rows || :
    menu_update_selection_count
    capacity=$((MENU_ROWS-6))
    MENU_UPDATE_BODY_AREA=$capacity
    ((MENU_UPDATE_FOCUS < MENU_UPDATE_SCROLL)) && MENU_UPDATE_SCROLL=$MENU_UPDATE_FOCUS
    ((MENU_UPDATE_FOCUS >= MENU_UPDATE_SCROLL+capacity)) && MENU_UPDATE_SCROLL=$((MENU_UPDATE_FOCUS-capacity+1))
    ((MENU_UPDATE_SCROLL < 0)) && MENU_UPDATE_SCROLL=0
    ((MENU_UPDATE_SCROLL+capacity > ${#MENU_UPDATE_ROWS[@]})) && MENU_UPDATE_SCROLL=$((${#MENU_UPDATE_ROWS[@]}-capacity))
    ((MENU_UPDATE_SCROLL < 0)) && MENU_UPDATE_SCROLL=0
    width=$((MENU_COLS-1))
    title='Выбор сервисов для обновления'
    title=${title:0:width}
    counter="Отмечено сервисов: $MENU_UPDATE_COUNT"
    counter=${counter:0:width}
    context=''
    if ((${#MENU_UPDATE_ROWS[@]})); then
        area=${MENU_UPDATE_ROW_AREA[MENU_UPDATE_FOCUS]}
        case ${MENU_UPDATE_ROW_TYPE[MENU_UPDATE_FOCUS]} in
            leaf) context="${MENU_PLAN_DIR[$area]} — ${MENU_PLAN_COMPOSE[$area]} — project ${MENU_PLAN_PROJECT[$area]:-Compose default} — ${MENU_UPDATE_ROW_SERVICE[MENU_UPDATE_FOCUS]}" ;;
            disabled) context="${MENU_PATHS[$area]} — ${MENU_UPDATE_DISABLED[$area]}" ;;
            *) context="${MENU_PLAN_DIR[$area]} — ${MENU_PLAN_COMPOSE[$area]} — project ${MENU_PLAN_PROJECT[$area]:-Compose default}" ;;
        esac
    fi
    maxoffset=$((${#context}-width))
    ((maxoffset < 0)) && maxoffset=0
    ((MENU_UPDATE_HOFFSET > maxoffset)) && MENU_UPDATE_HOFFSET=$maxoffset
    ((MENU_UPDATE_HOFFSET < 0)) && MENU_UPDATE_HOFFSET=0
    context=${context:MENU_UPDATE_HOFFSET:width}
    printf '\033[1;1H%s\033[2;1H%s\033[3;1H\033[K%s' "$title" "$counter" "$context"
    printf '\033[4;1H%s' "${MENU_TREE_SEPARATOR:0:width}"
    for ((i=0; i<capacity; i++)); do
        row=$((MENU_UPDATE_SCROLL+i))
        printf '\033[%d;1H\033[K' "$((5+i))"
        if ((row < ${#MENU_UPDATE_ROWS[@]})); then
            text=${MENU_UPDATE_ROWS[row]:0:MENU_COLS-3}
            if ((row == MENU_UPDATE_FOCUS)); then printf '\033[7m%s\033[0m' "$text"; else printf '%s' "$text"; fi
        fi
    done
    hint=${MENU_UPDATE_HINT:-'↑↓ Home/End PgUp/Dn ←→ fold Tab path'}
    hint=${hint:0:width}
    footer='Space: выбор  Enter: запуск  Esc: назад'
    footer=${footer:0:width}
    printf '\033[%d;1H\033[K%s' "$((MENU_ROWS-1))" "$hint"
    printf '\033[%d;1H\033[K%s' "$MENU_ROWS" "$footer"
}

menu_draw_progress() {
    local i capacity width title footer text
    printf '\033[H\033[2J'
    MENU_SMALL=0
    if ((MENU_ROWS < 8 || MENU_COLS < 30)); then
        MENU_SMALL=1
        text='Окно мало — увеличьте его. Ctrl+C отмена.'
        text=${text:0:MENU_COLS-1}
        printf '\033[1;1H%s' "$text"
        return
    fi
    width=$((MENU_COLS-1))
    title='Обновление сервисов'
    title=${title:0:width}
    capacity=$((MENU_ROWS-3))
    printf '\033[1;1H%s\033[2;1H%s' "$title" "${MENU_TREE_SEPARATOR:0:width}"
    for ((i=0; i<capacity; i++)); do
        printf '\033[%d;1H\033[K' "$((i+3))"
        if ((i < ${#MENU_SCREEN_BODY[@]})); then
            text=${MENU_SCREEN_BODY[i]:0:MENU_COLS-2}
            printf '%s' "$text"
        fi
    done
    footer='Обновление выполняется... Ctrl+C — отмена'
    footer=${footer:0:width}
    printf '\033[%d;1H\033[K%s' "$MENU_ROWS" "$footer"
}

menu_update_snapshot() {
    local area known service
    local -a declared=() known_services=()
    for area in backend web keycloak; do
        MENU_UPDATE_LEAVES[$area]=
        MENU_UPDATE_DISABLED[$area]=
        MENU_PLAN_SERVICES[$area]=
        MENU_UPDATE_EXPANDED[$area]=1
        if [[ -z ${MENU_PATHS[$area]} ]]; then
            MENU_UPDATE_DISABLED[$area]='путь не задан'
            continue
        fi
        if [[ ! -d ${MENU_PATHS[$area]} ]]; then
            MENU_UPDATE_DISABLED[$area]='не установлено'
            continue
        fi
        if ! menu_prepare_compose "$area" no; then
            MENU_UPDATE_DISABLED[$area]=${MENU_COMPOSE_ERROR:-Compose недоступен}
            continue
        fi
        if [[ $MENU_PROJECT == несколько ]]; then
            MENU_UPDATE_DISABLED[$area]='обнаружено несколько Docker projects'
            continue
        fi
        if ! menu_compose_services; then
            MENU_UPDATE_DISABLED[$area]='не удалось прочитать список Compose services'
            continue
        fi
        declared=("${MENU_SERVICES[@]}")
        case $area in
            backend) known_services=(users-service campaign-service account-service api-gateway bff-web) ;;
            web) known_services=(campaign profile login hub nginx) ;;
            keycloak) known_services=(keycloak) ;;
        esac
        for known in "${known_services[@]}"; do
            for service in "${declared[@]}"; do
                [[ $service == "$known" ]] || continue
                MENU_UPDATE_LEAVES[$area]+=" $known"
                MENU_UPDATE_SELECTED[$area:$known]=0
                break
            done
        done
        MENU_UPDATE_LEAVES[$area]=${MENU_UPDATE_LEAVES[$area]# }
        if [[ -z ${MENU_UPDATE_LEAVES[$area]} ]]; then
            MENU_UPDATE_DISABLED[$area]='нет известных application services'
            continue
        fi
        MENU_PLAN_DIR[$area]=$MENU_DIRECTORY
        MENU_PLAN_COMPOSE[$area]=$MENU_COMPOSE_FILE
        MENU_PLAN_PROJECT[$area]=$MENU_PROJECT
    done
    MENU_UPDATE_FOCUS=0 MENU_UPDATE_SCROLL=0 MENU_UPDATE_HOFFSET=0 MENU_UPDATE_HINT=
    menu_update_rebuild_rows
}

menu_update_picker() {
    local type area service current next focus_area
    while :; do
        menu_update_rebuild_rows || return 1
        menu_draw_update_tree
        menu_read_key || return 2
        if ((MENU_SMALL)); then [[ $MENU_KEY == ESC ]] && return 1; continue; fi
        type=${MENU_UPDATE_ROW_TYPE[MENU_UPDATE_FOCUS]}
        area=${MENU_UPDATE_ROW_AREA[MENU_UPDATE_FOCUS]}
        service=${MENU_UPDATE_ROW_SERVICE[MENU_UPDATE_FOCUS]}
        case $MENU_KEY in
            UP) ((MENU_UPDATE_FOCUS > 0)) && ((MENU_UPDATE_FOCUS--)) ;;
            DOWN) ((MENU_UPDATE_FOCUS+1 < ${#MENU_UPDATE_ROWS[@]})) && ((MENU_UPDATE_FOCUS++)) ;;
            HOME) MENU_UPDATE_FOCUS=0 ;;
            END) MENU_UPDATE_FOCUS=$((${#MENU_UPDATE_ROWS[@]}-1)) ;;
            PGUP) ((MENU_UPDATE_FOCUS-=MENU_UPDATE_BODY_AREA)); ((MENU_UPDATE_FOCUS<0)) && MENU_UPDATE_FOCUS=0 ;;
            PGDN) ((MENU_UPDATE_FOCUS+=MENU_UPDATE_BODY_AREA)); ((MENU_UPDATE_FOCUS>=${#MENU_UPDATE_ROWS[@]})) && MENU_UPDATE_FOCUS=$((${#MENU_UPDATE_ROWS[@]}-1)) ;;
            LEFT)
                if [[ $type == leaf ]]; then
                    for ((current=MENU_UPDATE_FOCUS-1; current>=0; current--)); do
                        if [[ ${MENU_UPDATE_ROW_TYPE[current]} == root && ${MENU_UPDATE_ROW_AREA[current]} == "$area" ]]; then MENU_UPDATE_FOCUS=$current; break; fi
                    done
                elif [[ $type == root ]]; then MENU_UPDATE_EXPANDED[$area]=0; fi
                ;;
            RIGHT) [[ $type == root ]] && MENU_UPDATE_EXPANDED[$area]=1 ;;
            TAB) ((MENU_UPDATE_HOFFSET+=8)) ;;
            BACKTAB) ((MENU_UPDATE_HOFFSET>0)) && ((MENU_UPDATE_HOFFSET-=8)) ;;
            ' ')
                if [[ $type == root ]]; then
                    current=1
                    for service in ${MENU_UPDATE_LEAVES[$area]}; do [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]] || current=0; done
                    next=1; ((current)) && next=0
                    for service in ${MENU_UPDATE_LEAVES[$area]}; do MENU_UPDATE_SELECTED[$area:$service]=$next; done
                elif [[ $type == leaf ]]; then
                    if [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]]; then MENU_UPDATE_SELECTED[$area:$service]=0; else MENU_UPDATE_SELECTED[$area:$service]=1; fi
                else
                    MENU_UPDATE_HINT=${MENU_UPDATE_DISABLED[$area]}
                fi
                ;;
            ENTER)
                menu_update_selection_count
                if ((MENU_UPDATE_COUNT == 0)); then MENU_UPDATE_HINT='Отметьте сервисы или область'; continue; fi
                MENU_SELECTED_AREAS=()
                for area in backend web keycloak; do
                    MENU_PLAN_SERVICES[$area]=
                    for service in ${MENU_UPDATE_LEAVES[$area]}; do
                        if [[ ${MENU_UPDATE_SELECTED[$area:$service]:-0} == 1 ]]; then
                            MENU_PLAN_SERVICES[$area]+=" $service"
                        fi
                    done
                    MENU_PLAN_SERVICES[$area]=${MENU_PLAN_SERVICES[$area]# }
                    [[ -z ${MENU_PLAN_SERVICES[$area]} ]] || MENU_SELECTED_AREAS+=("$area")
                done
                return 0
                ;;
            ESC) return 1 ;;
        esac
        MENU_UPDATE_HINT=
    done
}

menu_main_notice_lines() {
    local area label path state compose_state text compose_text
    MENU_MAIN_NOTICE_LINES=()
    [[ -z $MENU_UPDATE_CHECK_NOTICE ]] || MENU_MAIN_NOTICE_LINES+=("$MENU_UPDATE_CHECK_NOTICE")
    for area in backend web; do
        case $area in
            backend) label=Backend; path=${MENU_PATHS[backend]}; state=$MENU_BACKEND_REVISION_STATE; compose_state=$MENU_BACKEND_COMPOSE_STATE ;;
            web) label=Web; path=${MENU_PATHS[web]}; state=$MENU_WEB_REVISION_STATE; compose_state=$MENU_WEB_COMPOSE_STATE ;;
        esac
        if [[ -z $path ]]; then
            text='не управляется на этом хосте'
            compose_text='не управляется на этом хосте'
        elif [[ $state == missing ]]; then
            text='установка не найдена'
            compose_text='установка не найдена'
        else
            case $state in
                available) text='доступно изменение' ;;
                current) text='актуально' ;;
                pending) text='проверяется…' ;;
                *) text='версия установки неизвестна' ;;
            esac
            case $compose_state in
                available) compose_text='доступно обновление' ;;
                current) compose_text='актуален' ;;
                pending) compose_text='проверяется…' ;;
                missing) compose_text='установка не найдена' ;;
                unmanaged) compose_text='не управляется на этом хосте' ;;
                *) compose_text='версия неизвестна' ;;
            esac
        fi
        MENU_MAIN_NOTICE_LINES+=("$label: $text")
        MENU_MAIN_NOTICE_LINES+=("$label Compose: $compose_text")
    done
    case ${MENU_PATHS[keycloak]} in
        '') MENU_MAIN_NOTICE_LINES+=('Keycloak Compose: не управляется на этом хосте') ;;
        *)
            case $MENU_KEYCLOAK_COMPOSE_STATE in
                available) text='доступно обновление' ;;
                current) text='актуален' ;;
                pending) text='проверяется…' ;;
                missing) text='установка не найдена' ;;
                *) text='версия неизвестна' ;;
            esac
            MENU_MAIN_NOTICE_LINES+=("Keycloak Compose: $text")
            ;;
    esac
}

screen_select() {
    MENU_TITLE=$1
    local -n body_ref=$2 actions_ref=$3
    local main_screen=${4:-no} previous_notice= need_draw=1
    local notice_signature
    MENU_SCREEN_BODY=("${body_ref[@]}")
    MENU_SCREEN_ACTIONS=("${actions_ref[@]}")
    MENU_CHOICE=${MENU_INITIAL_CHOICE:-0} MENU_SCROLL=0 MENU_HOFFSET=0 MENU_ACTION_SCROLL=0
    MENU_INITIAL_CHOICE=0
    while :; do
        if [[ $main_screen == yes ]]; then
            menu_update_check_refresh
            menu_main_notice_lines
            notice_signature=$(printf '%s\n' "${MENU_MAIN_NOTICE_LINES[@]}")
            if [[ $notice_signature != "$previous_notice" ]]; then
                previous_notice=$notice_signature
                MENU_SCREEN_BODY=("${MENU_MAIN_NOTICE_LINES[@]}")
                need_draw=1
            fi
        fi
        if ((need_draw)); then menu_draw_lines; need_draw=0; fi
        if [[ $main_screen == yes ]]; then menu_read_key .2 || return 2; else menu_read_key || return 2; fi
        [[ $MENU_KEY != IDLE ]] || continue
        if ((MENU_SMALL)); then [[ $MENU_KEY == ESC ]] && return 1; continue; fi
        case $MENU_KEY in
            UP) ((MENU_CHOICE > 0)) && ((MENU_CHOICE--)) ;;
            DOWN) ((MENU_CHOICE+1 < ${#MENU_SCREEN_ACTIONS[@]})) && ((MENU_CHOICE++)) ;;
            PGUP) ((MENU_SCROLL -= MENU_BODY_AREA)); ((MENU_SCROLL < 0)) && MENU_SCROLL=0 ;;
            PGDN) ((MENU_SCROLL += MENU_BODY_AREA)); menu_limit_vertical ;;
            LEFT) ((MENU_HOFFSET > 0)) && ((MENU_HOFFSET-=8)) ;;
            RIGHT) ((MENU_HOFFSET+=8)); menu_limit_horizontal ;;
            HOME) MENU_CHOICE=0 ;;
            END) MENU_CHOICE=$((${#MENU_SCREEN_ACTIONS[@]}-1)) ;;
            TAB) ((MENU_CHOICE+1 < ${#MENU_SCREEN_ACTIONS[@]})) && ((MENU_CHOICE++)) || MENU_CHOICE=0 ;;
            BACKTAB) ((MENU_CHOICE > 0)) && ((MENU_CHOICE--)) || MENU_CHOICE=$((${#MENU_SCREEN_ACTIONS[@]}-1)) ;;
            ENTER) return 0 ;;
            ESC) return 1 ;;
        esac
        need_draw=1
    done
}

menu_result() {
    local title=$1
    MENU_TITLE=$title
    MENU_SCREEN_BODY=("${MENU_OUTPUT_LINES[@]}")
    MENU_SCREEN_ACTIONS=('Продолжить')
    MENU_CHOICE=0 MENU_SCROLL=0 MENU_HOFFSET=0 MENU_ACTION_SCROLL=0
    while :; do
        menu_draw_lines
        menu_read_key || return
        if ((MENU_SMALL)); then [[ $MENU_KEY == ESC ]] && return; continue; fi
        [[ $MENU_KEY == ENTER || $MENU_KEY == ESC ]] && return
        case $MENU_KEY in
            PGUP) ((MENU_SCROLL -= MENU_BODY_AREA)); ((MENU_SCROLL<0)) && MENU_SCROLL=0 ;;
            PGDN) ((MENU_SCROLL += MENU_BODY_AREA)); menu_limit_vertical ;;
            LEFT) ((MENU_HOFFSET>0)) && ((MENU_HOFFSET-=8)) ;;
            RIGHT) ((MENU_HOFFSET+=8)); menu_limit_horizontal ;;
            HOME) MENU_SCROLL=0; MENU_HOFFSET=0 ;;
            END) MENU_SCROLL=${#MENU_SCREEN_BODY[@]}; menu_limit_vertical ;;
        esac
    done
}

menu_confirm() {
    local title=$1 body_name=${2:-} confirmation_lines=() confirmation_actions=('Отмена' 'Продолжить')
    if [[ -n $body_name ]]; then
        local -n supplied_body=$body_name
        confirmation_lines=("${supplied_body[@]}")
    else
        confirmation_lines=("$title")
    fi
    screen_select "$title" confirmation_lines confirmation_actions || return 1
    ((MENU_CHOICE == 1))
}

menu_confirm_discard() {
    local title=$1 body=() actions=('Вернуться' 'Отбросить изменения')
    body=("$title")
    screen_select 'Подтверждение' body actions || return 1
    ((MENU_CHOICE == 1))
}

menu_limit_vertical() {
    local max_scroll=$((${#MENU_SCREEN_BODY[@]}-MENU_BODY_AREA))
    ((max_scroll < 0)) && max_scroll=0
    ((MENU_SCROLL > max_scroll)) && MENU_SCROLL=$max_scroll
    ((MENU_SCROLL < 0)) && MENU_SCROLL=0
}

menu_limit_horizontal() {
    local line max_offset=0
    for line in "${MENU_SCREEN_BODY[@]}"; do
        ((${#line} > max_offset)) && max_offset=${#line}
    done
    ((max_offset > MENU_COLS-2)) && max_offset=$((max_offset-MENU_COLS+2)) || max_offset=0
    ((MENU_HOFFSET > max_offset)) && MENU_HOFFSET=$max_offset
    ((MENU_HOFFSET < 0)) && MENU_HOFFSET=0
}

menu_load_config() {
    local record key value
    local -A seen=()
    [[ -f $MENU_CONFIG ]] || return 0
    while IFS= read -r record || [[ -n $record ]]; do
        if [[ $record != *$'\t'* ]]; then
            case $record in
                backend|web|keycloak) MENU_CONFIG_WARNING="Некорректная запись: $record"; MENU_PATHS[$record]='' ;;
            esac
            continue
        fi
        key=${record%%$'\t'*}
        value=${record#*$'\t'}
        case $key in
            backend|web|keycloak|source)
                if [[ $key == source ]]; then
                    if [[ -n ${seen[$key]+x} || $value == *$'\t'* || $value == *$'\n'* ]]; then MENU_CONFIG_WARNING="Некорректная или повторная запись: $key"; MENU_SAVED_SOURCE_DIR=; continue; fi
                    seen[$key]=1
                    if ! menu_normalize_path "$value"; then MENU_CONFIG_WARNING='Некорректный путь: source'; MENU_SAVED_SOURCE_DIR=; else MENU_SAVED_SOURCE_DIR=$MENU_NORMALIZED_PATH; fi
                    continue
                fi
                if [[ -n ${seen[$key]+x} || $value == *$'\t'* || $value == *$'\n'* ]]; then
                    MENU_CONFIG_WARNING="Некорректная или повторная запись: $key"
                    MENU_PATHS[$key]=
                    continue
                fi
                seen[$key]=1
                if ! menu_normalize_path "$value"; then
                    MENU_CONFIG_WARNING="Некорректный путь: $key"
                    MENU_PATHS[$key]=
                else
                    MENU_PATHS[$key]=$MENU_NORMALIZED_PATH
                fi
                ;;
        esac
    done < "$MENU_CONFIG"
}

menu_save_config() {
    local tmp dir key value
    dir=$(dirname -- "$MENU_CONFIG")
    mkdir -p -- "$dir" || return 1
    tmp=$(umask 077; mktemp "$dir/.tdn-menu.XXXXXX") || return 1
    for key in backend web keycloak source; do
        if [[ $key == source ]]; then value=$MENU_SOURCE_DIR; else value=${MENU_DRAFT[$key]}; fi
        [[ $value != *$'\t'* && $value != *$'\n'* ]] || { rm -f -- "$tmp"; return 1; }
        printf '%s\t%s\n' "$key" "$value" >> "$tmp" || { rm -f -- "$tmp"; return 1; }
    done
    chmod 600 "$tmp" && mv -fT -- "$tmp" "$MENU_CONFIG" || { rm -f -- "$tmp"; return 1; }
    for key in backend web keycloak; do MENU_PATHS[$key]=${MENU_DRAFT[$key]}; done
    MENU_SAVED_SOURCE_DIR=$MENU_SOURCE_DIR
}

menu_normalize_path() {
    local value=$1
    [[ $value != *$'\t'* && $value != *$'\n'* ]] || return 1
    if [[ -z $value ]]; then MENU_NORMALIZED_PATH=; return 0; fi
    [[ $value == '~/'* ]] && value=$HOME/${value#\~/}
    MENU_NORMALIZED_PATH=$(realpath -m -- "$value")
}

menu_draw_editor() {
    local width viewport shown title help cursor_column
    menu_geometry
    if ((MENU_ROWS < 8 || MENU_COLS < 30)); then
        MENU_SMALL=1
        help='Окно мало — увеличьте его. Esc — назад.'
        help=${help:0:MENU_COLS-1}
        printf '\033[H\033[2J%s' "$help"
        return
    fi
    MENU_SMALL=0
    width=$((MENU_COLS-2))
    if ((MENU_EDIT_SECRET)); then
        shown='[скрыто]'
        cursor_column=${#shown}
    else
        viewport=$((MENU_EDIT_POS-width+1))
        ((viewport < 0)) && viewport=0
        shown=${MENU_EDIT_VALUE:viewport:width}
        [[ -n $shown ]] || shown='не управляется на этом хосте'
        cursor_column=$((MENU_EDIT_POS-viewport))
    fi
    title=${MENU_EDIT_TITLE:-"Путь установки — $MENU_EDIT_AREA"}
    title=${title:0:MENU_COLS-1}
    help=${MENU_EDIT_HELP:-'Enter применить  Esc отмена  Ctrl+U очистить'}
    help=${help:0:MENU_COLS-1}
    printf '\033[H\033[2J%s\033[2;1H%s\033[3;1H\033[K%s' "$title" "$help" "$shown"
    tput cnorm 2>/dev/null || :
    tput cup 2 "$cursor_column" 2>/dev/null || :
}

menu_edit_field() {
    local area=$1 value=${MENU_DRAFT[$1]} key pos viewport shown width
    pos=${#value}
    MENU_EDITING=1 MENU_EDIT_AREA=$area MENU_EDIT_SECRET=0 MENU_EDIT_TITLE="Путь установки — $area" MENU_EDIT_HELP='Enter применить  Esc отмена  Ctrl+U очистить'
    while :; do
        MENU_EDIT_VALUE=$value MENU_EDIT_POS=$pos
        menu_draw_editor
        if ((MENU_SMALL)); then
            menu_read_key || { MENU_EDITING=0; return 1; }
            [[ $MENU_KEY == ESC ]] && { MENU_EDITING=0; tput civis 2>/dev/null || :; return 1; }
            continue
        fi
        menu_read_key || { MENU_EDITING=0; return 1; }
        key=$MENU_KEY
        case $key in
            ENTER) MENU_DRAFT[$area]=$value; MENU_EDITING=0; tput civis 2>/dev/null || :; return 0 ;;
            ESC) MENU_EDITING=0; tput civis 2>/dev/null || :; return 1 ;;
            TAB|BACKTAB|UP|DOWN|UNKNOWN) ;;
            LEFT) ((pos>0)) && ((pos--)) ;;
            RIGHT) ((pos<${#value})) && ((pos++)) ;;
            HOME) pos=0 ;;
            END) pos=${#value} ;;
            $'\177'|$'\b') if ((pos>0)); then value=${value:0:pos-1}${value:pos}; ((pos--)); fi ;;
            DELETE|$'\004') if ((pos<${#value})); then value=${value:0:pos}${value:pos+1}; fi ;;
            $'\025') value=; pos=0 ;;
            *) [[ ${#key} == 1 && $key != $'\e' && $key != $'\177' ]] && { value=${value:0:pos}$key${value:pos}; ((pos++)); } ;;
        esac
    done
}

menu_edit_dotenv_value() {
    local key=$1 value=$2 required=$3 secret=$4 key_input pos
    MENU_DOTENV_RESULT=
    pos=${#value}
    MENU_EDITING=1 MENU_EDIT_AREA=$key MENU_EDIT_SECRET=$secret
    MENU_EDIT_TITLE="Значение Compose — $key"
    MENU_EDIT_HELP='Enter принять предложенное значение  Esc отменить обновление  Ctrl+U очистить'
    while :; do
        MENU_EDIT_VALUE=$value MENU_EDIT_POS=$pos
        menu_draw_editor
        if ((MENU_SMALL)); then
            menu_read_key || { MENU_EDITING=0; return 1; }
            [[ $MENU_KEY == ESC ]] && { MENU_EDITING=0; tput civis 2>/dev/null || :; return 1; }
            continue
        fi
        menu_read_key || { MENU_EDITING=0; return 1; }
        key_input=$MENU_KEY
        case $key_input in
            ENTER)
                if ((required)) && [[ -z $value ]]; then
                    MENU_EDIT_HELP='Значение обязательно; введите непустое значение.'
                    continue
                fi
                MENU_DOTENV_RESULT=$value
                MENU_EDITING=0 MENU_EDIT_SECRET=0
                tput civis 2>/dev/null || :
                return 0
                ;;
            ESC)
                MENU_EDITING=0 MENU_EDIT_SECRET=0
                tput civis 2>/dev/null || :
                return 1
                ;;
            TAB|BACKTAB|UP|DOWN|UNKNOWN) ;;
            LEFT) ((pos>0)) && ((pos--)) ;;
            RIGHT) ((pos<${#value})) && ((pos++)) ;;
            HOME) pos=0 ;;
            END) pos=${#value} ;;
            $'\177'|$'\b') if ((pos>0)); then value=${value:0:pos-1}${value:pos}; ((pos--)); fi ;;
            DELETE|$'\004') if ((pos<${#value})); then value=${value:0:pos}${value:pos+1}; fi ;;
            $'\025') value=; pos=0 ;;
            *) [[ ${#key_input} == 1 && $key_input != $'\e' && $key_input != $'\177' && $key_input != $'\n' && $key_input != $'\r' ]] && { value=${value:0:pos}$key_input${value:pos}; ((pos++)); } ;;
        esac
    done
}

menu_dotenv_parse_line() {
    local line=$1 raw char next quote= escaped=0 closed=0 rest previous
    local value= i length comment_at=-1
    MENU_DOTENV_KEY= MENU_DOTENV_VALUE=
    [[ $line =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || return 1
    MENU_DOTENV_KEY=${BASH_REMATCH[2]}
    raw=${BASH_REMATCH[3]}
    while [[ $raw == ' '* || $raw == $'\t'* ]]; do raw=${raw:1}; done
    length=${#raw}
    if ((length == 0)); then return 0; fi
    if [[ ${raw:0:1} == "'" || ${raw:0:1} == '"' ]]; then
        quote=${raw:0:1}
        for ((i=1; i<length; i++)); do
            char=${raw:i:1}
            if ((escaped)); then
                if [[ $quote == '"' ]]; then
                    case $char in
                        n) value+=$'\n' ;;
                        r) value+=$'\r' ;;
                        t) value+=$'\t' ;;
                        *) value+=$char ;;
                    esac
                else value+=$char
                fi
                escaped=0
                continue
            fi
            if [[ $char == '\' ]]; then
                next=${raw:i+1:1}
                if [[ $quote == '"' && ( $next == n || $next == r || $next == t || $next == '"' || $next == '\' ) ]]; then
                    escaped=1
                elif [[ $quote == "'" && ( $next == "$quote" || $next == '\' ) ]]; then
                    escaped=1
                else value+=$char
                fi
                continue
            fi
            if [[ $char == "$quote" ]]; then closed=1; ((i++)); break; fi
            value+=$char
        done
        ((closed)) || return 1
        rest=${raw:i}
        if [[ -n $rest ]]; then
            [[ $rest == ' '* || $rest == $'\t'* ]] || return 1
            while [[ $rest == ' '* || $rest == $'\t'* ]]; do rest=${rest:1}; done
            [[ -z $rest || ${rest:0:1} == '#' ]] || return 1
        fi
        [[ $value != *$'\n'* && $value != *$'\r'* ]] || return 1
    else
        for ((i=0; i<length; i++)); do
            char=${raw:i:1}
            [[ $char != "'" && $char != '"' ]] || return 1
            if [[ $char == '#' && $i -gt 0 ]]; then
                previous=${raw:i-1:1}
                if [[ $previous == ' ' || $previous == $'\t' ]]; then comment_at=$i; break; fi
            fi
        done
        ((comment_at < 0)) || raw=${raw:0:comment_at}
        while [[ $raw == *' ' || $raw == *$'\t' ]]; do raw=${raw:0:${#raw}-1}; done
        value=$raw
    fi
    MENU_DOTENV_VALUE=$value
}

menu_dotenv_load_file() {
    local file=$1 strict_duplicates=$2 line trimmed key
    MENU_DOTENV_VALUES=() MENU_DOTENV_ORDER=()
    [[ -f $file && ! -L $file && -r $file ]] || { MENU_DOTENV_ERROR='Файл dotenv отсутствует, недоступен или является symlink.'; return 1; }
    while IFS= read -r line || [[ -n $line ]]; do
        [[ $line == *$'\r' ]] && line=${line%$'\r'}
        trimmed=$line
        while [[ $trimmed == ' '* || $trimmed == $'\t'* ]]; do trimmed=${trimmed:1}; done
        [[ -z $trimmed || ${trimmed:0:1} == '#' ]] && continue
        if ! menu_dotenv_parse_line "$line"; then
            MENU_DOTENV_ERROR='Формат dotenv не поддерживается (только однострочные KEY=value / export KEY=value, комментарии и простые кавычки).'
            return 1
        fi
        key=$MENU_DOTENV_KEY
        if [[ -n ${MENU_DOTENV_VALUES[$key]+x} && $strict_duplicates == yes ]]; then
            MENU_DOTENV_ERROR='В шаблоне dotenv повторяется имя ключа.'
            return 1
        fi
        [[ -n ${MENU_DOTENV_VALUES[$key]+x} ]] || MENU_DOTENV_ORDER+=("$key")
        MENU_DOTENV_VALUES[$key]=$MENU_DOTENV_VALUE
    done < "$file"
    MENU_DOTENV_ERROR=
}

menu_dotenv_append_value() {
    local file=$1 key=$2 value=$3 quoted last
    [[ $key =~ ^[A-Za-z_][A-Za-z0-9_]*$ && $value != *$'\n'* && $value != *$'\r'* ]] || return 1
    quoted=${value//\\/\\\\}
    quoted=${quoted//\'/\\\'}
    if [[ -s $file ]]; then
        last=$(tail -c 1 -- "$file" 2>/dev/null; printf '.')
        last=${last%.}
        [[ $last == $'\n' ]] || printf '\n' >> "$file" || return 1
    fi
    printf "%s='%s'\n" "$key" "$quoted" >> "$file"
}

menu_compose_required_key() {
    local line
    while IFS= read -r line; do
        if [[ $line =~ required\ variable\ ([A-Za-z_][A-Za-z0-9_]*)\ is\ missing\ a\ value ]]; then
            printf '%s' "${BASH_REMATCH[1]}"
            return 0
        fi
    done < "$1"
    return 1
}

menu_config_form() {
    local -a body=() actions=('Backend + BFF' 'Web' 'Keycloak' 'Сохранить' 'Отмена')
    local key changed initial_choice=0 select_rc
    for key in backend web keycloak; do MENU_DRAFT[$key]=${MENU_PATHS[$key]}; done
    while :; do
        body=("Backend + BFF: ${MENU_DRAFT[backend]:-не управляется на этом хосте}" "Web: ${MENU_DRAFT[web]:-не управляется на этом хосте}" "Keycloak: ${MENU_DRAFT[keycloak]:-не управляется на этом хосте}" '' 'Настраивайте только нужные области' 'Enter — редактировать поле; Tab — следующее; Shift+Tab — предыдущее')
        MENU_INITIAL_CHOICE=$initial_choice
        screen_select 'Расположение установок' body actions
        select_rc=$?
        ((select_rc == 2)) && return
        ((select_rc == 1)) && MENU_CHOICE=4
        case $MENU_CHOICE in
            0) initial_choice=0; menu_edit_field backend || : ;;
            1) initial_choice=1; menu_edit_field web || : ;;
            2) initial_choice=2; menu_edit_field keycloak || : ;;
            3)
                for key in backend web keycloak; do menu_normalize_path "${MENU_DRAFT[$key]}" || { MENU_OUTPUT_LINES=('Путь содержит непредставимый символ.'); menu_result 'Ошибка'; continue 2; }; MENU_DRAFT[$key]=$MENU_NORMALIZED_PATH; done
                if menu_save_config; then MENU_OUTPUT_LINES=('Конфигурация сохранена.'); menu_result 'Конфигурация'; return; else MENU_OUTPUT_LINES=('Не удалось сохранить конфигурацию; черновик сохранён в форме.'); menu_result 'Ошибка сохранения'; fi ;;
            4)
                changed=0
                for key in backend web keycloak; do [[ ${MENU_DRAFT[$key]} == "${MENU_PATHS[$key]}" ]] || changed=1; done
                if ((changed)); then menu_confirm_discard 'Отбросить несохранённые изменения?' || continue; fi
                return ;;
        esac
    done
}

menu_compose_clear_env() {
    env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE "$@"
}

menu_compose_exec() {
    local directory=$MENU_DIRECTORY
    menu_compose_clear_env bash -c 'cd "$1" || exit; shift; exec docker "$@"' _ "$directory" "${MENU_COMPOSE_ARGS[@]}" "$@"
}

menu_prepare_compose() {
    local area=$1 interaction=${2:-yes} install candidate physical selected='' labels_output label project
    local -a files=() unique=() chooser_body=() chooser_actions=()
    MENU_COMPOSE_ARGS=() MENU_COMPOSE_FILES=() MENU_PROJECTS=()
    MENU_COMPOSE_ERROR=
    install=${MENU_PATHS[$area]}
    [[ -n $install && -d $install ]] || { MENU_COMPOSE_ERROR='путь не задан'; return 1; }
    physical=$(realpath -e -- "$install") || { MENU_COMPOSE_ERROR='каталог недоступен'; return 1; }
    if ! menu_compose_resolve_primary "$area" "$physical"; then
        MENU_COMPOSE_ERROR=$MENU_COMPOSE_RESOLVE_ERROR
        return 1
    fi
    files=("${MENU_COMPOSE_CANDIDATES[@]}")
    if ((${#files[@]} > 1)); then
        if [[ $interaction == no ]]; then MENU_COMPOSE_ERROR='несколько Compose-файлов'; return 2; fi
        MENU_COMPOSE_FILES=("${files[@]}")
        for candidate in "${files[@]}"; do chooser_actions+=("$(basename -- "$candidate")"); done
        chooser_actions+=('Отмена')
        chooser_body=("Найдено несколько Compose-файлов в $physical. Выберите нужный.")
        screen_select 'Выбор Compose' chooser_body chooser_actions || return 1
        ((${MENU_CHOICE} < ${#files[@]})) || return 1
        selected=${files[MENU_CHOICE]}
    else
        selected=${files[0]}
    fi
    MENU_DIRECTORY=$physical MENU_COMPOSE_FILE=$selected
    MENU_COMPOSE_ARGS=(compose --project-directory "$physical" -f "$selected")
    [[ ! -f $physical/.env ]] || MENU_COMPOSE_ARGS+=(--env-file "$physical/.env")
    if ! labels_output=$(menu_compose_clear_env docker ps -a --filter "label=com.docker.compose.project.working_dir=$physical" --format '{{.Label "com.docker.compose.project"}}' 2>/dev/null); then
        MENU_COMPOSE_ERROR='Docker недоступен'; return 1
    fi
    while IFS= read -r project; do [[ -z $project ]] || MENU_PROJECTS+=("$project"); done <<< "$labels_output"
    mapfile -t unique < <(printf '%s\n' "${MENU_PROJECTS[@]}" | awk 'NF && !seen[$0]++')
    MENU_PROJECTS=("${unique[@]}")
    if ((${#MENU_PROJECTS[@]} > 1)); then
        MENU_PROJECT=несколько
        if [[ $interaction == no ]]; then MENU_PROJECT='несколько'; return 0; fi
        MENU_PROJECT=
        MENU_PROJECT_OPTIONS=("${MENU_PROJECTS[@]}")
        MENU_PROJECT_OPTIONS+=('Без -p (Compose default)' 'Отмена')
        chooser_body=("Для $physical обнаружено несколько project labels. Выберите проект для изменяющей операции.")
        chooser_actions=("${MENU_PROJECT_OPTIONS[@]}")
        screen_select 'Выбор Docker project' chooser_body chooser_actions || return 1
        ((${MENU_CHOICE} < ${#MENU_PROJECTS[@]})) || { ((${MENU_CHOICE} == ${#MENU_PROJECTS[@]})) && return 0; return 1; }
        MENU_PROJECT=${MENU_PROJECTS[MENU_CHOICE]}
        MENU_COMPOSE_ARGS+=(-p "$MENU_PROJECT")
    elif ((${#MENU_PROJECTS[@]} == 1)); then
        MENU_PROJECT=${MENU_PROJECTS[0]}
        MENU_COMPOSE_ARGS+=(-p "$MENU_PROJECT")
    else
        MENU_PROJECT=
    fi
    return 0
}

menu_compose_services() {
    local output
    if output=$(menu_compose_exec config --services 2>/dev/null); then
        MENU_SERVICES=()
        [[ -z $output ]] || mapfile -t MENU_SERVICES <<< "$output"
        local -a filtered=()
        local service
        for service in "${MENU_SERVICES[@]}"; do [[ -z $service ]] || filtered+=("$service"); done
        MENU_SERVICES=("${filtered[@]}")
        ((${#MENU_SERVICES[@]}))
    else
        MENU_SERVICES=()
        return 1
    fi
}

menu_compose_actual() {
    local physical=$1 output
    local format='{{.Label "com.docker.compose.service"}}|{{.State}}|{{.Status}}|{{.Image}}|{{.Names}}|{{.Label "com.docker.compose.project"}}'
    if output=$(menu_compose_clear_env docker ps -a --filter "label=com.docker.compose.project.working_dir=$physical" --format "$format" 2>/dev/null); then
        MENU_ACTUAL_LINES=()
        [[ -z $output ]] || mapfile -t MENU_ACTUAL_LINES <<< "$output"
        return 0
    fi
    return 1
}

menu_build_dashboard() {
    local area label service line found
    local -A declared_seen=()
    MENU_SCREEN_BODY=('Сервисы / состояние')
    MENU_AVAILABLE_AREAS=()
    for area in backend web keycloak; do
        case $area in backend) label='Backend + BFF' ;; web) label=Web ;; keycloak) label=Keycloak ;; esac
        if [[ -z ${MENU_PATHS[$area]} ]]; then MENU_SCREEN_BODY+=("$label — не управляется на этом хосте"); continue; fi
        if [[ ! -d ${MENU_PATHS[$area]} ]]; then MENU_SCREEN_BODY+=("$label — не установлено: ${MENU_PATHS[$area]}"); continue; fi
        if ! menu_prepare_compose "$area" no; then
            MENU_SCREEN_BODY+=("$label — ${MENU_COMPOSE_ERROR:-не установлено}: ${MENU_PATHS[$area]}")
            continue
        fi
        MENU_AVAILABLE_AREAS+=("$area")
        MENU_SCREEN_BODY+=("$label — ${MENU_DIRECTORY} — project: ${MENU_PROJECT:-Compose default}")
        if [[ $MENU_PROJECT == несколько ]]; then MENU_SCREEN_BODY+=('  несколько Docker projects; выберите область перед изменением'); fi
    if ! menu_compose_services; then MENU_SCREEN_BODY+=('  состояние недоступно: Compose config завершился ошибкой'); continue; fi
        if ! menu_compose_actual "$MENU_DIRECTORY"; then MENU_SCREEN_BODY+=('  состояние недоступно: Docker недоступен'); continue; fi
        declared_seen=()
        for service in "${MENU_SERVICES[@]}"; do
            [[ -z $service ]] && continue
            declared_seen[$service]=1
            found=0
            for line in "${MENU_ACTUAL_LINES[@]}"; do
                [[ ${line%%|*} == "$service" ]] || continue
                MENU_SCREEN_BODY+=("  $service | ${line#*|}")
                found=1
            done
            ((found)) || MENU_SCREEN_BODY+=("  $service | не запущен")
        done
        for line in "${MENU_ACTUAL_LINES[@]}"; do
            service=${line%%|*}
            [[ -n $service && -z ${declared_seen[$service]+x} ]] || continue
            MENU_SCREEN_BODY+=("  $service | ${line#*|} | отсутствует в Compose")
        done
    done
}

menu_run() {
    local title=$1 redact=${2:-0} rc line
    shift 2
    MENU_RC=1 MENU_CANCELLED=0
    MENU_LOG=$(umask 077; mktemp "${TMPDIR:-/tmp}/tdn-menu.XXXXXX") || {
        MENU_RC=1
        if ((MENU_RUN_BATCH)); then MENU_UPDATE_LOG_LINES+=("$title: не удалось создать временный журнал."); else MENU_OUTPUT_LINES=("$title: не удалось создать временный журнал."); menu_result "$title"; fi
        return 1
    }
    MENU_TITLE=$title MENU_RUN_REDACT=$redact MENU_CHILD=
    MENU_SCREEN_ACTIONS=() MENU_CHOICE=0 MENU_SCROLL=0 MENU_HOFFSET=0 MENU_ACTION_SCROLL=0
    setsid --wait "$@" >"$MENU_LOG" 2>&1 &
    MENU_CHILD=$!
    MENU_PROGRESS=$MENU_RUN_BATCH
    while kill -0 "$MENU_CHILD" 2>/dev/null; do
        MENU_SCREEN_BODY=("Этап: $title" '' 'Выполняется…')
        if [[ $redact == 0 ]]; then
            mapfile -t MENU_OUTPUT_LINES < <(tail -n 8 "$MENU_LOG" 2>/dev/null)
            MENU_SCREEN_BODY+=("${MENU_OUTPUT_LINES[@]}")
        fi
        if ((MENU_RUN_BATCH)); then menu_draw_progress; else menu_draw_lines; fi
        local key
        if IFS= read -rsn1 -t .1 key; then
            if [[ $key == $'\003' ]]; then
                kill -TERM -- "-$MENU_CHILD" 2>/dev/null || :
                kill -TERM "$MENU_CHILD" 2>/dev/null || :
                sleep .2 2>/dev/null || :
                kill -KILL -- "-$MENU_CHILD" 2>/dev/null || :
                kill -KILL "$MENU_CHILD" 2>/dev/null || :
                wait "$MENU_CHILD" 2>/dev/null || :
                MENU_CHILD=
                MENU_CANCELLED=1
                MENU_RC=130
                MENU_PROGRESS=0
                ((MENU_RUN_BATCH)) && MENU_UPDATE_LOG_LINES+=("$title: отменено пользователем.")
                rm -f -- "$MENU_LOG"; MENU_LOG=
                return 130
            fi
        else
            rc=$?
            if ((rc != 142)); then
                kill -TERM -- "-$MENU_CHILD" 2>/dev/null || :
                kill -TERM "$MENU_CHILD" 2>/dev/null || :
                sleep .2 2>/dev/null || :
                kill -KILL -- "-$MENU_CHILD" 2>/dev/null || :
                kill -KILL "$MENU_CHILD" 2>/dev/null || :
                wait "$MENU_CHILD" 2>/dev/null || :
                MENU_CHILD= MENU_CANCELLED=1
                MENU_RC=130 MENU_PROGRESS=0
                ((MENU_RUN_BATCH)) && MENU_UPDATE_LOG_LINES+=("$title: ввод завершён; операция отменена.")
                rm -f -- "$MENU_LOG"; MENU_LOG=
                return 130
            fi
        fi
    done
    wait "$MENU_CHILD"; rc=$?
    MENU_CHILD=
    MENU_RC=$rc
    MENU_PROGRESS=0
    if [[ $redact == 0 ]]; then mapfile -t MENU_OUTPUT_LINES < "$MENU_LOG"; else MENU_OUTPUT_LINES=(); fi
    rm -f -- "$MENU_LOG"; MENU_LOG=
    if ((MENU_RUN_BATCH)); then
        MENU_UPDATE_LOG_LINES+=("— $title —")
        if [[ $redact == 0 ]]; then MENU_UPDATE_LOG_LINES+=("${MENU_OUTPUT_LINES[@]}"); else MENU_UPDATE_LOG_LINES+=("Вывод скрыт; код завершения: $rc"); fi
        MENU_UPDATE_LOG_LINES+=("Код завершения: $rc")
        return "$rc"
    fi
    MENU_OUTPUT_LINES+=("Код завершения: $rc")
    menu_result "$title"
    return "$rc"
}

menu_area_selector() {
    local mode=$1 area label candidate physical found title
    local -a body=() actions=()
    MENU_SELECTED_AREAS=()
    for area in backend web keycloak; do
        physical=${MENU_PATHS[$area]}
        found=0
        if [[ -n $physical && -d $physical ]]; then
            physical=$(realpath -e -- "$physical") || physical=
            for candidate in compose.yaml compose.yml docker-compose.yaml docker-compose.yml; do
                [[ -n $physical && -f $physical/$candidate ]] && found=1
            done
        fi
        if ((found)); then
            MENU_SELECTED_AREAS+=("$area")
            case $area in backend) label='Backend + BFF' ;; web) label=Web ;; keycloak) label=Keycloak ;; esac
            actions+=("$label")
        fi
    done
    ((${#MENU_SELECTED_AREAS[@]})) || { MENU_OUTPUT_LINES=('Нет доступных установок с Compose.'); menu_result 'Сервисы'; return 1; }
    actions+=('Назад')
    body=('Выберите существующую установку.')
    case $mode in restart) title='Перезапуск — область' ;; stop) title='Выключение — область' ;; esac
    screen_select "$title" body actions || return 1
    ((${MENU_CHOICE} < ${#MENU_SELECTED_AREAS[@]})) || return 1
    MENU_SELECTED_AREAS=("${MENU_SELECTED_AREAS[MENU_CHOICE]}")
}

menu_service_action() {
    local action=$1 area verb label output service i title
    local -a body=() actions=() selected=() services=()
    MENU_OUTPUT_LINES=()
    if ! menu_require docker setsid tail; then menu_result 'Зависимости'; return; fi
    if [[ $action == update ]]; then menu_update; return; fi
    menu_area_selector "$action" || return
    area=${MENU_SELECTED_AREAS[0]}
    if ! menu_prepare_compose "$area"; then MENU_OUTPUT_LINES=("Compose недоступен: $MENU_COMPOSE_ERROR"); menu_result 'Сервисы'; return; fi
    if ! menu_compose_services; then MENU_OUTPUT_LINES=('Состояние недоступно: Compose не смог получить список сервисов.'); menu_result 'Сервисы'; return; fi
    services=("${MENU_SERVICES[@]}")
    actions=('Все объявленные сервисы' "${services[@]}" 'Назад')
    body=("$area — $MENU_DIRECTORY — project: ${MENU_PROJECT:-Compose default}")
    case $action in restart) title='Перезапуск сервисов' ;; stop) title='Выключение сервисов' ;; *) title=$action ;; esac
    screen_select "$title — сервисы" body actions || return
    i=$MENU_CHOICE
    ((${i} < ${#services[@]}+1)) || return
    if ((i == 0)); then selected=("${services[@]}"); else selected=("${services[i-1]}"); fi
    MENU_OUTPUT_LINES=("Область: $area" "Каталог: $MENU_DIRECTORY" "Compose: $MENU_COMPOSE_FILE" "Проект: ${MENU_PROJECT:-Compose default}" "Сервисы: ${selected[*]}")
    menu_confirm "Подтвердите: $title." MENU_OUTPUT_LINES || return
    verb=restart; [[ $action != stop ]] || verb=stop
    menu_run "$title" 1 bash -c 'cd "$1" || exit; shift; exec env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE docker "$@"' _ "$MENU_DIRECTORY" "${MENU_COMPOSE_ARGS[@]}" "$verb" "${selected[@]}"
}

menu_update_execute() {
    local area install_real source_real root status_output service target rc reason campaign_selected=0 source_revision
    local -a make_targets=() selected_services=() targets=()
    local -A seen_targets=()
    MENU_UPDATE_ERROR=
    MENU_UPDATE_APPLIED=() MENU_UPDATE_FAILED=()
    if ! menu_require git setsid tail docker; then
        MENU_UPDATE_ERROR=${MENU_OUTPUT_LINES[*]}
        MENU_UPDATE_LOG_LINES+=("Ошибка: $MENU_UPDATE_ERROR")
        return 1
    fi
    read -r -a selected_services <<< "${MENU_PLAN_SERVICES[backend]}"
    for service in "${selected_services[@]}"; do
        [[ $service == campaign-service ]] && campaign_selected=1
    done
    if ((campaign_selected)); then
        menu_prepare_saved_plan backend
        if ! menu_compose_services; then
            MENU_UPDATE_ERROR='Не удалось проверить зависимости Campaign Service в установленном Compose.'
            MENU_UPDATE_LOG_LINES+=("Ошибка: $MENU_UPDATE_ERROR")
            return 1
        fi
        local redis_declared=0
        for service in "${MENU_SERVICES[@]}"; do [[ $service != campaign-redis ]] || redis_declared=1; done
        if ((!redis_declared)); then
            MENU_UPDATE_ERROR='В установленном backend Compose отсутствует campaign-redis. Обновление остановлено без изменения bundle; обновите Compose отдельным согласованным действием.'
            MENU_UPDATE_LOG_LINES+=("Ошибка: $MENU_UPDATE_ERROR")
            return 1
        fi
        MENU_UPDATE_LOG_LINES+=('Campaign Service dependency: campaign-redis (AOF persistence in the existing Compose bundle).')
    fi
    for area in backend web keycloak; do
        [[ -n ${MENU_PATHS[$area]} ]] || continue
        install_real=$(realpath -m -- "${MENU_PATHS[$area]}") || { MENU_UPDATE_ERROR="Не удалось определить путь установки: $area"; return 1; }
        if menu_paths_overlap "$MENU_SOURCE_DIR" "$install_real"; then
            MENU_UPDATE_ERROR="Кэш исходников пересекается с каталогом установки: $install_real"
            return 1
        fi
        read -r -a selected_services <<< "${MENU_PLAN_SERVICES[$area]}"
        for service in "${selected_services[@]}"; do
            target=
            case "$area:$service" in
                backend:users-service) target=build-users-service ;;
                backend:campaign-service) target=build-campaign-service ;;
                backend:account-service) target=build-account-service ;;
                backend:api-gateway) target=build-api-gateway ;;
                backend:bff-web) target=build-bff-web ;;
                web:campaign) target=build-web-campaign ;;
                web:profile) target=build-web-profile ;;
                web:login) target=build-web-login ;;
                web:hub) target=build-web-hub ;;
                web:nginx) target=build-web-proxy ;;
            esac
            if [[ -n $target && -z ${seen_targets[$target]+x} ]]; then
                seen_targets[$target]=1
                make_targets+=("$target")
            fi
        done
    done
    if ((${#make_targets[@]})); then
        if ! menu_require make; then
            MENU_UPDATE_ERROR=${MENU_OUTPUT_LINES[*]}
            MENU_UPDATE_LOG_LINES+=("Ошибка: $MENU_UPDATE_ERROR")
            return 1
        fi
    fi
    if [[ -e $MENU_SOURCE_DIR/.git ]]; then
        source_real=$(realpath -e -- "$MENU_SOURCE_DIR") || { MENU_UPDATE_ERROR='Не удалось разрешить каталог checkout.'; return 1; }
        root=$(git -C "$source_real" rev-parse --show-toplevel 2>/dev/null) || { MENU_UPDATE_ERROR='Кэш исходников не является Git checkout.'; return 1; }
        root=$(realpath -e -- "$root") || { MENU_UPDATE_ERROR='Не удалось определить корень Git checkout.'; return 1; }
        [[ $root == "$source_real" ]] || { MENU_UPDATE_ERROR='Кэш исходников не является корнем Git checkout.'; return 1; }
        if ! status_output=$(git -C "$source_real" status --porcelain); then MENU_UPDATE_ERROR='Не удалось проверить локальные изменения checkout.'; return 1; fi
        [[ -z $status_output ]] || { MENU_UPDATE_ERROR='Checkout содержит локальные изменения; обновление остановлено.'; return 1; }
        if ! menu_run 'Получение исходников' 0 env GIT_TERMINAL_PROMPT=0 git -C "$source_real" pull --ff-only origin "$MENU_REF"; then
            if ((MENU_CANCELLED)); then MENU_UPDATE_ERROR='Обновление отменено при получении исходников.'; else MENU_UPDATE_ERROR="Не удалось получить исходники (код $MENU_RC)."; fi
            return 1
        fi
    else
        if [[ -e $MENU_SOURCE_DIR ]] && { [[ ! -d $MENU_SOURCE_DIR ]] || [[ -n $(find "$MENU_SOURCE_DIR" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null) ]]; }; then
            MENU_UPDATE_ERROR='Каталог кэша занят и не является checkout.'
            return 1
        fi
        mkdir -p -- "$(dirname -- "$MENU_SOURCE_DIR")" || { MENU_UPDATE_ERROR='Не удалось создать родительский каталог кэша.'; return 1; }
        if [[ -d $MENU_SOURCE_DIR ]] && [[ -z $(find "$MENU_SOURCE_DIR" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null) ]]; then
            rmdir -- "$MENU_SOURCE_DIR" || { MENU_UPDATE_ERROR='Не удалось подготовить каталог кэша.'; return 1; }
        fi
        if ! menu_run 'Загрузка исходников' 0 env GIT_TERMINAL_PROMPT=0 git clone --branch "$MENU_REF" --single-branch -- "$MENU_REPOSITORY" "$MENU_SOURCE_DIR"; then
            if ((MENU_CANCELLED)); then MENU_UPDATE_ERROR='Обновление отменено при загрузке исходников.'; else MENU_UPDATE_ERROR="Не удалось загрузить исходники (код $MENU_RC)."; fi
            return 1
        fi
        source_real=$(realpath -e -- "$MENU_SOURCE_DIR") || { MENU_UPDATE_ERROR='Не удалось разрешить загруженный checkout.'; return 1; }
        root=$(git -C "$source_real" rev-parse --show-toplevel 2>/dev/null) || { MENU_UPDATE_ERROR='Загруженные исходники не являются Git checkout.'; return 1; }
        root=$(realpath -e -- "$root") || { MENU_UPDATE_ERROR='Не удалось определить корень загруженного checkout.'; return 1; }
        [[ $root == "$source_real" ]] || { MENU_UPDATE_ERROR='Загруженный каталог не является корнем Git checkout.'; return 1; }
    fi
    source_revision=$(git -C "$source_real" rev-parse HEAD 2>/dev/null) || { MENU_UPDATE_ERROR='Не удалось определить commit собранных исходников.'; return 1; }
    [[ $source_revision =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ ]] || { MENU_UPDATE_ERROR='Commit собранных исходников не является полным SHA.'; return 1; }
    if ((${#make_targets[@]})); then
        if ! menu_run 'Сборка выбранных сервисов' 0 env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE -u BUILD_FLAGS -u IMAGE_TAG make -C "$source_real" "${make_targets[@]}" SERVICE= IMAGE_TAG=latest WEB_BUILD_ENV=template.env.build BUILD_FLAGS=; then
            if ((MENU_CANCELLED)); then MENU_UPDATE_ERROR='Обновление отменено во время сборки; сервисы не пересоздавались.'; else MENU_UPDATE_ERROR="Сборка выбранных сервисов завершилась с кодом $MENU_RC; сервисы не пересоздавались."; fi
            return 1
        fi
    fi
    if ((campaign_selected)); then
        menu_prepare_saved_plan backend
        if ! menu_run 'Запуск зависимости Campaign — campaign-redis' 1 bash -c 'cd "$1" || exit; shift; exec env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE docker "$@"' _ "$MENU_DIRECTORY" "${MENU_COMPOSE_ARGS[@]}" up -d --wait campaign-redis; then
            if ((MENU_CANCELLED)); then MENU_UPDATE_ERROR='Обновление отменено при запуске campaign-redis; Campaign Service не пересоздавался.'; else MENU_UPDATE_ERROR="Не удалось запустить campaign-redis (код $MENU_RC); Campaign Service не пересоздавался."; fi
            return 1
        fi
    fi
    for area in keycloak; do
        [[ -n ${MENU_PLAN_SERVICES[$area]} ]] || continue
        menu_prepare_saved_plan "$area"
        if ! menu_run 'Загрузка образа Keycloak' 1 bash -c 'cd "$1" || exit; shift; exec env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE docker "$@"' _ "$MENU_DIRECTORY" "${MENU_COMPOSE_ARGS[@]}" pull keycloak; then
            if ((MENU_CANCELLED)); then MENU_UPDATE_ERROR='Обновление отменено при загрузке Keycloak; сервисы не пересоздавались.'; else MENU_UPDATE_ERROR="Не удалось загрузить образ Keycloak (код $MENU_RC); сервисы не пересоздавались."; fi
            return 1
        fi
    done
    for area in backend web keycloak; do
        [[ -n ${MENU_PLAN_SERVICES[$area]} ]] || continue
        menu_prepare_saved_plan "$area"
        read -r -a targets <<< "${MENU_PLAN_SERVICES[$area]}"
        if menu_run "Пересоздание сервисов — $area" 1 bash -c 'cd "$1" || exit; shift; exec env -u COMPOSE_FILE -u COMPOSE_PROJECT_NAME -u COMPOSE_PROFILES -u COMPOSE_ENV_FILES -u COMPOSE_PATH_SEPARATOR -u COMPOSE_DISABLE_ENV_FILE docker "$@"' _ "$MENU_DIRECTORY" "${MENU_COMPOSE_ARGS[@]}" up -d --no-deps --force-recreate "${targets[@]}"; then
            MENU_UPDATE_APPLIED+=("$area")
            if [[ $area == backend || $area == web ]]; then
                if menu_record_deployed_revisions "$area" "${MENU_PLAN_DIR[$area]}" "$source_revision" "${targets[@]}"; then
                    MENU_UPDATE_LOG_LINES+=("Installed revision map updated for selected services in $area.")
                else
                    MENU_UPDATE_LOG_LINES+=("Warning: could not update deployed revision map for $area; its version may remain unknown.")
                fi
                if [[ $area == backend ]]; then MENU_BACKEND_REVISION_STATE=unknown; else MENU_WEB_REVISION_STATE=unknown; fi
            fi
        elif ((MENU_CANCELLED)); then
            MENU_UPDATE_ERROR='Обновление отменено во время пересоздания сервисов.'
            MENU_UPDATE_FAILED+=("$area (отмена; область могла быть частично пересоздана)")
            return 130
        else
            MENU_UPDATE_FAILED+=("$area (код $MENU_RC; возможны частично пересозданные сервисы)")
        fi
    done
    return 0
}

menu_update() {
    local MENU_RUN_BATCH=1 picker_rc area reason
    local -a confirmation_lines=() confirmation_actions=('Отмена' 'Продолжить')
    MENU_OUTPUT_LINES=() MENU_UPDATE_LOG_LINES=() MENU_SELECTED_AREAS=()
    MENU_UPDATE_ERROR= MENU_UPDATE_APPLIED=() MENU_UPDATE_FAILED=()
    if ! menu_require docker; then
        MENU_OUTPUT_LINES=("${MENU_OUTPUT_LINES[@]}")
        menu_result 'Обновление сервисов'
        return
    fi
    menu_update_snapshot || :
    MENU_UPDATE_PICKING=1
    menu_update_picker
    picker_rc=$?
    MENU_UPDATE_PICKING=0
    ((picker_rc == 0)) || return
    menu_update_selection_count
    if ((MENU_UPDATE_COUNT == 0)); then return; fi
    confirmation_lines=("Выбрано сервисов: $MENU_UPDATE_COUNT")
    for area in backend web keycloak; do
        [[ -n ${MENU_PLAN_SERVICES[$area]} ]] || continue
        confirmation_lines+=("$area: ${MENU_PLAN_SERVICES[$area]}")
        if [[ $area == backend && " ${MENU_PLAN_SERVICES[$area]} " == *' campaign-service '* ]]; then
            confirmation_lines+=('Зависимость: campaign-redis будет запущен/проверен без принудительного пересоздания; существующий Compose bundle не изменяется.')
        fi
    done
    menu_confirm 'Подтвердите обновление сервисов' confirmation_lines || return
    if ! menu_update_execute; then
        reason=$MENU_UPDATE_ERROR
    else
        reason=
    fi
    MENU_OUTPUT_LINES=("Отмечено сервисов: $MENU_UPDATE_COUNT")
    if ((${#MENU_UPDATE_APPLIED[@]})); then MENU_OUTPUT_LINES+=("Пересоздание выполнено: ${MENU_UPDATE_APPLIED[*]}"); fi
    if ((${#MENU_UPDATE_FAILED[@]})); then MENU_OUTPUT_LINES+=("Пересоздание не выполнено: ${MENU_UPDATE_FAILED[*]}"); fi
    if [[ -n $reason ]]; then
        MENU_OUTPUT_LINES+=("Результат: $reason")
        if ((${#MENU_UPDATE_APPLIED[@]} == 0 && ${#MENU_UPDATE_FAILED[@]} == 0)); then MENU_OUTPUT_LINES+=('Пересоздание сервисов не выполнялось.'); fi
    fi
    if ((${#MENU_UPDATE_LOG_LINES[@]})); then MENU_OUTPUT_LINES+=('' 'Журнал операции:' "${MENU_UPDATE_LOG_LINES[@]}"); fi
    menu_result 'Результат обновления сервисов'
}

menu_restore_terminal() {
    if ((MENU_SCREEN)); then
        tput cnorm 2>/dev/null || :
        printf '\033[?1049l'
        [[ -z $MENU_STTY ]] || stty "$MENU_STTY" 2>/dev/null || :
        MENU_SCREEN=0
    fi
}

menu_reenter_terminal() {
    [[ -t 0 && -t 1 ]] || return 1
    menu_enter
}

menu_prepare_saved_plan() {
    local area=$1 file=${MENU_PLAN_COMPOSE[$1]} project=${MENU_PLAN_PROJECT[$1]}
    MENU_DIRECTORY=${MENU_PLAN_DIR[$area]}
    MENU_COMPOSE_FILE=$file
    MENU_COMPOSE_ARGS=(compose --project-directory "$MENU_DIRECTORY" -f "$file")
    [[ ! -f $MENU_DIRECTORY/.env ]] || MENU_COMPOSE_ARGS+=(--env-file "$MENU_DIRECTORY/.env")
    [[ -z $project ]] || MENU_COMPOSE_ARGS+=(-p "$project")
}

menu_record_deployed_revisions() {
    local area=$1 directory=$2 revision=$3 marker=$2/.tdn-deployed-revisions.tsv line service value temp known
    shift 3
    local -a known_services=()
    local -A revisions=() selected=()
    [[ $revision =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ && -d $directory ]] || return 1
    case $area in
        backend) known_services=(users-service campaign-service account-service api-gateway bff-web) ;;
        web) known_services=(campaign profile login hub nginx) ;;
        *) return 1 ;;
    esac
    for service in "$@"; do
        known=0
        for value in "${known_services[@]}"; do [[ $service != "$value" ]] || known=1; done
        ((known)) || return 1
        selected[$service]=1
    done
    if [[ -e $marker || -L $marker ]]; then
        [[ -f $marker && ! -L $marker ]] || return 1
        while IFS= read -r line || [[ -n $line ]]; do
            [[ $line == *$'\t'* && $line != *$'\t'*$'\t'* ]] || continue
            service=${line%%$'\t'*}
            value=${line#*$'\t'}
            [[ $value =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ ]] || continue
            for known in "${known_services[@]}"; do
                if [[ $service == "$known" && -z ${selected[$service]+x} ]]; then revisions[$service]=$value; break; fi
            done
        done < "$marker"
    fi
    for service in "${!selected[@]}"; do revisions[$service]=$revision; done
    temp=$(umask 077; mktemp "$directory/.tdn-deployed-revisions.XXXXXX") || return 1
    for service in "${known_services[@]}"; do
        [[ -n ${revisions[$service]+x} ]] || continue
        printf '%s\t%s\n' "$service" "${revisions[$service]}" >> "$temp" || { rm -f -- "$temp"; return 1; }
    done
    if ! chmod 600 "$temp" || ! mv -fT -- "$temp" "$marker"; then rm -f -- "$temp"; return 1; fi
}

menu_compose_patch_keycloak_integration() {
    local installed=$1 staged=$2 temp=$3 line count=0 exact=0 staged_count=0 staged_exact=0
    local managed='      TDN_BFF_CLIENT_SECRET: ${TDN_BFF_CLIENT_SECRET:?Set TDN_BFF_CLIENT_SECRET in .env}'
    while IFS= read -r line || [[ -n $line ]]; do
        [[ $line == *TDN_BFF_CLIENT_SECRET* ]] || continue
        ((count++))
        [[ $line == "$managed" ]] && ((exact++))
    done < "$installed"
    ((count == exact && exact <= 1)) || return 1
    while IFS= read -r line || [[ -n $line ]]; do
        [[ $line == *TDN_BFF_CLIENT_SECRET* ]] || continue
        ((staged_count++))
        [[ $line == "$managed" ]] && ((staged_exact++))
    done < "$staged"
    ((staged_count == staged_exact && staged_exact <= 1)) || return 1
    ((exact == 1)) || return 0
    ((staged_exact == 1)) && return 0
    local anchor='      KC_BOOTSTRAP_ADMIN_PASSWORD: ${KEYCLOAK_ADMIN_PASSWORD:?Run the Keycloak setup script first}'
    awk -v anchor="$anchor" -v managed="$managed" '$0 == anchor { count++; print; print managed; next } { print } END { if (count != 1) exit 1 }' "$staged" > "$temp" || return 1
    mv -fT -- "$temp" "$staged"
}

menu_compose_update_key_is_secret() {
    local normalized=${1,,}
    [[ $normalized =~ (^|_)(password|secret|token|key)(_|$) || $normalized == *apikey* ]]
}

menu_compose_update_append_key() {
    local file=$1 key=$2 value=$3
    menu_dotenv_append_value "$file" "$key" "$value"
}

menu_compose_update_stage() {
    local area=$1 install=$2 stage_dir=$3 compose_name source_rel target_revision source_env
    local live_compose live_env=$2/.env live_example=$2/.env.example active_compose mode_reference path candidate base original backup
    local staged_compose=$3/compose.next staged_env=$3/env.next staged_example=$3/env-example.next
    local log_file=$3/compose-config.log key default secret lower required_value result existing_present candidate
    local -A existing_values=() example_values=()
    local -a example_keys=()
    MENU_COMPOSE_MISSING_KEYS=() MENU_COMPOSE_REQUIRED_KEYS=()
    MENU_COMPOSE_UPDATE_FILES=() MENU_COMPOSE_UPDATE_BACKUPS=() MENU_COMPOSE_UPDATE_ORIGINALS=() MENU_COMPOSE_UPDATE_BACKED_UP=()
    MENU_COMPOSE_UPDATE_TARGET_INSTALLED=0
    MENU_OUTPUT_LINES=()
    menu_compose_canonical_name "$area" || { MENU_OUTPUT_LINES=('Неизвестная область установки.'); return 1; }
    compose_name=$MENU_COMPOSE_CANONICAL_NAME
    live_compose=$install/$compose_name
    menu_compose_resolve_primary "$area" "$install" || { MENU_OUTPUT_LINES=("${MENU_COMPOSE_RESOLVE_ERROR:-Compose-файл не найден}. Установленные файлы не менялись."); return 1; }
    active_compose=$MENU_COMPOSE_RESOLVED_ACTIVE
    MENU_COMPOSE_UPDATE_ACTIVE=$active_compose
    MENU_COMPOSE_UPDATE_FILES=("${MENU_COMPOSE_CANDIDATES[@]}")
    for path in "${MENU_COMPOSE_UPDATE_FILES[@]}"; do
        base=${path##*/}
        backup=$path.previous
        original=$stage_dir/original.$base
        if [[ -e $backup || -L $backup ]]; then
            MENU_OUTPUT_LINES=("Резервная копия уже существует: $backup. Она не будет перезаписана.")
            return 1
        fi
        cp -- "$path" "$original" || { MENU_OUTPUT_LINES=("Не удалось подготовить staging-копию $path."); return 1; }
        MENU_COMPOSE_UPDATE_BACKUPS+=("$backup")
        MENU_COMPOSE_UPDATE_ORIGINALS+=("$original")
        MENU_COMPOSE_UPDATE_BACKED_UP+=(0)
    done
    [[ -f $live_env && ! -L $live_env && -r $live_env ]] || { MENU_OUTPUT_LINES=("Требуется читаемый обычный .env; существующий файл не изменён: $live_env"); return 1; }
    if [[ -e $live_example || -L $live_example ]]; then
        [[ -f $live_example && ! -L $live_example ]] || { MENU_OUTPUT_LINES=("Файл .env.example является symlink или не обычным файлом: $live_example"); return 1; }
    fi
    for candidate in "$live_env.previous"; do
        if [[ -e $candidate || -L $candidate ]]; then
            MENU_OUTPUT_LINES=("Резервная копия уже существует или занята: $candidate. Она не будет перезаписана.")
            return 1
        fi
    done
    if [[ -f $live_example && ( -e $live_example.previous || -L $live_example.previous ) ]]; then
        MENU_OUTPUT_LINES=("Резервная копия уже существует или занята: $live_example.previous. Она не будет перезаписана.")
        return 1
    fi
    if ! menu_compose_clear_env env GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=/bin/false SSH_ASKPASS=/bin/false bash -c 'git init --bare --quiet "$1" && timeout --signal=TERM 10s git -C "$1" fetch --quiet --depth=1 --no-tags "$2" "$3"' _ "$stage_dir/source.git" "$MENU_REPOSITORY" "$MENU_REF"; then
        MENU_OUTPUT_LINES=('Не удалось получить Compose-шаблон из настроенного Git-источника; установленные файлы не менялись.')
        return 1
    fi
    target_revision=$(git -C "$stage_dir/source.git" rev-parse --verify 'FETCH_HEAD^{commit}' 2>/dev/null) || target_revision=
    [[ $target_revision =~ ^[[:xdigit:]]{40}([[:xdigit:]]{24})?$ ]] || { MENU_OUTPUT_LINES=('Удалённый источник не вернул commit; установленные файлы не менялись.'); return 1; }
    source_rel=deploy/$area/$compose_name
    source_env=deploy/$area/.env.example
    if ! git -C "$stage_dir/source.git" show "$target_revision:$source_rel" > "$staged_compose" 2>/dev/null ||
        ! git -C "$stage_dir/source.git" show "$target_revision:$source_env" > "$staged_example" 2>/dev/null; then
        MENU_OUTPUT_LINES=('В выбранном commit отсутствует ожидаемый Compose bundle; установленные файлы не менялись.')
        return 1
    fi
    [[ -s $staged_compose && -s $staged_example ]] || { MENU_OUTPUT_LINES=('Compose bundle пуст; установленные файлы не менялись.'); return 1; }
    cp -- "$active_compose" "$stage_dir/compose.original" && cp -- "$live_env" "$stage_dir/env.original" || {
        MENU_OUTPUT_LINES=('Не удалось подготовить безопасную staging-копию; установленные файлы не менялись.')
        return 1
    }
    if [[ -f $live_example ]]; then cp -- "$live_example" "$stage_dir/env-example.original" || { MENU_OUTPUT_LINES=('Не удалось подготовить staging-копию .env.example; установленные файлы не менялись.'); return 1; }; fi
    cp -- "$stage_dir/env.original" "$staged_env" || { MENU_OUTPUT_LINES=('Не удалось подготовить staging .env; установленные файлы не менялись.'); return 1; }
    if [[ $area == keycloak ]]; then
        for path in "${MENU_COMPOSE_UPDATE_FILES[@]}"; do
            if ! menu_compose_patch_keycloak_integration "$path" "$staged_compose" "$stage_dir/compose.patch"; then
                MENU_OUTPUT_LINES=('Keycloak Compose содержит неизвестное изменение BFF client integration; автоматическое обновление остановлено без изменения файлов.')
                return 1
            fi
        done
    fi
    if ! menu_dotenv_load_file "$staged_env" no; then MENU_OUTPUT_LINES=("$MENU_DOTENV_ERROR" 'Установленные файлы не менялись.'); return 1; fi
    for key in "${MENU_DOTENV_ORDER[@]}"; do existing_values[$key]=${MENU_DOTENV_VALUES[$key]}; done
    if ! menu_dotenv_load_file "$staged_example" yes; then MENU_OUTPUT_LINES=("$MENU_DOTENV_ERROR" 'Установленные файлы не менялись.'); return 1; fi
    example_keys=("${MENU_DOTENV_ORDER[@]}")
    for key in "${example_keys[@]}"; do example_values[$key]=${MENU_DOTENV_VALUES[$key]}; done
    : > "$stage_dir/missing-key-names"
    for key in "${example_keys[@]}"; do
        [[ -n ${existing_values[$key]+x} ]] && continue
        default=${example_values[$key]}
        secret=0
        menu_compose_update_key_is_secret "$key" && secret=1
        if ! menu_edit_dotenv_value "$key" "$default" 0 "$secret"; then return 2; fi
        result=$MENU_DOTENV_RESULT
        if [[ $result == *$'\n'* || $result == *$'\r'* ]] || ! menu_compose_update_append_key "$staged_env" "$key" "$result"; then
            MENU_OUTPUT_LINES=("Не удалось добавить ключ $key: поддерживаются только однострочные dotenv-значения.")
            return 1
        fi
        existing_values[$key]=$result
        MENU_COMPOSE_MISSING_KEYS+=("$key")
    done
    mode_reference=$live_compose
    [[ -f $live_compose ]] || mode_reference=$active_compose
    chmod --reference="$mode_reference" "$staged_compose" || { MENU_OUTPUT_LINES=('Не удалось сохранить права Compose staging-файла.'); return 1; }
    chmod 600 "$staged_env" || { MENU_OUTPUT_LINES=('Не удалось защитить staged .env.'); return 1; }
    if [[ -f $live_example ]]; then chmod --reference="$live_example" "$staged_example" || { MENU_OUTPUT_LINES=('Не удалось сохранить права .env.example.'); return 1; }
    else chmod 644 "$staged_example" || { MENU_OUTPUT_LINES=('Не удалось установить права .env.example.'); return 1; }
    fi
    while ! menu_compose_clear_env docker compose --project-directory "$install" --env-file "$staged_env" -f "$staged_compose" config --quiet > "$log_file" 2>&1; do
        required_value=$(menu_compose_required_key "$log_file") || required_value=
        if [[ -z $required_value ]]; then
            MENU_OUTPUT_LINES=('Compose config validation завершилась ошибкой; установленные файлы не менялись. Причина не относится к распознанному пустому обязательному .env ключу.')
            return 1
        fi
        if [[ -n ${existing_values[$required_value]+x} && -n ${existing_values[$required_value]} ]]; then
            MENU_OUTPUT_LINES=("Compose сообщил об обязательном ключе $required_value, но его staged значение непустое; автоматическое исправление остановлено.")
            return 1
        fi
        default=${example_values[$required_value]-}
        secret=0
        menu_compose_update_key_is_secret "$required_value" && secret=1
        if ! menu_edit_dotenv_value "$required_value" "$default" 1 "$secret"; then return 2; fi
        result=$MENU_DOTENV_RESULT
        if [[ $result == *$'\n'* || $result == *$'\r'* ]] || ! menu_compose_update_append_key "$staged_env" "$required_value" "$result"; then
            MENU_OUTPUT_LINES=("Не удалось сохранить обязательный ключ $required_value; установленные файлы не менялись.")
            return 1
        fi
        existing_values[$required_value]=$result
        existing_present=0
        for candidate in "${MENU_COMPOSE_REQUIRED_KEYS[@]}"; do [[ $candidate != "$required_value" ]] || existing_present=1; done
        ((existing_present)) || MENU_COMPOSE_REQUIRED_KEYS+=("$required_value")
    done
    cp -- "$staged_compose" "$stage_dir/compose.target" && cp -- "$staged_env" "$stage_dir/env.target" || {
        MENU_OUTPUT_LINES=('Не удалось сохранить контрольные staging-копии; установленные файлы не менялись.')
        return 1
    }
    return 0
}

menu_compose_update_save_backup() {
    local source=$1 backup=$2 mode_reference=$3 private=$4 directory=${2%/*} name=${2##*/} temp
    [[ ! -e $backup && ! -L $backup ]] || return 1
    temp=$(umask 077; mktemp "$directory/.$name.XXXXXX") || return 1
    MENU_TEMP_FILES+=("$temp")
    if ! cp -- "$source" "$temp"; then rm -f -- "$temp"; return 1; fi
    if ((private)); then chmod 600 "$temp" || { rm -f -- "$temp"; return 1; }
    elif ! chmod --reference="$mode_reference" "$temp"; then rm -f -- "$temp"; return 1
    fi
    if ! mv -nT -- "$temp" "$backup" || [[ -e $temp || -L $temp ]]; then rm -f -- "$temp"; return 1; fi
}

menu_compose_update_move_noclobber() {
    local source=$1 destination=$2
    [[ ! -e $destination && ! -L $destination ]] || return 1
    mv -nT -- "$source" "$destination" || return 1
    [[ ! -e $source && ! -L $source ]]
}

menu_compose_update_restore() {
    local original=$1 live=$2 private=$3 directory=${2%/*} name=${2##*/} temp
    temp=$(umask 077; mktemp "$directory/.$name.rollback.XXXXXX") || return 1
    if ! cp -- "$original" "$temp"; then rm -f -- "$temp"; return 1; fi
    if ((private)); then chmod 600 "$temp" || { rm -f -- "$temp"; return 1; }
    elif ! chmod --reference="$live" "$temp"; then rm -f -- "$temp"; return 1
    fi
    if ! mv -fT -- "$temp" "$live"; then rm -f -- "$temp"; return 1; fi
}

menu_compose_update_rollback_compose() {
    local install=$1 compose_name=$2 expected=$3 i failed=0
    if ((MENU_COMPOSE_UPDATE_TARGET_INSTALLED)); then
        if [[ -e $install/$compose_name || -L $install/$compose_name ]]; then
            if cmp -s -- "$install/$compose_name" "$expected"; then
                rm -f -- "$install/$compose_name" || failed=1
            else
                failed=1
            fi
        fi
        MENU_COMPOSE_UPDATE_TARGET_INSTALLED=0
    fi
    for ((i=${#MENU_COMPOSE_UPDATE_FILES[@]}-1; i>=0; i--)); do
        [[ ${MENU_COMPOSE_UPDATE_BACKED_UP[i]:-0} == 1 ]] || continue
        if menu_compose_update_move_noclobber "${MENU_COMPOSE_UPDATE_BACKUPS[i]}" "${MENU_COMPOSE_UPDATE_FILES[i]}"; then
            MENU_COMPOSE_UPDATE_BACKED_UP[i]=0
        else
            failed=1
        fi
    done
    ((failed == 0))
}

menu_compose_update_commit() {
    local area=$1 install=$2 stage_dir=$3 compose_name=$4 live_compose=$2/$4 live_env=$2/.env live_example=$2/.env.example
    local backup_env=$2/.env.previous backup_example=$2/.env.example.previous
    local rollback_failed=0 i compose_backups=
    local -a current_files=()
    MENU_OUTPUT_LINES=()
    if ! menu_compose_resolve_primary "$area" "$install"; then
        MENU_OUTPUT_LINES=('Набор Compose-файлов изменился во время подготовки; обновление отменено.')
        return 1
    fi
    current_files=("${MENU_COMPOSE_CANDIDATES[@]}")
    if ((${#current_files[@]} != ${#MENU_COMPOSE_UPDATE_FILES[@]})); then
        MENU_OUTPUT_LINES=('Набор Compose-файлов изменился во время подготовки; обновление отменено.')
        return 1
    fi
    for ((i=0; i<${#current_files[@]}; i++)); do
        if [[ ${current_files[i]} != "${MENU_COMPOSE_UPDATE_FILES[i]}" ]] || ! cmp -s -- "${current_files[i]}" "${MENU_COMPOSE_UPDATE_ORIGINALS[i]}"; then
            MENU_OUTPUT_LINES=('Compose-файл изменился во время подготовки; обновление отменено без перезаписи.')
            return 1
        fi
    done
    if ! cmp -s -- "$live_env" "$stage_dir/env.original"; then
        MENU_OUTPUT_LINES=('Установленные файлы изменились во время подготовки; обновление отменено без их перезаписи.')
        return 1
    fi
    if [[ -f $stage_dir/env-example.original ]]; then
        [[ -f $live_example && ! -L $live_example ]] && cmp -s -- "$live_example" "$stage_dir/env-example.original" || {
            MENU_OUTPUT_LINES=('Файл .env.example изменился во время подготовки; обновление отменено без перезаписи.')
            return 1
        }
    elif [[ -e $live_example || -L $live_example ]]; then
        MENU_OUTPUT_LINES=('Файл .env.example появился во время подготовки; обновление отменено без перезаписи.')
        return 1
    fi
    if ! menu_compose_update_save_backup "$stage_dir/env.original" "$backup_env" "$live_env" 1; then
        MENU_OUTPUT_LINES=('Не удалось подготовить резервные копии; Compose и .env не изменены.')
        return 1
    fi
    if [[ -f $stage_dir/env-example.original ]] &&
        ! menu_compose_update_save_backup "$stage_dir/env-example.original" "$backup_example" "$live_example" 0; then
        MENU_OUTPUT_LINES=('Не удалось подготовить резервную копию .env.example; Compose и .env не изменены.')
        return 1
    fi
    for ((i=0; i<${#MENU_COMPOSE_UPDATE_FILES[@]}; i++)); do
        if ! menu_compose_update_move_noclobber "${MENU_COMPOSE_UPDATE_FILES[i]}" "${MENU_COMPOSE_UPDATE_BACKUPS[i]}"; then
            menu_compose_update_rollback_compose "$install" "$compose_name" "$stage_dir/compose.target" || rollback_failed=1
            if ((rollback_failed)); then
                MENU_OUTPUT_LINES=("Не удалось переместить Compose-файл в резервную копию и полностью восстановить исходные имена. Проверьте $install.")
            else
                MENU_OUTPUT_LINES=('Не удалось переместить Compose-файл в резервную копию; исходные имена восстановлены.')
            fi
            return 1
        fi
        MENU_COMPOSE_UPDATE_BACKED_UP[i]=1
    done
    if ! menu_compose_update_move_noclobber "$stage_dir/compose.next" "$live_compose"; then
        menu_compose_update_rollback_compose "$install" "$compose_name" "$stage_dir/compose.target" || rollback_failed=1
        if ((rollback_failed)); then MENU_OUTPUT_LINES=("Не удалось установить канонический Compose и полностью откатить имена файлов. Проверьте $install.")
        else MENU_OUTPUT_LINES=('Не удалось установить канонический Compose; исходные имена восстановлены.')
        fi
        return 1
    fi
    MENU_COMPOSE_UPDATE_TARGET_INSTALLED=1
    if ! mv -fT -- "$stage_dir/env.next" "$live_env"; then
        menu_compose_update_rollback_compose "$install" "$compose_name" "$stage_dir/compose.target" || rollback_failed=1
        if ((rollback_failed)); then
            MENU_OUTPUT_LINES=("Не удалось заменить .env и восстановить исходный Compose. Проверьте файлы и резервные копии в $install.")
        else MENU_OUTPUT_LINES=("Не удалось заменить .env; Compose восстановлен из резервных копий в $install.")
        fi
        return 1
    fi
    if ! mv -fT -- "$stage_dir/env-example.next" "$live_example"; then
        if cmp -s -- "$live_env" "$stage_dir/env.target"; then
            menu_compose_update_restore "$stage_dir/env.original" "$live_env" 1 || rollback_failed=1
        else
            rollback_failed=1
        fi
        menu_compose_update_rollback_compose "$install" "$compose_name" "$stage_dir/compose.target" || rollback_failed=1
        if [[ ! -f $stage_dir/env-example.original && ( -e $live_example || -L $live_example ) ]]; then rollback_failed=1; fi
        if ((rollback_failed)); then
            MENU_OUTPUT_LINES=("Не удалось обновить .env.example и полностью откатить файлы. Проверьте Compose, .env и резервные копии в $install.")
        else
            MENU_OUTPUT_LINES=("Не удалось заменить .env.example; Compose и .env восстановлены. Резервные копии сохранены.")
        fi
        return 1
    fi
    for i in "${!MENU_COMPOSE_UPDATE_BACKUPS[@]}"; do
        [[ -z $compose_backups ]] || compose_backups+=', '
        compose_backups+=${MENU_COMPOSE_UPDATE_BACKUPS[i]}
    done
    MENU_OUTPUT_LINES=("Compose обновлён для $area: $live_compose." "Сервисы не перезапускались." "Резервные копии Compose: $compose_backups" "Резервная копия .env: $backup_env")
    [[ ! -f $stage_dir/env-example.original ]] || MENU_OUTPUT_LINES+=("Резервная копия .env.example: $backup_example")
    return 0
}

menu_update_compose() {
    local MENU_RUN_BATCH=1 area install stage_dir compose_name rc choice
    local -a area_names=() area_actions=() body=() confirmation=()
    local selected_label
    MENU_OUTPUT_LINES=() MENU_UPDATE_LOG_LINES=()
    for area in backend web keycloak; do
        [[ -n ${MENU_PATHS[$area]} && -d ${MENU_PATHS[$area]} ]] || continue
        area_names+=("$area")
        case $area in backend) area_actions+=('Backend + BFF') ;; web) area_actions+=('Web') ;; keycloak) area_actions+=('Keycloak') ;; esac
    done
    if ((${#area_names[@]} == 0)); then
        MENU_OUTPUT_LINES=('Нет настроенных установок Backend, Web или Keycloak.')
        menu_result 'Обновление Compose'
        return
    fi
    area_actions+=('Назад')
    body=('Выберите одну установку для обновления Compose-шаблона.')
    screen_select 'Обновление Compose — область' body area_actions || return
    choice=$MENU_CHOICE
    ((choice < ${#area_names[@]})) || return
    area=${area_names[choice]}
    selected_label=${area_actions[choice]}
    install=$(realpath -e -- "${MENU_PATHS[$area]}") || {
        MENU_OUTPUT_LINES=("Каталог установки $area недоступен.")
        menu_result 'Обновление Compose'
        return
    }
    case $area in backend|web) compose_name=docker-compose.yaml ;; keycloak) compose_name=docker-compose.yml ;; esac
    stage_dir=$(umask 077; mktemp -d "$install/.tdn-compose-update.XXXXXX") || {
        MENU_OUTPUT_LINES=("Не удалось создать приватный staging-каталог в $install.")
        menu_result 'Обновление Compose'
        return
    }
    MENU_TEMP_DIRS+=("$stage_dir")
    if ! menu_require git timeout docker setsid tail awk cmp cp chmod mv mktemp; then
        MENU_OUTPUT_LINES=("${MENU_OUTPUT_LINES[@]}" 'Операция остановлена до изменения установленных файлов.')
        rc=1
    elif ! docker compose version >/dev/null 2>&1; then
        MENU_OUTPUT_LINES=('Требуется Docker Compose v2; установленные файлы не менялись.')
        rc=1
    else
        MENU_UPDATE_LOG_LINES=()
        if menu_compose_update_stage "$area" "$install" "$stage_dir"; then
            confirmation=("Область: $selected_label" "Активный Compose: ${MENU_COMPOSE_UPDATE_ACTIVE##*/}" "После обновления: $install/$compose_name" ".env: $install/.env" ".env.example: $install/.env.example")
            confirmation+=('Существующие primary Compose будут сохранены под именами:')
            for ((choice=0; choice<${#MENU_COMPOSE_UPDATE_FILES[@]}; choice++)); do
                confirmation+=("  ${MENU_COMPOSE_UPDATE_FILES[choice]} → ${MENU_COMPOSE_UPDATE_BACKUPS[choice]}")
            done
            if ((${#MENU_COMPOSE_MISSING_KEYS[@]})); then confirmation+=("Добавить отсутствующие ключи: ${MENU_COMPOSE_MISSING_KEYS[*]}"); else confirmation+=('Новых ключей .env нет.'); fi
            if ((${#MENU_COMPOSE_REQUIRED_KEYS[@]})); then confirmation+=("Исправляемые обязательные пустые ключи: ${MENU_COMPOSE_REQUIRED_KEYS[*]}"); fi
            if [[ -f $install/.env.example ]]; then
                confirmation+=("Дополнительная резервная копия: $install/.env.example.previous")
            fi
            confirmation+=("Резервная копия .env: $install/.env.previous")
            confirmation+=('Обновление заменит Compose и шаблон .env.example; существующие значения .env сохранятся. Сервисы не запускаются и не перезапускаются.')
            if menu_confirm 'Подтвердите обновление Compose' confirmation; then
                menu_compose_update_commit "$area" "$install" "$stage_dir" "$compose_name"
                rc=$?
                if ((rc == 0)); then
                    case $area in
                        backend) MENU_BACKEND_COMPOSE_STATE=current ;;
                        web) MENU_WEB_COMPOSE_STATE=current ;;
                        keycloak) MENU_KEYCLOAK_COMPOSE_STATE=current ;;
                    esac
                fi
            else
                MENU_OUTPUT_LINES=('Обновление отменено; установленные файлы не менялись.')
                rc=2
            fi
        else rc=$?; fi
    fi
    rm -rf -- "$stage_dir"
    local -a remaining_dirs=()
    for stage_dir in "${MENU_TEMP_DIRS[@]}"; do [[ $stage_dir == "$install"/.tdn-compose-update.* ]] || remaining_dirs+=("$stage_dir"); done
    MENU_TEMP_DIRS=("${remaining_dirs[@]}")
    MENU_UPDATE_LOG_LINES=()
    ((rc == 2)) && return
    menu_result 'Обновление Compose'
}

menu_dashboard() {
    local -a actions=('Обновить сервисы' 'Перезапустить сервисы' 'Выключить сервисы' 'Обновить состояние' 'Назад')
    while :; do
        menu_build_dashboard
        screen_select 'Управление сервисами' MENU_SCREEN_BODY actions || return
        case $MENU_CHOICE in
            0) menu_service_action update ;;
            1) menu_service_action restart ;;
            2) menu_service_action stop ;;
            3) ;;
            4) return ;;
        esac
    done
}

menu_update_script() {
    local stage backup_stage backup_path script_dir first
    MENU_OUTPUT_LINES=()
    if ! menu_require curl bash; then menu_result 'Зависимости'; return; fi
    MENU_OUTPUT_LINES=("Источник: $MENU_RAW_URL" "Назначение: $MENU_SCRIPT" "Резервная копия: ${MENU_SCRIPT}.previous" 'Изменится только файл меню; установки и конфигурация не затрагиваются.')
    menu_confirm 'Скачать и проверить новую версию меню?' MENU_OUTPUT_LINES || return
    script_dir=$(dirname -- "$MENU_SCRIPT")
    stage=$(umask 077; mktemp "$script_dir/.menu.sh.XXXXXX") || { MENU_OUTPUT_LINES=('Не удалось создать временный файл рядом с меню.'); menu_result 'Обновление меню'; return; }
    MENU_TEMP_FILES+=("$stage")
    MENU_TITLE='Загрузка новой версии меню'
    MENU_SCREEN_BODY=('Загрузка menu.sh…') MENU_SCREEN_ACTIONS=()
    menu_draw_lines
    if ! curl --fail --silent --show-error --location --output "$stage" "$MENU_RAW_URL" 2>/dev/null; then rm -f -- "$stage"; MENU_OUTPUT_LINES=('Скачать menu.sh не удалось.'); menu_result 'Обновление меню'; return; fi
    if [[ ! -s $stage ]] || ! IFS= read -r first < "$stage" || [[ $first != '#!/usr/bin/env bash' && $first != '#!/bin/bash' ]]; then
        rm -f -- "$stage"; MENU_OUTPUT_LINES=('Файл не прошёл проверку shebang/размера.'); menu_result 'Обновление меню'; return
    fi
    if ! bash -n "$stage" 2>/dev/null; then rm -f -- "$stage"; MENU_OUTPUT_LINES=('bash -n обнаружил синтаксическую ошибку.'); menu_result 'Обновление меню'; return; fi
    backup_path=${MENU_SCRIPT}.previous
    backup_stage=$(umask 077; mktemp "$script_dir/.menu-backup.XXXXXX") || { rm -f -- "$stage"; MENU_OUTPUT_LINES=('Не удалось подготовить резервную копию.'); menu_result 'Обновление меню'; return; }
    MENU_TEMP_FILES+=("$backup_stage")
    if ! cp -- "$MENU_SCRIPT" "$backup_stage" 2>/dev/null || ! chmod 700 "$backup_stage" || ! mv -fT -- "$backup_stage" "$backup_path"; then
        rm -f -- "$stage" "$backup_stage"; MENU_OUTPUT_LINES=('Не удалось создать резервную копию; текущее меню не изменено.'); menu_result 'Обновление меню'; return
    fi
    if ! chmod 700 "$stage" || ! mv -fT -- "$stage" "$MENU_SCRIPT"; then
        rm -f -- "$stage"; MENU_OUTPUT_LINES=('Не удалось заменить меню; резервная копия сохранена.'); menu_result 'Обновление меню'; return
    fi
    MENU_TEMP_FILES=()
    MENU_OUTPUT_LINES=("Меню обновлено. Резервная копия: $backup_path")
    menu_result 'Обновление меню'
    menu_restore_terminal
    menu_update_check_stop
    exec bash "$MENU_SCRIPT" --config "$MENU_CONFIG" || { printf '%s\n' 'Не удалось запустить обновлённое меню.' >&2; exit 1; }
}

menu_configuration() {
    local -a body=() actions=('Расположение установок' 'Обновить Compose' 'Обновить menu.sh' 'Назад')
    while :; do
        body=("Конфигурация: $MENU_CONFIG" "Backend + BFF: ${MENU_PATHS[backend]:-не управляется на этом хосте}" "Web: ${MENU_PATHS[web]:-не управляется на этом хосте}" "Keycloak: ${MENU_PATHS[keycloak]:-не управляется на этом хосте}" '' 'Настраивайте только нужные области')
        screen_select 'Управление конфигурацией' body actions || return
        case $MENU_CHOICE in
            0) menu_config_form ;;
            1) menu_update_compose ;;
            2) menu_update_script ;;
            3) return ;;
        esac
    done
}

menu_main() {
    local arg config_arg= set_config=0
    while (($#)); do
        arg=$1
        case $arg in
            --help) menu_usage; return 0 ;;
            --config)
                (($# >= 2)) || { printf '%s\n' 'Ошибка: --config требует путь.' >&2; menu_usage >&2; return 2; }
                config_arg=$2; set_config=1; shift 2 ;;
            *) menu_usage >&2; return 2 ;;
        esac
    done
    menu_require realpath || { printf '%s\n' "${MENU_OUTPUT_LINES[*]}" >&2; return 1; }
    MENU_SCRIPT=$(realpath -m -- "${BASH_SOURCE[0]}") || return 1
    MENU_CONFIG=$(dirname -- "$MENU_SCRIPT")/.tdn-menu.conf
    MENU_REPOSITORY=${TDN_MENU_REPOSITORY:-https://github.com/Misha00025/TheDungeonNotebook.git}
    MENU_REF=${TDN_MENU_REF:-master}
    MENU_RAW_URL=${TDN_MENU_RAW_URL:-https://raw.githubusercontent.com/Misha00025/TheDungeonNotebook/master/deploy/menu.sh}
    ((set_config)) && MENU_CONFIG=$config_arg
    MENU_CONFIG=$(realpath -m -- "$MENU_CONFIG") || return 1
    [[ $MENU_CONFIG != "$MENU_SCRIPT" && $MENU_CONFIG != "${MENU_SCRIPT}.previous" ]] || { printf '%s\n' 'Ошибка: путь конфигурации совпадает с меню или резервной копией.' >&2; return 2; }
    MENU_OUTPUT_LINES=()
    if ! menu_require stty tput awk sed mkdir mktemp chmod mv cp rm dirname basename find sleep env; then printf '%s\n' "${MENU_OUTPUT_LINES[@]}" >&2; return 1; fi
    [[ -t 0 && -t 1 ]] || { printf '%s\n' 'Нужен интерактивный терминал.' >&2; return 1; }
    menu_load_config || return 1
    MENU_SOURCE_DIR=${TDN_MENU_SOURCE_DIR:-${MENU_SAVED_SOURCE_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/tdn-menu/sources}}
    MENU_SOURCE_DIR=$(realpath -m -- "$MENU_SOURCE_DIR") || return 1
    trap menu_cleanup EXIT
    trap 'exit 130' INT
    trap 'exit 143' TERM
    trap 'menu_redraw' WINCH
    menu_enter || return 1
    menu_update_check_start
    if [[ -n $MENU_CONFIG_WARNING ]]; then MENU_OUTPUT_LINES=("$MENU_CONFIG_WARNING"); menu_result 'Конфигурация'; fi
    local -a body=() actions=('Управление конфигурацией' 'Управление сервисами' 'Выход')
    while :; do
        body=()
        screen_select 'Главное меню' body actions yes || { MENU_CHOICE=2; }
        case $MENU_CHOICE in
            0) menu_configuration ;;
            1) menu_dashboard ;;
            2) return 0 ;;
        esac
    done
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
    menu_main "$@"
fi
