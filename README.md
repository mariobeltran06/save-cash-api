# Save Cash API

API para gestionar gastos e ingresos y proyectar ahorros e inversiones. NestJS 12, TypeScript y PostgreSQL.

## Empezar

Necesitas Node 24 (`nvm use`) y Docker, o un PostgreSQL propio.

```bash
git clone https://github.com/mariobeltran06/save-cash-api.git
cd save-cash-api
npm install
cp .env.example .env   # y pon en JWT_SECRET el resultado de: openssl rand -base64 32
docker compose up -d   # crea las bases savecash y savecash_test
npm run migration:run
npm run start:dev
```

- API: http://localhost:3000/api/v1
- Documentación (fuera de producción): http://localhost:3000/docs
- Salud: http://localhost:3000/api/health/live y http://localhost:3000/api/health/ready

## Autenticación

| Ruta (`/api/v1`)      | Qué hace                                                     |
| --------------------- | ------------------------------------------------------------ |
| `POST /auth/register` | Crea la cuenta e inicia sesión                               |
| `POST /auth/login`    | Inicia sesión                                                |
| `POST /auth/refresh`  | Cambia el `refreshToken` por un par nuevo                    |
| `POST /auth/logout`   | Cierra la sesión del dispositivo                             |
| `GET /users/me`       | Datos del usuario, con `Authorization: Bearer <accessToken>` |

- El `accessToken` dura 15 minutos. El `refreshToken` dura 30 días y sirve una sola vez: guarda el nuevo en cada renovación y no lances dos renovaciones a la vez, porque reutilizarlo cierra esa sesión.
- Toda ruta nueva exige sesión. Para abrirla, usa `@Public()`. Para saber quién llama, usa `@CurrentUser()`.

## Formato de las respuestas

Todas las respuestas JSON, exitosas o fallidas, tienen las mismas cinco claves:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "OK",
  "data": { "id": "…", "name": "Ana Pérez" },
  "error": null
}
```

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR",
    "details": ["email must be an email"]
  }
}
```

- En un éxito, `error` es `null`. En un error, `data` es `null`. Para decidir qué hacer ante un error, usa `error.code`, no `message`.
- Se aplica solo: el controlador devuelve sus datos o lanza una excepción de Nest (`NotFoundException`…), y en Swagger declara solo sus datos.
- No uses `204 No Content`, porque HTTP no le permite llevar cuerpo. Responde `200` y `data` queda en `null`.
- Quedan fuera las descargas de archivos (`StreamableFile`). Una ruta `@Sse()` también tendría que excluirse en `EnvelopeInterceptor`.

## Documentar un endpoint

Swagger UI (`/docs`) se genera del código. Cada endpoint nuevo necesita:

- `@ApiOperation({ summary, description })` y la descripción de cada respuesta.
- `@ApiSession()` si exige sesión, `@ApiRateLimited()` si tiene límite, `@ApiInvalidBody([...])` si recibe un cuerpo y `@ApiError(...)` para sus demás errores.
- `description` y `example` en cada campo de sus DTO.
- Si el módulo es nuevo, su descripción en `TAGS`, en `src/common/openapi/openapi.ts`.

`test/docs.e2e-spec.ts` falla si falta un texto, y compara los errores documentados de las rutas actuales con los que responde la API.

## Comandos

| Comando                 | Qué hace                                                      |
| ----------------------- | ------------------------------------------------------------- |
| `npm test`              | Tests unitarios                                               |
| `npm run test:cov`      | Tests unitarios con cobertura mínima de 80 %                  |
| `npm run test:e2e`      | Tests e2e contra PostgreSQL (`TEST_DATABASE_URL` es opcional) |
| `npm run lint`          | ESLint con reglas estrictas de tipos                          |
| `npm run format`        | Prettier                                                      |
| `npm run check`         | Formato, lint, tipos y tests unitarios                        |
| `npm run migration:run` | Aplica las migraciones pendientes                             |

## Migraciones

El esquema cambia solo por migraciones. Después de crear o cambiar una entidad (`*.entity.ts`):

```bash
npm run migration:generate -- src/database/migrations/NombreDelCambio
npm run migration:run
```

Antes de correr los e2e, aplica las migraciones también a la base de pruebas:

```bash
DATABASE_URL=postgresql://savecash:savecash@localhost:5432/savecash_test npm run migration:run
```

## Commits

Al hacer commit se revisan los archivos modificados con ESLint y Prettier, y el mensaje debe seguir [Conventional Commits](https://www.conventionalcommits.org/es), por ejemplo `feat: registrar gastos`.
