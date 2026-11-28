#!/usr/bin/env bash
# Prueba de humo para la liberación: recorre el flujo principal de TaskFlow.
# Uso: ./scripts/smoke-test.sh [URL]   (por defecto http://localhost:9080)
set -euo pipefail

BASE_URL="${1:-http://localhost:9080}"
API="$BASE_URL/api"
STAMP="$(date +%s)"
EMAIL="smoke-$STAMP@taskflow.test"
PASSWORD="password123"
BODY_FILE="$(mktemp)"
HEADERS_FILE="$(mktemp)"
trap 'rm -f "$BODY_FILE" "$HEADERS_FILE"' EXIT

TOKEN=""
BODY=""
STEPS=0

field() { grep -o "\"$1\":\"[^\"]*\"" <<<"$BODY" | head -1 | cut -d'"' -f4 || true; }
short() { sed -E 's/([0-9a-f]{8})-[0-9a-f-]{27}/\1…/g' <<<"$1"; }
step() { STEPS=$((STEPS + 1)); printf '\n%s. %s\n' "$STEPS" "$1"; }

call() {
  local expected=$1 method=$2 path=$3 data=${4:-}
  local args=(-s -o "$BODY_FILE" -D "$HEADERS_FILE" -w '%{http_code}' -X "$method" "$API$path")
  if [[ -n $TOKEN ]]; then args+=(-H "Authorization: Bearer $TOKEN"); fi
  if [[ -n $data ]]; then args+=(-H 'Content-Type: application/json' -d "$data"); fi

  local status instance
  status="$(curl "${args[@]}")"
  BODY="$(cat "$BODY_FILE")"
  instance="$(grep -i '^x-instance:' "$HEADERS_FILE" | tr -d '\r' | cut -d' ' -f2 || true)"

  if [[ $status != "$expected" ]]; then
    printf '   ✘ %s %s → %s (se esperaba %s)\n   %s\n' "$method" "$(short "$path")" "$status" "$expected" "$BODY"
    exit 1
  fi
  printf '   ✔ %s %s → %s   [respondió %s]\n' "$method" "$(short "$path")" "$status" "${instance:-?}"
}

echo "Prueba de humo contra $BASE_URL"

step "Health check (app + base de datos)"
call 200 GET /health
echo "   $BODY"

step "Registro de usuario"
call 201 POST /auth/register "{\"name\":\"Prueba Liberación\",\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"

step "Ruta protegida sin token"
call 401 GET /teams

step "Login"
call 201 POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}"
TOKEN="$(field accessToken)"
echo "   token JWT recibido (${#TOKEN} caracteres)"

step "Crear equipo"
call 201 POST /teams '{"name":"Equipo de liberación"}'
TEAM_ID="$(field id)"

step "Crear proyecto"
call 201 POST "/teams/$TEAM_ID/projects" '{"name":"Publicar TaskFlow"}'
PROJECT_ID="$(field id)"

step "Crear tarea con fecha límite 2026-12-25"
call 201 POST "/projects/$PROJECT_ID/tasks" '{"title":"Revisar certificado SSL","dueDate":"2026-12-25"}'
TASK_ID="$(field id)"
HOLIDAY="$(field holidayName)"
echo "   festivo detectado por Nager.Date: ${HOLIDAY:-ninguno}"

step "Mover la tarea a \"en progreso\" (Kanban)"
call 200 PATCH "/tasks/$TASK_ID" '{"status":"in_progress"}'

step "Ver la columna \"en progreso\""
call 200 GET "/projects/$PROJECT_ID/tasks?status=in_progress"
echo "   tareas en la columna: $(grep -o '"title"' <<<"$BODY" | wc -l | tr -d ' ')"

step "Vista de calendario (diciembre 2026)"
call 200 GET "/projects/$PROJECT_ID/tasks?from=2026-12-01&to=2026-12-31"
echo "   tareas en diciembre: $(grep -o '"title"' <<<"$BODY" | wc -l | tr -d ' ')"

step "Comentar la tarea"
call 201 POST "/tasks/$TASK_ID/comments" '{"body":"Certificado revisado, todo en verde"}'

step "Estadísticas del equipo"
call 200 GET "/teams/$TEAM_ID/stats"
echo "   $BODY"

step "Exportar tareas a calendario (.ics)"
call 200 GET "/projects/$PROJECT_ID/tasks/export.ics"
echo "   eventos en el archivo: $(grep -c 'BEGIN:VEVENT' <<<"$BODY")"

step "Festivos de México 2026 (servicio de terceros)"
call 200 GET /holidays/2026
echo "   festivos recibidos: $(grep -o '"date"' <<<"$BODY" | wc -l | tr -d ' ')"

printf '\n✔ Prueba de humo completa: %s de %s pasos OK\n' "$STEPS" "$STEPS"
