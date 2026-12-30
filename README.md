# Save Cash API

API para gestionar gastos e ingresos y proyectar ahorros e inversiones. NestJS 12, TypeScript y PostgreSQL.

## Empezar

Necesitas Node 24 (`nvm use`) y Docker, o un PostgreSQL propio.

```bash
git clone https://github.com/mariobeltran06/save-cash-api.git
cd save-cash-api
npm install
cp .env.example .env
docker compose up -d   # crea las bases savecash y savecash_test
npm run start:dev
```

- API: http://localhost:3000/api/v1
- Documentación (fuera de producción): http://localhost:3000/docs
- Salud: http://localhost:3000/api/health/live y http://localhost:3000/api/health/ready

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
