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

## Gastos e ingresos

| Ruta (`/api/v1`)            | Qué hace                                                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /transactions`        | Registra un gasto o un ingreso                                                                                                                |
| `GET /transactions`         | Lista los del usuario; filtros `type`, `categoryId`, `paymentMethod`, `creditCardId`, `recurringTransactionId`, `from` y `to`, con paginación |
| `GET /transactions/summary` | Balance de un mes (`?month=2026-01`) y gasto por categoría                                                                                    |
| `GET /transactions/:id`     | Muestra uno                                                                                                                                   |
| `PATCH /transactions/:id`   | Cambia los campos enviados                                                                                                                    |
| `DELETE /transactions/:id`  | Lo elimina para siempre                                                                                                                       |

```json
{
  "type": "expense",
  "amount": "25.50",
  "date": "2026-01-15",
  "description": "Supermercado"
}
```

- `type` es `expense` o `income`. El monto siempre es positivo.
- `amount` es texto para no perder centavos. En la base es `numeric(12,2)`: haz las sumas en SQL, no con `number`.
- `date` es el día que ve el usuario, sin hora ni zona horaria.
- La app solo maneja dólares estadounidenses (USD), por eso no se guarda la moneda.
- Un movimiento solo se puede corregir o eliminar durante los 3 meses siguientes a registrarlo (`created_at`, no `date`). Después responde `409 RECORD_LOCKED`.
- `paymentMethod` es `cash` (efectivo, débito o transferencia, por defecto), `credit_card`, `cashback`, `points` o `miles`. Todos menos `cash` necesitan `creditCardId`.
- Con `points` o `miles` es obligatorio `points`: cuántos se gastaron o se recibieron. `amount` es opcional (lo que valía, en dólares) y no entra en ningún total. Al sumar movimientos en SQL, filtra con `IS_MONEY`, de `src/transactions/payment-method.ts`.
- Un ingreso puede llevar los datos de una remesa, todos opcionales: `remittanceSender` (quién la envió), `remittanceCountry` (un código de `GET /countries`, como `US`; si no existe responde `400 COUNTRY_NOT_FOUND`) y `remittanceChannel` (por qué medio). En un gasto responden `400 INVALID_REMITTANCE`, y se borran si el ingreso pasa a ser un gasto.
- `categoryId` es opcional. En la respuesta llega como `category: { id, name }`, o `null`.

El resumen del mes suma en SQL. `expensesByCategory` llega por páginas; los totales son siempre los del mes completo. Responde así en `data`:

```json
{
  "month": "2026-01",
  "previousBalance": "150.00",
  "income": "1200.00",
  "expense": "320.75",
  "loansIn": "500.00",
  "loansOut": "50.00",
  "initialBalances": "0.00",
  "savingsDeposits": "100.00",
  "savingsWithdrawals": "20.00",
  "balance": "1399.25",
  "expensesByCategory": [
    { "category": { "id": "…", "name": "Alimentación" }, "total": "300.75" },
    { "category": null, "total": "20.00" }
  ]
}
```

- `month` es obligatorio, porque la API no conoce la zona horaria del usuario.
- `loansOut` incluye también la parte de los pagos a tarjetas de crédito que no cubre gastos registrados.
- `loansIn` es lo que entró por préstamos, créditos bancarios, extrafinanciamientos y empeños activos (lo que le prestaron al usuario y lo que le devolvieron) y `loansOut`, lo que salió (lo que prestó y lo que pagó, también a Hacienda).
- `initialBalances` es lo que ya había en las cuentas corrientes y simplificadas que empiezan ese mes, sin las que tienen `countsInitialBalance: false`.
- `savingsDeposits` es lo que se apartó en cuentas de ahorro, depósitos a plazo e inversiones y `savingsWithdrawals`, lo que se sacó. No son gastos ni ingresos.
- `balance` es lo disponible fuera de los ahorros: `previousBalance` más `income`, `loansIn`, `initialBalances` y `savingsWithdrawals`, menos `expense`, `loansOut` y `savingsDeposits`. `previousBalance` arrastra todos los meses anteriores; los dos pueden ser negativos. `category: null` agrupa los gastos sin categoría.

## Gastos e ingresos fijos

| Ruta (`/api/v1`)                     | Qué hace                                                         |
| ------------------------------------ | ---------------------------------------------------------------- |
| `POST /recurring-transactions`       | Crea uno, como el salario o el alquiler                          |
| `GET /recurring-transactions`        | Lista los del usuario; filtros `type` y `status`, con paginación |
| `GET /recurring-transactions/:id`    | Muestra uno, con su próxima fecha                                |
| `PATCH /recurring-transactions/:id`  | Cambia los campos enviados; con `isPaused` se pausa o se reanuda |
| `DELETE /recurring-transactions/:id` | Lo elimina; los movimientos que ya registró se quedan            |

```json
{
  "type": "expense",
  "name": "Alquiler",
  "amount": "350.00",
  "frequency": "monthly",
  "startDate": "2026-01-05",
  "bankAccountId": "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47"
}
```

- `frequency` es `daily`, `weekly`, `biweekly` (quincenal), `monthly` o `yearly`. `endDate` es opcional y se incluye. Puede llevar `creditCardId` (solo gastos), `savingsAccountId` (solo gastos) o `bankAccountId`.
- Un ingreso fijo también puede llevar los datos de una remesa, y se copian a cada ingreso que registra.
- En cada fecha se registra un movimiento normal, con `recurring_transaction_id`. Cambiar o eliminar el fijo no toca los ya registrados, y corregir uno de ellos no cambia los siguientes. Se listan con `GET /transactions?recurringTransactionId=…`.
- No hay una tarea programada: `RecordDueInterceptor` llama a `recordDue()` antes de cada petición con sesión y registra todo lo pendiente hasta hoy, cada uno con su fecha. Así cualquier módulo, también los nuevos, ya ve los datos al día. Si los servicios se usan fuera de una petición, llama a `recordDue()` antes.
- Nunca se registran fechas anteriores al día en que se creó o se reanudó.
- Si la cuenta no puede mover el dinero (saldo insuficiente o cerrada), el movimiento se registra sin cuenta y con el código del error en `accountIssue`. Se quita al corregir con `PATCH /transactions/:id` de dónde salió el dinero.
- Las fechas salen de `firstDateFrom()` y `datesBetween()`, en `src/recurring-transactions/recurring-dates.ts`.
- El bloqueo a los 3 meses es de cada movimiento registrado, no del fijo.

## Balance futuro

`GET /projections/balance?months=12` calcula cuánto tendría disponible el usuario al terminar cada mes, desde el actual. Es solo una consulta: no guarda nada. `months` es 12 por defecto y 60 como máximo, y los meses llegan por páginas.

- Cada mes tiene las mismas sumas que `GET /transactions/summary`: lo ya registrado, también con fecha futura, más lo que falta.
- Los fijos activos se suman en cada fecha que falta. Lo demás sale del promedio de los últimos 3 meses completos (o de los que haya; `averageMonths` dice cuántos), y en cada mes solo se agrega lo que falta para llegar a él (`estimatedIncome` y `estimatedExpense`).
- El promedio no incluye lo que registró un fijo ni lo que se anotaba a mano antes de crearlo. La regla está en `withoutPlanned()`, en `src/projections/usual-amounts.ts`.
- De las deudas se restan las cuotas que faltan, y lo atrasado, este mes. Un empeño se recupera en su fecha límite. De una tarjeta solo resta lo que ya se debía al registrarla, porque sus compras ya son gastos.
- Un gasto fijo pagado con una cuenta de ahorro no cambia lo disponible mientras a la cuenta le alcance.
- No supone aportes nuevos a ahorros o inversiones, ni cuenta las deudas con `affectsBalance: false`. Los pagos de un préstamo siguen restando después de terminarlo, aunque el resumen del mes deje de contarlo.
- Un módulo nuevo con pagos futuros se agrega en `findDebtPayments()`, en `src/projections/projections.service.ts`.

## Ahorros e inversiones futuros

Dos consultas más, que tampoco guardan nada. Usan los mismos `months` y páginas que el balance futuro.

| Ruta (`/api/v1`)               | Qué calcula                                                      |
| ------------------------------ | ---------------------------------------------------------------- |
| `GET /projections/savings`     | Lo que habría en cuentas de ahorro y depósitos a plazo           |
| `GET /projections/investments` | Lo que habría en inversiones, en tres casos: bajo, normal y alto |

- Cada cuenta parte del saldo de hoy, con su ritmo mensual y su tasa. Es el mismo cálculo que `projectedBalance` en las metas: los dos usan `growOver()`, en `src/savings/savings-growth.ts`.
- El ritmo son los depósitos menos los retiros de los últimos 3 meses. `findRecentlySaved()` deja fuera los intereses y lo que se mueve una sola vez: depósitos a plazo, el inicio de una inversión y sus retiros.
- Un depósito a plazo suma su interés en la fecha de vencimiento y después se queda igual. Si paga los intereses cada mes, no se suman.
- En las inversiones, `annualReturn` es obligatorio y `margin` (5 por defecto) da los casos bajo y alto. `returns=<id>:12`, que se puede repetir, da a una inversión su propio rendimiento. Con `investmentId` se calcula una sola.
- Las dos traen el total por mes y el detalle de cada cuenta, depósito o inversión al final del periodo. El detalle no se pagina: llega completo en cada página.
- Una inversión parte de lo que quedó en su último retiro más lo agregado después; si no hay retiros, de lo invertido. Su ritmo son los aportes de los últimos 3 meses, sin el inicial.
- El balance futuro no resta estos aportes, así que los tres resultados no se suman.

## Salida de deudas

`GET /projections/debts` calcula cuándo se termina de pagar cada deuda y cuánto falta en intereses. Tampoco guarda nada, y usa los mismos `months` y páginas que el balance futuro.

- `debts` trae cada deuda hasta su último pago, sin paginar y de la que termina primero a la última. `months` solo decide cuántos meses tiene la lista.
- Usa las mismas cuotas que el balance futuro (`src/projections/expected-payments.ts`), pero cuenta también las deudas con `affectsBalance: false`. Lo que el usuario prestó no es una deuda.
- Si una deuda no termina en 50 años, su `payoffDate` es `null`, y también los totales: pasa cuando la cuota no cubre ni los intereses.
- Las tarjetas no tienen cuota: se pagan de contado, sin intereses, o con lo que diga `cardPayments=<id>:50`, que se puede repetir. El cálculo está en `cardPayoff()`, en `src/projections/card-payoff.ts`; no supone compras nuevas ni incluye seguro, sobregiro ni mora futura.
- Un módulo nuevo de deudas se agrega también en `projectDebts()`, en `src/projections/debts-projection.service.ts`.

## ¿Qué pasa si…?

`GET /projections/what-if` compara las tres proyecciones anteriores sin cambios (`without`) y con los que el usuario quiere probar (`with`). Tampoco guarda nada, y usa los mismos `months` y páginas.

| Parámetro (se puede repetir) | Qué prueba                                            |
| ---------------------------- | ----------------------------------------------------- |
| `extraSavings=<id>:50`       | Ahorrar más al mes en una cuenta                      |
| `extraPayments=<id>:100`     | Pagar extra a una deuda cada mes                      |
| `oneTimePayments=<id>:500`   | Pagar extra a una deuda una vez, con la próxima cuota |

- Está en `compare()`, en `src/projections/what-if.service.ts`. Usa `projectBalance()`, `projectSavings()` y `findDebts()`, así que un cambio en ellas llega solo.
- Lo extra sale del balance. Las cuotas que ya no se pagan al terminar antes se quedan en él. Las tarjetas y las deudas con `affectsBalance: false` no lo cambian, igual que en el balance futuro.
- En un crédito, lo extra es un pago a capital: se acorta el plazo o baja la cuota, según `extraPaymentEffect`. Va en `extras` de `remainingTable()`, en `src/bank-credits/credit-ledger.ts`.
- Un empeño, o una tarjeta sin `cardPayments`, ya se paga completo: responde `EXTRA_PAYMENT_NOT_ALLOWED`.

## Categorías

| Ruta (`/api/v1`)         | Qué hace                                                             |
| ------------------------ | -------------------------------------------------------------------- |
| `POST /categories`       | Crea una, con `type` y `name`                                        |
| `GET /categories`        | Lista las del usuario por orden alfabético; filtro `type`            |
| `GET /categories/:id`    | Muestra una                                                          |
| `PATCH /categories/:id`  | Cambia el nombre                                                     |
| `DELETE /categories/:id` | La elimina, con su presupuesto; sus movimientos quedan sin categoría |

- Cada usuario tiene las suyas. Al registrarse recibe las de `src/categories/default-categories.ts`, y puede renombrarlas o eliminarlas.
- Una categoría es de gastos o de ingresos, y no cambia de tipo. El nombre no se repite en el mismo tipo, sin importar las mayúsculas.
- La llave foránea compara categoría, usuario y tipo, así que PostgreSQL rechaza una categoría ajena o de otro tipo (`INVALID_CATEGORY`).
- Si cambias el `type` de un movimiento sin enviar `categoryId`, queda sin categoría.

## Presupuestos

| Ruta (`/api/v1`)              | Qué hace                                                                  |
| ----------------------------- | ------------------------------------------------------------------------- |
| `GET /budgets`                | Límite, gastado y restante de cada categoría en un mes (`?month=2026-01`) |
| `PUT /budgets/:categoryId`    | Pone o cambia el límite mensual, con `amount`                             |
| `DELETE /budgets/:categoryId` | Quita el límite                                                           |

- Solo las categorías de gastos tienen límite. Sin `month` se muestra el mes actual de El Salvador.
- Cada fila de `budgets` rige desde su `month` hasta la siguiente de la misma categoría; con `amount` nulo, desde ahí no hay límite. Solo se escribe en el mes actual, así que los meses pasados nunca cambian su límite.
- Lo gastado sigue las reglas de `expensesByCategory`, en el resumen del mes. `spent` más `unbudgeted` (lo gastado fuera de los presupuestos) es su `expense`.
- `status` es `on_track`, `near_limit` (desde el 80 %) o `exceeded`. Está en `progressOf()`, en `src/budgets/budget-progress.ts`. Pasarse no impide registrar un gasto, y lo que sobra no pasa al mes siguiente.
- La lista llega por páginas dentro de `data.budgets`, del más gastado al menos gastado.

## Países

`GET /countries` lista los 249 países y territorios de ISO 3166-1 con `code` (2 letras, como `SV`) y `name` en español, por orden alfabético y sin paginación.

- Están en la tabla `countries` y cambian solo por migraciones. Los nombres salen de Unicode CLDR, con algunos ajustados al uso de El Salvador.
- Un campo nuevo con un país lleva `@IsCountryCode()`, de `src/countries/country-code.ts`, y una llave foránea a `countries`. Si el código no existe, responde `countryNotFound()`.

## Préstamos familiares

| Ruta (`/api/v1`)                          | Qué hace                                                           |
| ----------------------------------------- | ------------------------------------------------------------------ |
| `POST /loans`                             | Registra un préstamo recibido (`borrowed`) o dado (`lent`)         |
| `GET /loans`                              | Lista los suyos; filtros `direction` y `status`, con paginación    |
| `GET /loans/:id`                          | Muestra uno, con el total, lo que falta y la próxima fecha de pago |
| `PATCH /loans/:id`                        | Cambia los campos enviados                                         |
| `DELETE /loans/:id`                       | Lo elimina para siempre, con sus movimientos                       |
| `POST /loans/:id/movements`               | Registra un pago (`payment`) o más dinero prestado (`addition`)    |
| `POST /loans/:id/payoff`                  | Cancela la deuda: registra un pago por todo lo que se debe         |
| `GET /loans/:id/movements`                | Los lista; filtro `type`, con paginación                           |
| `DELETE /loans/:id/movements/:movementId` | Elimina uno y recalcula la deuda                                   |

```json
{
  "direction": "borrowed",
  "person": { "firstName": "Rosa", "lastName": "Pérez", "relationship": "Tía" },
  "amount": "500.00",
  "interestRate": "10",
  "interestPeriod": "monthly",
  "installmentAmount": "50.00",
  "frequency": "monthly",
  "date": "2026-01-10",
  "firstPaymentDate": "2026-01-31",
  "description": "Reparación del carro"
}
```

- La otra persona va en `person`, o en `email` si tiene cuenta. Nadie más que el usuario ve el préstamo, y a la otra persona no se le avisa.
- El correo debe ser exacto. Como la respuesta dice si existe la cuenta, crear y corregir préstamos se limita a 10 peticiones por minuto.
- `frequency` es `daily`, `weekly`, `biweekly` (quincenal) o `monthly`. `interestRate` y `description` son opcionales; con interés, `interestPeriod` es obligatorio.
- El interés se cobra cada mes, el día del préstamo, sobre todo lo que aún se debe, incluido el interés sin pagar. `interestPeriod` dice si el porcentaje es `monthly` o `yearly`; el anual se cobra en doceavos. Con $500.00, al 10 % mensual se suman $50.00 el primer mes; al 12 % anual, $5.00.
- Hoy es el día de El Salvador (`src/common/today.ts`).
- `extraAmount`, en cada pago, es lo que pasó de la cuota acordada en ese momento. Adelanta cuotas, salvo la parte que se envíe en `principalAmount`, que baja solo el capital.
- Un pago cubre primero el interés pendiente y luego el capital.
- `nextPaymentDate` es la primera cuota que aún no cubre lo pagado. No depende de la fecha de hoy, así que puede estar en el pasado si el usuario va atrasado.
- `src/loans/loan-ledger.ts` recorre los movimientos en orden y calcula las sumas. Se guardan en `loans` hasta el último movimiento, en la misma transacción que cada cambio y con la fila bloqueada; el interés posterior se calcula al leer.
- Un movimiento no se edita: se elimina y se registra de nuevo.
- En un préstamo cancelado, un pago registrado hace más de 3 meses ya no se puede eliminar, y el préstamo que lo tiene no se puede corregir ni eliminar. La regla está en `src/common/record-lock.ts`.
- No son ingresos ni gastos, pero sí cambian el balance del mes (`loansIn` y `loansOut`), salvo con `affectsBalance: false`.
- Un préstamo cancelado deja de contar en el balance por completo: lo prestado, los pagos y su interés, también en los meses pasados. La regla está en `counted_loans`, en `transactions.service.ts`.

## Créditos bancarios

| Ruta (`/api/v1`)                               | Qué hace                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `GET /banks`                                   | Lista los bancos de El Salvador; filtro `type`, sin paginación     |
| `POST /bank-credits`                           | Registra un crédito                                                |
| `GET /bank-credits`                            | Lista los del usuario; filtros `status` y `bankId`, con paginación |
| `GET /bank-credits/:id`                        | Muestra uno, con lo que falta, y cuánto y cuándo toca pagar        |
| `GET /bank-credits/:id/amortization`           | Tabla de amortización: lo que falta, o `?view=original`            |
| `PATCH /bank-credits/:id`                      | Cambia los campos enviados y recalcula la deuda                    |
| `DELETE /bank-credits/:id`                     | Lo elimina para siempre, con sus pagos                             |
| `POST /bank-credits/:id/payments`              | Registra un pago; el extra a capital va en `principalAmount`       |
| `POST /bank-credits/:id/payoff`                | Cancela el crédito: registra un pago por todo lo que se debe       |
| `GET /bank-credits/:id/payments`               | Lista los pagos, con paginación                                    |
| `DELETE /bank-credits/:id/payments/:paymentId` | Elimina uno y recalcula la deuda                                   |

```json
{
  "bankId": "banco-agricola",
  "amount": "5000.00",
  "interestRate": "12",
  "lateInterestRate": "5",
  "term": 3,
  "termUnit": "years",
  "installmentAmount": "169.05",
  "insuranceAmount": "3.00",
  "principalPaymentDays": [15, 30],
  "extraPaymentEffect": "shorter_term",
  "date": "2026-01-10",
  "firstPaymentDate": "2026-02-10"
}
```

- Solo son obligatorios `bankId`, `amount`, `interestRate`, `term`, `date` y `firstPaymentDate`. Sin `installmentAmount` se calcula una cuota fija, y se le suma el seguro.
- Las tasas son anuales. El interés se cobra por día sobre el capital que falta, en años de 365 días, y el interés sin pagar no genera más interés. El banco puede redondear distinto.
- La mora (`lateInterestRate`) también va por día, además del interés normal, solo sobre el capital de las cuotas vencidas. Sube `nextPaymentAmount`. Si el recibo trae otra cantidad, envíala en el pago como `lateInterestAmount`.
- Un pago cubre primero el seguro, luego la mora, el interés y el capital.
- Un pago extra a capital solo se acepta el día del mes en que vence la cuota o en `principalPaymentDays` (`PRINCIPAL_PAYMENT_NOT_ALLOWED`). `extraPaymentEffect` dice si acorta el plazo (`shorter_term`) o baja la cuota (`lower_installment`).
- `src/bank-credits/credit-ledger.ts` hace los cálculos. Las sumas se guardan en `bank_credits`, con la fila bloqueada, igual que en los préstamos.
- Cuentan en el balance dentro de `loansIn` y `loansOut`, con las mismas reglas que los préstamos: no cuentan con `affectsBalance: false` ni cuando ya están cancelados. También se bloquean igual a los 3 meses.
- El listado de bancos está en la tabla `banks` y cambia solo por migraciones. Sale de [ssf.gob.sv](https://ssf.gob.sv/supervisadas/) y de [igd.gob.sv](https://igd.gob.sv/entidades-miembros/), y las cajas de crédito, de la [memoria 2024 de FEDECRÉDITO](https://www.bolsadevalores.com.sv/files/62240/FEDECREDITO_MEMORIA_DE_LABORES_2024_vbves.pdf), consultados el 31 de diciembre de 2026.

## Tarjetas de crédito

| Ruta (`/api/v1`)                               | Qué hace                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------ |
| `POST /credit-cards`                           | Registra una tarjeta                                               |
| `GET /credit-cards`                            | Lista las del usuario; filtros `status` y `bankId`, con paginación |
| `GET /credit-cards/:id`                        | Muestra una, con lo que se debe, lo disponible y qué toca pagar    |
| `PATCH /credit-cards/:id`                      | Cambia los campos enviados; con `"status": "closed"` se cierra     |
| `DELETE /credit-cards/:id`                     | La elimina con sus pagos; sus compras quedan como gastos           |
| `POST /credit-cards/:id/payments`              | Registra un pago: mínimo, de contado, total u otro monto           |
| `GET /credit-cards/:id/payments`               | Lista los pagos, con paginación                                    |
| `DELETE /credit-cards/:id/payments/:paymentId` | Elimina un pago                                                    |

```json
{
  "bankId": "banco-agricola",
  "name": "Visa Oro",
  "lastFourDigits": "4321",
  "creditLimit": "1500.00",
  "interestRate": "36",
  "lateInterestRate": "5",
  "overdraftAmount": "25.00",
  "insuranceFrequency": "monthly",
  "insuranceAmount": "3.50",
  "minimumPaymentRate": "5",
  "closingDay": 5,
  "paymentDay": 25,
  "initialBalance": "200.00",
  "date": "2026-01-05"
}
```

- Solo son obligatorios `bankId`, `name`, `creditLimit`, `interestRate`, `closingDay`, `paymentDay` y `date`. Nunca se guardan el número completo, el vencimiento ni el CVV.
- Una compra es un gasto en `/transactions` con `paymentMethod: "credit_card"` y `creditCardId`. También se registran así el seguro, los intereses, la mora y el sobregiro cuando el banco los cobra. Un ingreso con `credit_card` es un reembolso.
- `balance` es lo que se debe hoy y se suma en cada petición: `initialBalance` más gastos, menos reembolsos y pagos. Es negativo si hay saldo a favor.
- `statement` es el estado de cuenta del último corte ya terminado. Lo comprado el día de corte todavía entra. La fecha límite es el primer `paymentDay` después del corte.
- `type`, en un pago, es `minimum`, `statement` (de contado), `total` (toda la deuda) u `other`. Sin `amount`, se calcula lo que faltaba ese día; con `other` es obligatorio.
- Un pago puede llevar `"paymentMethod": "cashback"`: baja la deuda y se descuenta del cashback acumulado en esa tarjeta. En el balance sigue la misma regla que los demás pagos.
- `estimatedCharges` estima el interés (desde el corte), la mora (desde la fecha límite) y el sobregiro. No se suma a `balance`. Las tasas son anuales, en años de 365 días, salvo `overdraftRate`, que es un porcentaje de lo que pasa del límite.
- En el balance del mes, el gasto resta el día de la compra. Un pago cubre primero los gastos registrados con la tarjeta hasta ese día, y solo lo demás resta, en `loansOut`: con un pago de $100.00 y $80.00 en gastos, resta $20.00. Si pagaste antes de comprar, el gasto que usa ese saldo a favor lo devuelve en `loansIn` (o deja de contar en `loansOut`, si fue el mismo mes), así que cada dólar resta una sola vez. La regla está en `src/credit-cards/card-balance.ts`.
- El cashback, los puntos y las millas se reciben como un ingreso y se gastan como un gasto en `/transactions`, con su `paymentMethod` y el `creditCardId` de la tarjeta que los acumula. No cambian lo que se debe. El cashback suma y resta en el balance; los puntos y las millas, no. No se puede gastar más de lo recibido (`REWARDS_EXCEEDED`), y lo que queda está en `rewards` de la tarjeta.
- Pasados 3 meses desde que se registraron, los pagos no se pueden eliminar, ni la tarjeta que los tenga o que tenga gastos así de viejos.

## Extrafinanciamientos

| Ruta (`/api/v1`)                                   | Qué hace                                                                 |
| -------------------------------------------------- | ------------------------------------------------------------------------ |
| `POST /extra-financings`                           | Registra uno, de una tarjeta de crédito                                  |
| `GET /extra-financings`                            | Lista los del usuario; filtros `status` y `creditCardId`, con paginación |
| `GET /extra-financings/:id`                        | Muestra uno, con lo que falta, y cuánto y cuándo toca pagar              |
| `GET /extra-financings/:id/amortization`           | Tabla de amortización: lo que falta, o `?view=original`                  |
| `PATCH /extra-financings/:id`                      | Cambia los campos enviados y recalcula la deuda                          |
| `DELETE /extra-financings/:id`                     | Lo elimina para siempre, con sus pagos                                   |
| `POST /extra-financings/:id/payments`              | Registra un pago; el extra a capital va en `principalAmount`             |
| `POST /extra-financings/:id/payoff`                | Lo cancela: registra un pago por todo lo que se debe                     |
| `GET /extra-financings/:id/payments`               | Lista los pagos, con paginación                                          |
| `DELETE /extra-financings/:id/payments/:paymentId` | Elimina uno y recalcula la deuda                                         |

```json
{
  "creditCardId": "019bc1f0-3a40-7c52-9d0e-5b1f6a2c8e47",
  "amount": "1000.00",
  "interestRate": "18",
  "term": 24,
  "insuranceAmount": "2.83",
  "date": "2026-01-10"
}
```

- Son filas de `bank_credits` con `credit_card_id` en vez de `bank_id`, así que comparten con los créditos bancarios los cálculos, los pagos, el balance y el bloqueo a los 3 meses. Lo común está en `src/bank-credits/credits.service.ts`. Ninguno aparece en las rutas del otro.
- No usan el límite de la tarjeta ni cambian su `balance` o su `statement`. La tarjeta los resume en `extraFinancings`: cuántos hay, cuánto falta y cuánto toca de cuotas.
- Sin `firstPaymentDate`, la primera cuota cae en la fecha de pago del corte que sigue a `date`.
- Si se paga la tarjeta y la cuota juntas, se registran dos pagos, cada uno en su lugar. La cuota no se registra también como gasto: restaría dos veces.
- Una tarjeta con extrafinanciamientos no se puede eliminar (`409 CARD_HAS_EXTRA_FINANCINGS`), pero sí cerrar.

## Empeños

| Ruta (`/api/v1`)                        | Qué hace                                                      |
| --------------------------------------- | ------------------------------------------------------------- |
| `POST /pawns`                           | Registra un artículo empeñado                                 |
| `GET /pawns`                            | Lista los del usuario; filtro `status`, con paginación        |
| `GET /pawns/:id`                        | Muestra uno, con lo que falta hoy para recuperarlo            |
| `PATCH /pawns/:id`                      | Cambia los campos enviados; con `dueDate` se le da prórroga   |
| `DELETE /pawns/:id`                     | Lo elimina para siempre, con sus pagos y su ingreso           |
| `POST /pawns/:id/redeem`                | El usuario recuperó el artículo: registra el pago final       |
| `POST /pawns/:id/forfeit`               | El usuario no lo va a recuperar: crea el ingreso extra        |
| `POST /pawns/:id/reopen`                | Deshace lo anterior, o el vencimiento con una `dueDate` nueva |
| `POST /pawns/:id/payments`              | Registra un pago de interés o de una parte                    |
| `GET /pawns/:id/payments`               | Lista los pagos, con paginación                               |
| `DELETE /pawns/:id/payments/:paymentId` | Elimina uno                                                   |

```json
{
  "item": "Laptop Dell",
  "pawnShop": "Casa de empeño del centro",
  "amount": "200.00",
  "interestRate": "10",
  "date": "2026-01-10",
  "dueDate": "2026-04-10"
}
```

- `pawnShop`, `interestRate` y `description` son opcionales. El interés es mensual: cada mes que empieza se cobra completo sobre el capital que falta, sin interés sobre interés (`src/pawns/pawn-ledger.ts`). Es una guía, porque cada casa de empeño calcula distinto: `redeem` acepta en `amount` lo que se pagó de verdad.
- `status` es `active`, `redeemed` (recuperado) o `forfeited` (perdido). El usuario elige con `redeem` o `forfeit`; si pasa `dueDate` y sigue activo, se da por perdido solo, con esa fecha.
- No hay una tarea programada para el vencimiento: `forfeitLapsed()`, en `src/pawns/forfeiture.ts`, lo revisa antes de leer empeños, movimientos o el resumen del mes. Llámalo también antes de cualquier consulta nueva que dependa de ellos.
- En el balance, el monto suma en `loansIn` y los pagos restan en `loansOut`. Uno recuperado deja de contar por completo, como un préstamo cancelado. En uno perdido, el monto deja de contar en el mes en que se recibió y pasa a ser un ingreso del mes en que se perdió, así que suma una sola vez; los pagos siguen restando en su mes. Con `affectsBalance: false` nada cuenta.
- Ese ingreso es una fila de `transactions` con `pawn_id`. Solo se pueden cambiar su categoría y su descripción; lo demás responde `409 PAWN_INCOME`.
- Si el usuario pagó o renovó a tiempo pero lo registra después del vencimiento, `redeem` y `reopen` funcionan igual y quitan el ingreso.
- Pasados 3 meses desde que se cerró (`closed_at`), no se puede corregir, reabrir ni eliminar.

## Deudas con Hacienda

| Ruta (`/api/v1`)                            | Qué hace                                                    |
| ------------------------------------------- | ----------------------------------------------------------- |
| `POST /tax-debts`                           | Registra una deuda, para pagarla de un solo o en cuotas     |
| `GET /tax-debts`                            | Lista las del usuario; filtro `status`, con paginación      |
| `GET /tax-debts/:id`                        | Muestra una, con lo que falta, y cuánto y cuándo toca pagar |
| `GET /tax-debts/:id/amortization`           | Las cuotas que faltan, o todas con `?view=original`         |
| `PATCH /tax-debts/:id`                      | Cambia los campos enviados y recalcula la deuda             |
| `DELETE /tax-debts/:id`                     | La elimina para siempre, con sus pagos                      |
| `POST /tax-debts/:id/payments`              | Registra un pago                                            |
| `POST /tax-debts/:id/payoff`                | Paga de un solo todo lo que falta                           |
| `POST /tax-debts/:id/rates`                 | Registra las tasas nuevas y desde qué día rigen             |
| `DELETE /tax-debts/:id/rates/:from`         | Elimina esas tasas y recalcula la deuda                     |
| `GET /tax-debts/:id/payments`               | Lista los pagos, con paginación                             |
| `DELETE /tax-debts/:id/payments/:paymentId` | Elimina uno y recalcula la deuda                            |

```json
{
  "amount": "900.00",
  "hasTaxAmnesty": false,
  "interestRate": "7.90",
  "overdueInterestRate": "11.90",
  "installments": 9,
  "date": "2026-01-10",
  "firstPaymentDate": "2026-02-10",
  "description": "Renta 2024"
}
```

- Sin `installments` se paga de un solo, en `firstPaymentDate`.
- Sin amnistía fiscal son obligatorias dos tasas anuales (`INTEREST_RATE_REQUIRED`): `interestRate`, para los primeros 60 días desde `date`, el día en que venció el impuesto, y `overdueInterestRate`, desde el día 61. Los 60 días son el valor por defecto de `overdueAfterDays`, que se puede cambiar en cada deuda. Ninguna tasa está en el código: las ingresa el usuario.
- Hacienda cambia las tasas cada seis meses. Las nuevas se guardan con su día de inicio en `rate_changes`, así que no alteran el interés anterior, ni la cuota: la diferencia va en la última. `rateDays()`, en `credit-ledger.ts`, aplica a cada día la que le toca.
- Con `hasTaxAmnesty: true` no se envían (`INTEREST_WITH_AMNESTY`) y se paga solo el monto.
- Son filas de `bank_credits` con `has_tax_amnesty` en vez de `bank_id`, así que comparten con los créditos bancarios los cálculos, los pagos, los comprobantes y el bloqueo a los 3 meses. Toda consulta de créditos filtra con `ofKind()`.
- En el balance no suman nada, porque el usuario no recibió dinero. Sus pagos restan en `loansOut` y, a diferencia de un crédito, siguen contando cuando la deuda ya está pagada. Con `affectsBalance: false` no cuentan.
- La API no revisa si la deuda puede entrar en una amnistía ni cuántas cuotas permite la ley: eso cambia con cada decreto.

## Cuentas corrientes y simplificadas

| Ruta (`/api/v1`)                                  | Qué hace                                                                   |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| `POST /bank-accounts`                             | Registra una cuenta corriente (`checking`) o simplificada (`simplified`)   |
| `GET /bank-accounts`                              | Lista las del usuario; filtros `type`, `status` y `bankId`, con paginación |
| `GET /bank-accounts/summary`                      | Lo que hay hoy: total y por banco                                          |
| `GET /bank-accounts/:id`                          | Muestra una, con su saldo de hoy                                           |
| `PATCH /bank-accounts/:id`                        | Cambia los campos enviados; con `"status": "closed"` se cierra             |
| `DELETE /bank-accounts/:id`                       | La elimina para siempre, con sus movimientos                               |
| `POST /bank-accounts/:id/movements`               | Registra un depósito o un retiro                                           |
| `GET /bank-accounts/:id/movements`                | Los lista; filtro `type`, con paginación                                   |
| `DELETE /bank-accounts/:id/movements/:movementId` | Elimina uno                                                                |

```json
{
  "type": "checking",
  "bankId": "banco-agricola",
  "name": "Cuenta de la planilla",
  "initialBalance": "350.00",
  "date": "2026-01-05"
}
```

- Son filas de `savings_accounts` con otro `type`, así que comparten con los ahorros los movimientos, los pagos, los comprobantes y el bloqueo a los 3 meses. Lo común está en `src/savings/accounts.service.ts` y `src/savings/savings-ledger.ts`. Ninguna aparece en las rutas del otro tipo: toda consulta de cuentas filtra con `ofKind()`.
- Su dinero está disponible, así que sigue dentro del `balance` del mes. Un depósito o un retiro no lo cambia. Solo cuentan el saldo inicial (`initialBalances`) y lo que se registra en otros módulos: ingresos, gastos y pagos.
- Con `"countsInitialBalance": false` el saldo inicial no suma. Sirve si ese dinero viene de ingresos ya registrados, para que no cuente dos veces.
- Un ingreso o un gasto en efectivo, un pago de una deuda, abrir o retirar un depósito a plazo, e invertir o retirar una inversión pueden llevar `bankAccountId`, en vez de `savingsAccountId`. `setMovement()` registra el depósito o el retiro en la misma transacción.
- Un ingreso cuyo dinero ya se gastó desde la cuenta no se puede bajar ni eliminar (`INSUFFICIENT_FUNDS`).
- Una cuenta corriente puede tener `overdraftLimit`, si el banco permite sobregiro: su saldo puede bajar de cero hasta ese límite. `overdraftUsed` es lo que se debe y `available`, lo que se puede usar. Solo las corrientes lo aceptan (`OVERDRAFT_NOT_ALLOWED`), y el límite no puede ser menor que lo más que se llegó a usar. Para cerrarla debe estar en cero.
- No manejan tasa de interés: lo que pague el banco es un ingreso con `bankAccountId`. Tampoco se revisan los límites de las simplificadas, que fija el Banco Central de Reserva.

## Ahorros

| Ruta (`/api/v1`)                                     | Qué hace                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------ |
| `POST /savings-accounts`                             | Registra una cuenta propia en un banco                             |
| `GET /savings-accounts`                              | Lista las del usuario; filtros `status` y `bankId`, con paginación |
| `GET /savings-accounts/summary`                      | Lo ahorrado hoy: total y por banco                                 |
| `GET /savings-accounts/:id`                          | Muestra una, con su saldo de hoy                                   |
| `PATCH /savings-accounts/:id`                        | Cambia los campos enviados; con `"status": "closed"` se cierra     |
| `DELETE /savings-accounts/:id`                       | La elimina para siempre, con sus metas y movimientos               |
| `POST /savings-accounts/:id/movements`               | Registra un depósito, un retiro o intereses ganados                |
| `GET /savings-accounts/:id/movements`                | Los lista; filtro `type`, con paginación                           |
| `DELETE /savings-accounts/:id/movements/:movementId` | Elimina uno                                                        |

```json
{
  "bankId": "banco-agricola",
  "name": "Ahorro para emergencias",
  "initialBalance": "500.00",
  "interestRate": "3",
  "interestPeriod": "yearly",
  "date": "2026-01-05"
}
```

- Solo son obligatorios `bankId`, `name` y `date`. Nunca se guarda el número completo de la cuenta; `lastFourDigits` es opcional.
- `balance` es lo que hay hoy y se suma en cada petición: `initialBalance` más depósitos (`deposit`) e intereses (`interest`), menos retiros (`withdrawal`).
- `interestPeriod` dice si la tasa es `monthly` o `yearly`. `estimatedMonthlyInterest` estima lo que gana en un mes con el saldo de hoy; la anual, en doceavos (`src/savings/savings-interest.ts`). No se suma sola: el interés entra al registrar lo que pagó el banco.
- En el balance del mes, un depósito resta en `savingsDeposits` y un retiro suma en `savingsWithdrawals`, aparte de gastos e ingresos. El saldo inicial y los intereses no cuentan hasta que se sacan.
- Un gasto, o un pago de un préstamo recibido, un crédito, un extrafinanciamiento, una tarjeta o un empeño, puede llevar `savingsAccountId`. `payFromSavings()`, en `src/savings/savings-ledger.ts`, registra el retiro en la misma transacción, con la llave de lo que pagó. Al eliminar el gasto o el pago, el retiro se va en cascada y el dinero vuelve a la cuenta. Ese retiro no se elimina por separado (`409 PAYMENT_WITHDRAWAL`).
- En el balance, ese retiro suma en `savingsWithdrawals` lo mismo que resta el gasto o el pago. Si la deuda tiene `affectsBalance: false`, no cuenta ninguno de los dos.
- Tras cada cambio, `checkMoney()`, en `src/savings/savings-ledger.ts`, comprueba con la cuenta bloqueada que ningún día quede en menos de cero y que ningún movimiento sea anterior a la cuenta. Para cerrarla debe estar vacía; solo un pago eliminado puede devolverle dinero después.
- Un movimiento no se edita: se elimina y se registra de nuevo, durante 3 meses. Pasados 3 meses desde que se registró la cuenta, no se pueden cambiar `initialBalance` ni `date`, ni eliminarla; lo demás sí.

### Metas de ahorro

Cada cuenta puede tener varias metas.

| Ruta (`/api/v1/savings-accounts/:id`) | Qué hace                                                          |
| ------------------------------------- | ----------------------------------------------------------------- |
| `POST /goals`                         | Crea una meta: `name`, `amount` y `targetDate` opcional           |
| `GET /goals`                          | Las lista con su avance; filtro `status`, con paginación          |
| `GET /goals/:goalId`                  | Muestra una                                                       |
| `PATCH /goals/:goalId`                | Cambia los campos enviados; con `"status": "completed"` se cumple |
| `DELETE /goals/:goalId`               | La elimina para siempre; el dinero sigue en la cuenta             |

- El avance no se guarda: el saldo de hoy llena las metas en curso por `targetDate`, y al final las que no tienen fecha. Así ningún dólar cuenta en dos metas.
- `monthlyAmount` es lo que falta entre los meses que quedan. Un mes empezado cuenta completo.
- `projectedBalance` es un aproximado de toda la cuenta en `targetDate`: el saldo de hoy, más el promedio mensual de depósitos menos retiros de los últimos 3 meses (o desde el `date` de la cuenta, si es más nueva), más la tasa, capitalizada cada mes. `isOnTrack` dice si alcanza para esa meta y las que se llenan antes. Está en `src/savings/savings-goal-progress.ts`.
- Una meta cumplida queda al 100 % aunque se gaste el dinero, y deja el saldo para las demás. Pasados 3 meses desde que se cumplió (`completed_at`), no se puede cambiar ni eliminar; una en curso, siempre.

## Depósitos a plazo

| Ruta (`/api/v1`)                   | Qué hace                                                           |
| ---------------------------------- | ------------------------------------------------------------------ |
| `POST /term-deposits`              | Registra un depósito a plazo                                       |
| `GET /term-deposits`               | Lista los del usuario; filtros `status` y `bankId`, con paginación |
| `GET /term-deposits/summary`       | Lo que hay hoy: total, interés estimado y por banco                |
| `GET /term-deposits/:id`           | Muestra uno, con su vencimiento y lo que ganaría                   |
| `PATCH /term-deposits/:id`         | Cambia los campos enviados y recalcula el vencimiento              |
| `DELETE /term-deposits/:id`        | Lo elimina para siempre                                            |
| `POST /term-deposits/:id/withdraw` | El banco devolvió el dinero                                        |
| `POST /term-deposits/:id/renew`    | Lo retira y abre otro el mismo día                                 |
| `POST /term-deposits/:id/reopen`   | Deshace el retiro                                                  |

```json
{
  "bankId": "banco-agricola",
  "amount": "1000.00",
  "interestRate": "5",
  "interestPayment": "at_maturity",
  "term": 180,
  "termUnit": "days",
  "date": "2026-01-10"
}
```

- `term` va en `days` (por defecto), `months` o `years`. `dueDate` se guarda, pero siempre es `date` más el plazo.
- El interés es simple, por día, con la tasa anual y años de 365 días (`src/term-deposits/deposit-terms.ts`). Es una estimación, sin impuestos.
- Con `"interestPayment": "monthly"` el banco entrega los intereses cada mes, así que `maturityAmount` es solo lo depositado. Cada pago se registra como `interest` en la cuenta de ahorro donde llega, o como ingreso.
- `status` sale de las fechas: `active`, `matured` (venció y no se ha retirado) o `withdrawn`. Al vencer no pasa nada solo.
- En el balance del mes, abrirlo resta en `savingsDeposits` y retirarlo suma en `savingsWithdrawals`, con los intereses. Con `isPreexisting: true` abrirlo no resta.
- Sin `amount`, `withdraw` usa `maturityAmount`. Antes del vencimiento es obligatorio, porque cada banco penaliza distinto (`400 WITHDRAWN_AMOUNT_REQUIRED`).
- Con `savingsAccountId`, el dinero sale de una cuenta de ahorro: `payFromSavings()` registra el retiro con `term_deposit_id`, y cambia o se elimina con el depósito.
- `withdraw` también acepta `savingsAccountId`: `payIntoSavings()` registra lo recibido como un `deposit` en la cuenta, con `term_deposit_payout_id`. Se quita con `reopen` o al eliminar el depósito, salvo que ese dinero ya se haya sacado (`400 INSUFFICIENT_SAVINGS`).
- `renew` retira el depósito y abre otro en la misma transacción, con `renewed_from_id`. Lo que no se envía queda igual, y sin `amount` queda todo lo recibido. Eliminar la renovación reabre el anterior; mientras exista, el anterior no se puede reabrir ni eliminar (`409 DEPOSIT_RENEWED`).
- Pasados 3 meses desde que se registró, no se puede corregir ni eliminar, pero sí retirar. El retiro se puede deshacer durante 3 meses (`withdrawn_at`).

## Inversiones

| Ruta (`/api/v1`)                                | Qué hace                                               |
| ----------------------------------------------- | ------------------------------------------------------ |
| `POST /investments`                             | Registra una, con su nombre y lo invertido al empezar  |
| `GET /investments`                              | Lista las del usuario; filtro `status`, con paginación |
| `GET /investments/:id`                          | Muestra una, con lo invertido, lo retirado y lo ganado |
| `PATCH /investments/:id`                        | Cambia los campos enviados                             |
| `DELETE /investments/:id`                       | La elimina para siempre, con sus movimientos           |
| `POST /investments/:id/contributions`           | Agrega dinero                                          |
| `POST /investments/:id/withdrawals`             | Retira una parte o todo, y calcula la ganancia         |
| `GET /investments/:id/movements`                | Lista lo puesto y lo retirado; filtro `type`           |
| `DELETE /investments/:id/movements/:movementId` | Elimina uno y recalcula las ganancias                  |

Un retiro lleva todo lo que había (`totalValue`) y cuánto se saca (`amount`, o todo si no se envía):

```json
{ "totalValue": "1800.00", "amount": "600.00", "date": "2026-06-10" }
```

- La ganancia es `totalValue` menos lo que seguía invertido, y el porcentaje es sobre lo mismo; no es anual. Un retiro parcial se lleva de lo invertido la misma proporción que saca del valor total. Con $1500.00 invertidos que valen $1800.00 (20 %), retirar $600.00 saca $500.00 propios y $100.00 de ganancia, y quedan $1000.00 invertidos.
- `replay()`, en `src/investments/investment-ledger.ts`, recorre los movimientos por `date` e `id`. Nada de eso se guarda, así que un aporte con fecha anterior cambia las ganancias posteriores.
- `totalValue: "0"` registra una pérdida total. Retirar todo cierra la inversión (`closed`), y no admite movimientos posteriores (`409 INVESTMENT_CLOSED`).
- Lo invertido al empezar es un movimiento con `is_opening`: cambia con `PATCH` y solo se elimina con la inversión.
- En el balance, poner dinero resta en `savingsDeposits` y retirarlo suma en `savingsWithdrawals`, con la ganancia. Con `isPreexisting: true` no resta lo invertido al empezar.
- Invertir y retirar aceptan `savingsAccountId` o `bankAccountId`. `setMovement()` registra el retiro o el depósito en la cuenta, con `investment_movement_id`, y ese movimiento muestra en `investment` de qué inversión es. Lo que pueda eliminarlo en cascada usa `changeAccountsOf()`.
- Pasados 3 meses desde que se registraron, no se pueden eliminar los movimientos, ni eliminar la inversión o cambiar su monto inicial o fecha. Agregar dinero, retirar y cambiar nombre o descripción se puede siempre.

## Comprobantes

Cada gasto o ingreso, cada movimiento de un préstamo o de una cuenta de ahorro y cada pago de un crédito bancario, de un extrafinanciamiento, de un empeño o de una tarjeta de crédito puede llevar un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo. Es opcional: primero se registra el movimiento y después se adjunta.

| Ruta (`/api/v1`)                      | Qué hace                                    |
| ------------------------------------- | ------------------------------------------- |
| `PUT /transactions/:id/attachment`    | Guarda el archivo, o reemplaza el que había |
| `GET /transactions/:id/attachment`    | Lo descarga                                 |
| `DELETE /transactions/:id/attachment` | Lo elimina                                  |

Los pagos de un préstamo tienen las mismas tres en `/loans/:id/movements/:movementId/attachment`, y los de un crédito bancario, en `/bank-credits/:id/payments/:paymentId/attachment`. Los de un extrafinanciamiento, en `/extra-financings/:id/payments/:paymentId/attachment`, los de una tarjeta, en `/credit-cards/:id/payments/:paymentId/attachment`, y los de un empeño, en `/pawns/:id/payments/:paymentId/attachment`. Los movimientos de ahorro, en `/savings-accounts/:id/movements/:movementId/attachment`.

```bash
curl -X PUT -H "Authorization: Bearer $TOKEN" -F "file=@recibo.pdf" \
  http://localhost:3000/api/v1/transactions/$ID/attachment
```

- Cuando un registro ya no se puede cambiar por tener más de 3 meses, su comprobante tampoco se puede reemplazar ni quitar (`409 RECORD_LOCKED`). Si no tiene, todavía se puede agregar uno.
- Cada movimiento trae `attachment: { name, contentType, size, createdAt }`, o `null`.
- El tipo se comprueba con los primeros bytes del archivo, no con su nombre ni con lo que dice el cliente.
- Sin configurar nada, los archivos quedan en la carpeta `UPLOADS_DIR` (`uploads`). Sirve para desarrollo; en un servidor sin disco permanente se pierden al volver a desplegar.
- En producción, crea un bucket **privado** en AWS S3 o en un servicio compatible, como Cloudflare R2, y define `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY`. Fuera de AWS, también `S3_ENDPOINT`; en R2, la región es `auto`. Los archivos ya guardados no se mueven solos de un lugar a otro.
- Al eliminar un movimiento, su fila en `attachments` queda sin dueño, y `AttachmentsService.purge()` borra el archivo. Llámalo después de eliminar algo que pueda tener comprobantes; si el almacenamiento falla, se reintenta en la siguiente llamada.

## Formato de las respuestas

Todas las respuestas JSON, exitosas o fallidas, tienen las mismas seis claves:

```json
{
  "success": true,
  "statusCode": 200,
  "message": "OK",
  "data": { "id": "…", "name": "Ana Pérez" },
  "meta": null,
  "error": null
}
```

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "data": null,
  "meta": null,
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

## Paginación

Toda lista se pagina igual: recibe `?limit=20&cursor=…` y devuelve los elementos en `data` y la posición en `meta`, que es `null` en las demás respuestas. Los resúmenes y las tablas de amortización también, aunque su lista va dentro de `data`, junto a los totales, que siempre suman todo y no solo la página.

```json
{
  "data": [{ "id": "…" }],
  "meta": { "limit": 20, "nextCursor": "WyJk…", "hasMore": true }
}
```

Para la página siguiente se envía `nextCursor` en `cursor`, con los mismos filtros. `limit` es 20 por defecto y 100 como máximo. No se incluye el total, porque contar todos los registros es lento.

`GET /banks` y `GET /countries` son la excepción: son catálogos cortos y llegan completos.

Para paginar un endpoint nuevo:

```ts
// Controlador
@Get()
@ApiPage(TransactionResponseDto, 'Una página de movimientos')
async list(@CurrentUser() user: User, @Query() query: PageQueryDto) {
  const page = await this.transactions.list(user.id, query);
  return page.map((transaction) => TransactionResponseDto.from(transaction));
}

// Servicio
list(userId: string, page: PageQueryDto): Promise<Page<Transaction>> {
  const query = this.repository
    .createQueryBuilder('transaction')
    .where('transaction.userId = :userId', { userId });
  return paginate(query, page, 'date'); // 'ASC' como cuarto dato invierte el orden
}
```

- Para agregar filtros, extiende `PageQueryDto` y aplícalos en la consulta.
- La columna de orden no puede admitir nulos. Crea un índice con los filtros, esa columna y el id: `@Index(['userId', 'date', 'id'])`.
- Las relaciones de "uno a muchos" no se pueden unir en la consulta paginada: cárgalas aparte.
- Si la lista se calcula en memoria, como una tabla de amortización, usa `paginateList()`. Si además lleva totales, devuelve `PageWithTotals` y documéntala con `@ApiPageWithTotals()`; ejemplo en `AmortizationResponseDto`.

## Documentar un endpoint

Swagger UI (`/docs`) se genera del código. Cada endpoint nuevo necesita:

- `@ApiOperation({ summary, description })` y la descripción de cada respuesta.
- `@ApiSession()` si exige sesión, `@ApiRateLimited()` si tiene límite, `@ApiInvalidBody([...])` si recibe un cuerpo, `@ApiPage(...)` si devuelve una lista (`@ApiPageWithTotals(...)` si lleva totales) y `@ApiError(...)` para sus demás errores.
- `description` y `example` en cada campo de sus DTO.
- Si el módulo es nuevo, su descripción en `TAGS`, en `src/common/openapi/openapi.ts`.

`test/docs.e2e-spec.ts` falla si falta un texto, y compara los errores documentados de las rutas actuales con los que responde la API.

## Comandos

| Comando                 | Qué hace                                              |
| ----------------------- | ----------------------------------------------------- |
| `npm test`              | Tests unitarios                                       |
| `npm run test:cov`      | Tests unitarios y e2e juntos, con cobertura del 100 % |
| `npm run test:e2e`      | Tests e2e contra la base de `TEST_DATABASE_URL`       |
| `npm run lint`          | ESLint con reglas estrictas de tipos                  |
| `npm run format`        | Prettier                                              |
| `npm run check`         | Formato, lint, tipos y tests unitarios                |
| `npm run migration:run` | Aplica las migraciones pendientes                     |

`npm run test:cov` también necesita PostgreSQL, y el CI falla si la cobertura baja del 100 % en líneas, sentencias, funciones o ramas. Ningún archivo de `src/` queda fuera. Solo no cuentan las ramas que el compilador agrega por cada tipo de los decoradores (`vitest.config.cov.ts`), porque no están en nuestro código.

`test/migrations.e2e-spec.ts` crea y borra su propia base, `savecash_migrations_test`. Aplica todas las migraciones, comprueba que coincidan con las entidades y las revierte.

## Migraciones

El esquema cambia solo por migraciones. Después de crear o cambiar una entidad (`*.entity.ts`):

```bash
npm run migration:generate -- src/database/migrations/NombreDelCambio
npm run migration:run
```

`migration:run` usa la base de `DATABASE_URL`. La de los tests va aparte, en `TEST_DATABASE_URL` del mismo `.env`: los e2e la crean si no existe y le aplican solos las migraciones pendientes. Como borran sus datos, no arrancan si las dos variables apuntan a la misma base.

## Commits

Al hacer commit se revisan los archivos modificados con ESLint y Prettier, y el mensaje debe seguir [Conventional Commits](https://www.conventionalcommits.org/es), por ejemplo `feat: registrar gastos`.
