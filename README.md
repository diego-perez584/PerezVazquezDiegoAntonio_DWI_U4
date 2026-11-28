# TaskFlow API

API REST para que un equipo organice su trabajo: equipos con roles, proyectos, tareas en tablero Kanban, vista de calendario, comentarios, estadísticas y exportación a calendario (`.ics`). Está hecha con NestJS y PostgreSQL y se publica con Docker Compose, con nginx como balanceador de carga y certificado HTTPS de Let's Encrypt.

La documentación interactiva (Swagger) vive en **`/api/docs`**.

## Qué hace

| Módulo | Qué ofrece |
|---|---|
| Auth | Registro, login con JWT (expira en 1 h) y `GET /api/auth/me`. Contraseñas cifradas con bcrypt. |
| Teams | Equipos con roles `owner`, `admin` y `member`; solo owner/admin agregan miembros. |
| Projects | Proyectos dentro de cada equipo. |
| Tasks | Tareas con estado `pending` / `in_progress` / `done` (Kanban), fecha límite (calendario con `?from=&to=`), responsable y exportación `.ics`. |
| Comments | Comentarios en cada tarea. |
| Stats | Tareas por estado, % completado, vencidas y próximas 7 días por equipo. |
| Holidays | Consulta [Nager.Date](https://date.nager.at): si la fecha límite cae en festivo en México, la tarea lo indica (`holidayName`). Timeout de 5 s y caché en memoria; si el servicio falla, la tarea se crea igual. |
| Notificaciones | Aviso al canal de Discord (webhook) al asignar o terminar una tarea; si Discord falla, la petición no se cae. |
| Health | `GET /api/health` responde con la réplica que contestó y el estado de la base de datos; lo usa Docker para el health check. |

Seguridad: guard JWT global (las rutas públicas se marcan con `@Public()`), verificación de pertenencia al equipo y roles (403), validación estricta de DTOs (400), rate limit (60 peticiones/min por IP y 5 intentos de login/min → 429), cabeceras de `helmet`, CORS restringido a `CORS_ORIGIN` y secretos fuera del repo (`.env`).

## Arquitectura de despliegue

```
            Internet
               │  HTTPS (Let's Encrypt)
        ┌──────▼──────┐
        │    nginx    │  balanceador round-robin + TLS + límite de login compartido
        └──┬───────┬──┘
           │       │     si una réplica no responde, nginx reintenta en la otra
     ┌─────▼─┐   ┌─▼─────┐
     │ api_1 │   │ api_2 │  NestJS, misma imagen Docker, header X-Instance
     └─────┬─┘   └─┬─────┘
           └───┬───┘
        ┌──────▼──────┐
        │ PostgreSQL  │  contenedor propio + volumen persistente
        └─────────────┘   (solo accesible desde la red interna y 127.0.0.1)
```

Todo está en `docker-compose.yml`. nginx usa `nginx/http.conf.template` en local y para emitir el certificado, y `nginx/https.conf.template` en producción (se elige con `NGINX_CONF`).

## Correr en local

Requisitos: Docker Desktop y Node.js 22.

```bash
cp .env.example .env          # y cambia JWT_SECRET y DB_PASSWORD
docker compose up -d --build  # db + api_1 + api_2 + nginx
```

- Swagger: http://localhost:9080/api/docs
- Ver el balanceo: `for i in 1 2 3 4; do curl -s localhost:9080/api/health; echo; done`

Para programar con recarga automática, levanta solo la base de datos y corre la API con npm:

```bash
docker compose up -d db
npm install
npm run start:dev             # http://localhost:3000/api/docs
```

## Pruebas

```bash
npm run lint
npm test                      # unitarias
npm run test:e2e              # end-to-end, necesita la BD: docker compose up -d db
./scripts/smoke-test.sh       # flujo completo contra el balanceador (o pásale la URL de producción)
```

GitHub Actions (`.github/workflows/ci.yml`) corre lint, pruebas unitarias, e2e contra un PostgreSQL real, build y construcción de la imagen Docker en cada push y pull request a `main`.

## Variables de entorno

| Variable | Para qué |
|---|---|
| `JWT_SECRET` | Firma de los tokens. Usa uno largo y aleatorio (`openssl rand -hex 32`). |
| `CORS_ORIGIN` | Orígenes permitidos, separados por coma. |
| `TZ` | Zona horaria para "vencidas" y "próximas" (`America/Mexico_City`). |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión a PostgreSQL. En Compose las APIs usan `DB_HOST=db` automáticamente. |
| `DB_SSL` | `true` si la BD es un servicio administrado que exige SSL (Neon, Supabase, RDS...). |
| `DB_SYNCHRONIZE` | `true` crea y actualiza las tablas al arrancar (ver decisiones). |
| `DOMAIN`, `NGINX_CONF`, `HTTP_PORT`, `HTTPS_PORT` | Despliegue: dominio, modo `http`/`https` de nginx y puertos publicados. |
| `HOLIDAYS_COUNTRY_CODE` | País para los festivos (`MX`). |
| `DISCORD_WEBHOOK_URL` | Webhook del canal; vacío = sin avisos. |
| `OBSERVE_APP_KEY`, `OBSERVE_APP_SECRET` | Telemetría de NestJS Observe (opcional). |

## Decisiones y limitaciones

- **Esquema con `synchronize`**: TypeORM crea las tablas al arrancar. Para un proyecto de este tamaño es suficiente; `api_2` espera a que `api_1` esté sana para que no sincronicen al mismo tiempo.
- **Rate limit por réplica**: el contador de `@nestjs/throttler` vive en memoria de cada réplica. Para que el límite de login sea global, nginx aplica además `limit_req` compartido (5 por minuto por IP). Si se escalara a más servidores, el siguiente paso sería guardar los contadores en Redis.
- **Caché de festivos por réplica**: es solo una optimización; si cada réplica consulta Nager.Date una vez por año, no pasa nada.
- **IPs fijas para las réplicas** (`172.28.0.11` y `.12`): así nginx sabe siempre a quién reintentar si una se apaga, sin depender del DNS de Docker.

Guía para publicarlo en un servidor con dominio y HTTPS: [DEPLOY.md](DEPLOY.md).
