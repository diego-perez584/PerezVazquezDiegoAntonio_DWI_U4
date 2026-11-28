# Guía de despliegue: TaskFlow en producción

Pasos para dejar TaskFlow en un servidor propio con dominio y HTTPS. Al final viene la lista de capturas que faltan para el documento.

## 0. Lo que necesitas

- **Un VPS con Ubuntu 22.04 o 24.04**, de 1 GB de RAM como mínimo (2 GB es más cómodo). Puede ser DigitalOcean, Azure for Students, AWS EC2 u Oracle Cloud Free Tier. Revisa las ofertas vigentes del GitHub Student Developer Pack: suele traer créditos para algunos de estos.
- **Un dominio**. Puede ser comprado, el que regale el Student Pack en ese momento o un subdominio gratis (DuckDNS, por ejemplo).
- Acceso por SSH al VPS y tu repo en GitHub.

## 1. Preparar el servidor

```bash
ssh root@IP_DEL_VPS

# Docker + Docker Compose
curl -fsSL https://get.docker.com | sh

# Firewall: solo SSH, HTTP y HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw enable
```

Si el VPS tiene 1 GB de RAM, crea 2 GB de swap para que la compilación de la imagen no se quede sin memoria:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

## 2. Apuntar el dominio al servidor (DNS)

En el panel de tu proveedor de dominio crea un registro **A**:

| Tipo | Nombre | Valor | TTL |
|---|---|---|---|
| A | `@` (o un subdominio como `taskflow`) | IP del VPS | 300 |

Comprueba que ya apunta (puede tardar unos minutos):

```bash
nslookup tudominio.com
dig +short tudominio.com      # debe mostrar la IP del VPS
```

## 3. Subir el proyecto y configurar el `.env`

```bash
git clone https://github.com/diego-perez584/PerezVazquezDiegoAntonio_DWI_U4.git
cd PerezVazquezDiegoAntonio_DWI_U4
cp .env.example .env
openssl rand -hex 32   # cópialo en JWT_SECRET
openssl rand -hex 16   # cópialo en DB_PASSWORD
nano .env
```

Valores para producción (todo lo demás se queda igual):

```ini
JWT_SECRET=<el primero que generaste>
DB_PASSWORD=<el segundo que generaste>
CORS_ORIGIN=https://tudominio.com
DOMAIN=tudominio.com
NGINX_CONF=http
HTTP_PORT=80
HTTPS_PORT=443
```

El `.env` nunca se sube a GitHub (ya está en `.gitignore`), y tampoco debe salir en ninguna captura.

## 4. Primer arranque (todavía en HTTP)

```bash
mkdir -p certbot/www certbot/conf
docker compose up -d --build
docker compose ps                         # db, api_1, api_2 y nginx "healthy"
curl http://tudominio.com/api/health      # {"status":"ok","instance":"api_1","database":"up"}
```

En este paso Swagger puede verse en blanco porque pide recursos por HTTPS. Se arregla solo en el paso 6.

## 5. Sacar el certificado de Let's Encrypt

```bash
docker compose run --rm certbot certonly --webroot -w /var/www/certbot \
  -d tudominio.com --email tu-correo@ejemplo.com --agree-tos --no-eff-email
```

Si sale `Successfully received certificate`, los archivos quedan en `certbot/conf/live/tudominio.com/`. Esa carpeta tiene la llave privada: ya está en `.gitignore`.

## 6. Cambiar nginx a HTTPS

En el `.env` cambia `NGINX_CONF=http` por `NGINX_CONF=https` y recrea nginx:

```bash
docker compose up -d nginx
curl -I http://tudominio.com/api/health   # 301 → https://tudominio.com/...
curl https://tudominio.com/api/health     # 200
```

Abre `https://tudominio.com/api/docs` en el navegador: debe salir el candado.

## 7. Renovación automática del certificado

Los certificados de Let's Encrypt duran 90 días. Con `crontab -e` agrega:

```cron
0 3 * * * cd /root/PerezVazquezDiegoAntonio_DWI_U4 && docker compose run --rm certbot renew --quiet && docker compose exec nginx nginx -s reload
```

## 8. Pruebas para la liberación (en producción)

```bash
# Flujo completo: registro → login → equipo → proyecto → tarea → Kanban → calendario → comentario → stats → .ics
./scripts/smoke-test.sh https://tudominio.com

# Balanceo: X-Instance debe alternar entre api_1 y api_2
for i in $(seq 1 6); do curl -s -i https://tudominio.com/api/health | grep -i x-instance; done

# Tolerancia a fallos: apaga una réplica, todo sigue en 200, y vuelve a encenderla
docker compose stop api_1
for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\n' https://tudominio.com/api/health; done
docker compose up -d --wait api_1

# Certificado: emisor y vigencia
echo | openssl s_client -connect tudominio.com:443 -servername tudominio.com 2>/dev/null \
  | openssl x509 -noout -issuer -subject -dates
```

Calificación del certificado (opcional): https://www.ssllabs.com/ssltest/

Ojo: la prueba de humo crea un usuario de prueba en la BD de producción, y nginx solo permite 5 logins por minuto por IP. Si la corres varias veces seguidas, espera un minuto entre una y otra.

## 9. Actualizar la app después de un cambio

```bash
git pull
docker compose up -d --build
```

## Capturas para el documento

Ya están en `capturas/` (pruebas locales con el mismo `docker-compose.yml`):

| Archivo | Muestra |
|---|---|
| `01-pruebas-unitarias.png` | 21 pruebas unitarias en verde |
| `02-pruebas-e2e.png` | 11 pruebas end-to-end contra PostgreSQL |
| `03-lint-y-build.png` | Lint sin errores y build de producción |
| `04-contenedores.png` | db, api_1, api_2 y nginx corriendo, con sus IPs |
| `05-nginx-upstream.png` | Configuración del balanceador (upstream con 2 réplicas) |
| `06-prueba-balanceo.png` | Las respuestas alternan entre api_1 y api_2 |
| `07-prueba-de-humo.png` | Flujo completo en 14 pasos a través del balanceador |
| `08-tolerancia-a-fallos.png` | Se apaga api_1 y todo sigue respondiendo 200 |
| `09-base-de-datos.png` | PostgreSQL 16, tablas, registros y contraseñas cifradas |
| `10-seguridad.png` | 401 sin token, 400 por datos inválidos, 429 por exceso de logins |
| `11-cabeceras-seguridad.png` | Cabeceras de helmet y `X-Instance` |
| `12-swagger.png` | Documentación de la API (todos los endpoints) |

Te faltan estas, que solo se pueden tomar ya publicado:

- [ ] `https://tudominio.com/api/docs` en el navegador con el **candado y el dominio** visibles en la barra.
- [ ] **Detalle del certificado** (clic en el candado → "La conexión es segura" → certificado válido): emisor Let's Encrypt y fechas.
- [ ] **Registros DNS** en el panel del dominio + salida de `nslookup tudominio.com`.
- [ ] **Panel del VPS** (nombre, sistema, plan). Tapa datos de facturación o de tu cuenta.
- [ ] `docker compose ps` **en el VPS**.
- [ ] Balanceo y prueba de humo **contra el dominio** (sección 8).
- [ ] `curl -I http://tudominio.com` mostrando la **redirección 301 a HTTPS**.
- [ ] **GitHub Actions en verde** (pestaña Actions del repo, en el commit publicado).
- [ ] Opcional: calificación de SSL Labs.

Nunca muestres el `.env`, contraseñas, tokens completos ni la carpeta `certbot/conf`.
