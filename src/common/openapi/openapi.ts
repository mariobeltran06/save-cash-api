import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { documentEnvelope } from '../envelope/envelope.openapi.js';

/** The modules, in the order Swagger UI shows them. Names match `@ApiTags()`. */
const TAGS = {
  auth: `**Registro e inicio de sesión.** Crea cuentas y entrega los tokens con los que se usa el resto de la API. Ninguna de estas rutas pide \`accessToken\`.

| Token | Para qué sirve | Cuánto dura |
| --- | --- | --- |
| \`accessToken\` | Va en cada petición: \`Authorization: Bearer <accessToken>\` | 15 minutos |
| \`refreshToken\` | Se cambia por un par nuevo en \`/auth/refresh\` | 30 días y un solo uso; la sesión completa dura 90 días como máximo |

Cada inicio de sesión es independiente: cerrar la sesión en el teléfono no la cierra en la web.`,
  users:
    '**Datos de la cuenta.** Consulta el perfil de quien inició sesión. Todas las rutas piden `accessToken` y solo muestran datos de su dueño.',
  transactions: `**Gastos e ingresos.** Registra, consulta, corrige y elimina los movimientos de dinero. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

Un movimiento es un gasto (\`expense\`) o un ingreso (\`income\`). El monto viaja como texto (\`"25.50"\`) para no perder centavos: no lo sumes con números de coma flotante. Todos los montos son en dólares estadounidenses (USD). Lo pagado o recibido en puntos o millas lleva cuántos fueron en \`points\`, y no entra en ningún total.

Cada movimiento dice en \`paymentMethod\` si fue en efectivo (\`cash\`), con tarjeta de crédito (\`credit_card\`), o con \`cashback\`, puntos (\`points\`) o millas (\`miles\`).

El balance del mes y el gasto por categoría están en \`GET /api/v1/transactions/summary\`, ya sumados.

Cada movimiento puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'recurring-transactions': `**Gastos e ingresos fijos.** Guarda lo que se repite, como el salario, el alquiler o una suscripción, y se registra solo en cada fecha. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

| Qué pasó | Qué hacer | Qué cambia |
| --- | --- | --- |
| Llegó la fecha | Nada | Aparece en \`/transactions\` con esa fecha y cuenta en el balance como cualquier movimiento |
| Te subieron el sueldo o el alquiler | \`PATCH\` con el nuevo \`amount\` | Solo los siguientes. Lo ya registrado queda igual |
| Un mes fue distinto | Corrige o elimina ese movimiento en \`/transactions\` | Solo ese mes |
| No aplica por un tiempo | \`PATCH\` con \`"isPaused": true\` | Las fechas que pasan en pausa no se registran |
| Ya se sabe cuándo termina | \`endDate\` | Después de ese día no se registra más |
| Ya no existe | \`DELETE\` | Lo ya registrado se queda |

Si un gasto sale de una cuenta y ese día no alcanza el saldo (o la cuenta está cerrada), el gasto se registra y cuenta en el balance, pero no se descuenta de la cuenta, para que su saldo no quede mal. El movimiento dice por qué en \`accountIssue\`. Corrígelo cuando sepas qué pasó: con otra cuenta, con \`"bankAccountId": null\` si pagaste en efectivo, o elimínalo si no se pagó. Los ingresos de un día se registran antes que sus gastos, así que el sueldo puede pagar el alquiler del mismo día.

Un gasto con tarjeta de crédito se registra siempre, aunque pase del límite: la tarjeta muestra el sobregiro, igual que con cualquier compra.

Las cuotas de préstamos, créditos y tarjetas no van aquí, porque ya están en su módulo. El día de hoy es el de El Salvador.`,
  categories: `**Categorías.** Sirven para agrupar los movimientos: comida, transporte, salario… Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

Cada cuenta nueva empieza con 9 categorías de gastos y 4 de ingresos, que se pueden renombrar o eliminar. Una categoría es de gastos o de ingresos, y solo se puede usar en movimientos de ese tipo.`,
  loans: `**Préstamos personales.** Registra el dinero que te prestó alguien (\`borrowed\`) o que tú prestaste (\`lent\`), lo que se preste después y lo que se va pagando. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos: la otra persona no ve el préstamo aunque tenga cuenta.

Cada préstamo tiene una cuota, su frecuencia (diaria, semanal, quincenal o mensual) y el día de la primera. Con eso la API calcula el total, lo que falta y la próxima fecha de pago. Los montos son en dólares estadounidenses (USD).

El interés es opcional y su porcentaje puede ser mensual o anual. Se cobra cada mes, el día del préstamo, sobre todo lo que aún se debe; el anual, en doceavos. Lo que no se paga se suma a la deuda. El día de hoy es el de El Salvador.

En los quincenales se paga dos veces al mes: el 15 y el último día si la primera cuota cae en uno de ellos; si no, con 15 días de diferencia.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.

Los préstamos no son ingresos ni gastos y no aparecen en \`/transactions\`, pero sí cambian el balance del mes: lo que recibes suma y lo que entregas resta. No cuentan los que tienen \`affectsBalance: false\`, y un préstamo cancelado (\`paid\`) deja de contar por completo, también en los meses pasados.`,
  banks:
    '**Bancos de El Salvador.** El listado para elegir un banco: bancos, bancos cooperativos, sociedades de ahorro y crédito y cajas de crédito. Es el mismo para todos los usuarios y solo se puede consultar. Sale de las entidades que supervisa la Superintendencia del Sistema Financiero, de las que cubre el Instituto de Garantía de Depósitos y de las que forman el Sistema FEDECRÉDITO.',
  countries:
    '**Países.** El catálogo para elegir un país, con su código ISO 3166-1 de 2 letras y su nombre en español. Es el mismo para todos los usuarios y solo se puede consultar.',
  'bank-credits': `**Créditos bancarios.** Registra lo que debes a un banco, lo que vas pagando y su tabla de amortización. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

El interés se cobra por día sobre el capital que falta, con la tasa anual del contrato y años de 365 días. El interés sin pagar no genera más interés. Son cálculos para llevar la cuenta: el estado de cuenta del banco puede variar en centavos.

Si hay una tasa de interés moratorio y pasa la fecha de pago, cada día se suma mora sobre el capital de las cuotas vencidas, y sube lo que toca pagar (\`nextPaymentAmount\`). El día de hoy es el de El Salvador.

Los pagos extra a capital se aceptan el día de la cuota y en los días que registres según tu banco. Con \`extraPaymentEffect\` eliges si acortan el plazo o bajan la cuota.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.

No son ingresos ni gastos, pero sí cambian el balance del mes, dentro de \`loansIn\` y \`loansOut\`. No cuentan los que tienen \`affectsBalance: false\`, y un crédito cancelado (\`paid\`) deja de contar por completo, también en los meses pasados.`,
  'credit-cards': `**Tarjetas de crédito.** Registra tus tarjetas, cuánto debes en cada una, cuánto te queda disponible, y cuánto y cuándo toca pagar. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

Por seguridad se guardan como máximo los últimos 4 dígitos. Nunca envíes el número completo, el vencimiento ni el CVV.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Una compra | Un gasto en \`/transactions\` con \`creditCardId\` | Resta el día de la compra, en su categoría |
| El cobro del seguro, intereses, mora, sobregiro u otra comisión | Igual que una compra | Resta ese día |
| Un reembolso | Un ingreso con \`creditCardId\` | Suma ese día |
| Un pago a la tarjeta | \`POST /credit-cards/{id}/payments\` | Solo resta, en \`loansOut\`, lo que no cubra gastos registrados con la tarjeta |
| Recibir cashback, puntos o millas | Un ingreso con \`paymentMethod\` \`cashback\`, \`points\` o \`miles\`, y \`creditCardId\` | El cashback suma; los puntos y las millas no cuentan |
| Pagar con cashback, puntos o millas | Un gasto con ese mismo \`paymentMethod\` | El cashback resta; los puntos y las millas no cuentan. No sube lo que debes |
| Pagar la tarjeta con su cashback | El mismo pago, con \`paymentMethod\` \`cashback\` | Igual que cualquier pago; se descuenta del cashback acumulado |
| Un extrafinanciamiento | \`POST /extra-financings\`, con sus propios pagos | Es una deuda aparte: el monto suma y las cuotas restan |
| Lo que ya debías al registrarla | \`initialBalance\` | Resta al pagarlo, después de cubrir los gastos registrados |

Por ejemplo, si pagas $100.00 y solo $80.00 son gastos registrados con la tarjeta, el pago resta $20.00. Si pagas de más y luego compras con ese saldo a favor, la compra no vuelve a restarlo.

El estado de cuenta (\`statement\`) es el del último corte ya terminado, y la fecha límite es el primer \`paymentDay\` después de ese corte. El día de hoy es el de El Salvador. Con tus tasas, \`estimatedCharges\` estima el interés, la mora y el sobregiro, pero no los suma a la deuda: se registran cuando el banco los cobra.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'extra-financings': `**Extrafinanciamientos.** Registra el dinero que te prestó el banco de una de tus tarjetas de crédito, sus cuotas y lo que vas pagando. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

Cada uno pertenece a una tarjeta de \`/credit-cards\`, pero es una deuda aparte: no usa su límite ni aparece en lo que debes en ella. La primera cuota cae en la fecha de pago de la tarjeta, si no indicas otra.

Si pagas la cuota junto con la tarjeta, registra cada parte en su lugar: con $140.00, de los que $40.00 son la cuota, van $40.00 en \`/extra-financings/{id}/payments\` y $100.00 en \`/credit-cards/{id}/payments\`. Así cada dólar resta una sola vez del balance. La tarjeta muestra en \`extraFinancings\` cuánto toca de cuotas.

El interés, la mora, el seguro, la tabla de amortización y los pagos a capital funcionan igual que en los créditos bancarios. Si el banco cobra el seguro como un porcentaje del monto repartido entre las cuotas, divídelo entre el número de cuotas y envíalo en \`insuranceAmount\`.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.

No son ingresos ni gastos, pero sí cambian el balance del mes, dentro de \`loansIn\` y \`loansOut\`. No cuentan los que tienen \`affectsBalance: false\`, y uno cancelado (\`paid\`) deja de contar por completo, también en los meses pasados.`,
  pawns: `**Empeños.** Registra los artículos que empeñaste, lo que te prestaron por ellos, tus pagos y si los recuperaste o no. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Empeñaste algo | \`POST /pawns\` | El monto suma en \`loansIn\` |
| Pagaste el interés o una parte | \`POST /pawns/{id}/payments\` | Resta en \`loansOut\` |
| Te dieron una prórroga | \`PATCH /pawns/{id}\` con otra \`dueDate\` | No cambia |
| Lo recuperaste | \`POST /pawns/{id}/redeem\` | Deja de contar por completo, también en los meses pasados, como un préstamo cancelado |
| Decidiste no recuperarlo | \`POST /pawns/{id}/forfeit\` | El monto deja de contar en el mes en que lo recibiste y pasa a ser un ingreso extra (\`income\`) de este mes: cuenta una sola vez. Los pagos siguen restando en su mes |
| Pasó \`dueDate\` y seguía empeñado | Nada: se da por perdido solo | Igual, con el ingreso extra en el mes de \`dueDate\` |

Si pagaste o renovaste a tiempo pero lo registras después de que venció, todavía puedes: \`redeem\` si lo recuperaste, o \`reopen\` con la nueva \`dueDate\` si te dieron una prórroga. El ingreso extra se quita solo.

El interés es mensual y opcional. Cada mes que empieza se cobra completo, sobre el capital que falta, y el interés sin pagar no genera más interés. Cada casa de empeño calcula distinto, así que es una guía: al recuperar el artículo puedes enviar lo que pagaste de verdad. El día de hoy es el de El Salvador.

Con \`affectsBalance: false\` el empeño no cuenta nunca en el balance, ni crea el ingreso extra. Pasados 3 meses desde que se recuperó o se dio por perdido, ya no se puede corregir ni eliminar.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'tax-debts': `**Deudas con Hacienda.** Registra lo que debes al Ministerio de Hacienda, si tiene amnistía fiscal, sus cuotas y lo que vas pagando. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

| Cómo la vas a pagar | Qué enviar |
| --- | --- |
| De un solo | Nada más: es lo normal si no envías \`installments\` |
| En cuotas | Cuántas, en \`installments\`. Vencen cada mes, el mismo día que la primera |
| En cuotas, y luego de un solo lo que falta | \`POST /tax-debts/{id}/payoff\`, cualquier día |

Sin amnistía fiscal hay que indicar las dos tasas anuales de Hacienda: \`interestRate\`, para los primeros 60 días desde que venció el impuesto, y \`overdueInterestRate\`, que se aplica sola desde el día 61. Esos 60 días se pueden cambiar en cada deuda con \`overdueAfterDays\`. Cuando Hacienda las cambie, registra las nuevas en \`POST /tax-debts/{id}/rates\` con el día desde el que rigen: el interés de los días anteriores no cambia. La app no trae ninguna tasa puesta.

El interés se cobra por día sobre lo que falta, con años de 365 días, y el interés sin pagar no genera más interés. Con \`hasTaxAmnesty: true\` se paga solo el monto. Son cálculos para llevar la cuenta: lo que vale es lo que diga Hacienda. La app no revisa si tu deuda puede entrar en una amnistía ni cuántas cuotas permite la ley. El día de hoy es el de El Salvador.

A diferencia de un préstamo, aquí no recibiste dinero: registrar la deuda no cambia el balance del mes, y sus pagos restan en \`loansOut\` y siguen contando cuando ya está pagada. Con \`affectsBalance: false\` no restan nunca.

Cada pago puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'bank-accounts': `**Cuentas corrientes y simplificadas.** Registra las cuentas que usas para recibir y gastar dinero, con su saldo en cada banco. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

A diferencia de los ahorros, este dinero sigue disponible: está dentro del balance del mes. Cada dólar cuenta una sola vez, cuando entra como ingreso o como saldo inicial, y cuando se gasta.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Ya tenías dinero en la cuenta | \`initialBalance\` | Suma en \`initialBalances\`. Con \`countsInitialBalance: false\` no, si viene de ingresos que ya registraste |
| Te depositaron el sueldo | Un ingreso en \`/transactions\` con \`bankAccountId\` | Cuenta como ingreso. El depósito se registra solo |
| Pagaste un gasto o una deuda desde la cuenta | El gasto o el pago, con \`bankAccountId\` | Resta como cualquier gasto o pago. El retiro se registra solo |
| El banco te cobró una comisión | Un gasto con \`bankAccountId\` | Cuenta como gasto |
| El banco te pagó intereses | Un ingreso con \`bankAccountId\` | Cuenta como ingreso |
| Metiste o sacaste efectivo | Un movimiento \`deposit\` o \`withdrawal\` | No cambia |
| Te llegó dinero de un préstamo o de alguien que te debía | El préstamo, el crédito o el pago en su módulo, y un \`deposit\` | Cuenta en \`loansIn\`; el depósito no cambia nada |
| Pasaste dinero a una cuenta de ahorro | Un \`withdrawal\` en esta y un \`deposit\` en la de ahorro | Resta en \`savingsDeposits\` |
| Abriste o retiraste un depósito a plazo | El depósito a plazo, con \`bankAccountId\` | Resta al abrirlo y suma al retirarlo |
| Invertiste o retiraste una inversión | La inversión, con \`bankAccountId\` | Resta al invertir y suma al retirar |

El saldo no puede quedar en menos de cero ningún día, salvo en una cuenta corriente con sobregiro: si tu banco te lo permite, envía el límite en \`overdraftLimit\`. Lo que uses deja el saldo en negativo (\`overdraftUsed\`) y el siguiente ingreso o depósito lo paga. En el balance no cuenta aparte: cada gasto ya restó una vez. Los intereses y comisiones que te cobre el banco se registran como un gasto con \`bankAccountId\`. Si ya estabas en sobregiro al registrar la cuenta, empieza con saldo cero y registra lo que debías como un gasto con \`bankAccountId\`.

Los límites de saldo y de movimientos de las cuentas simplificadas los fija el Banco Central de Reserva y los controla tu banco; aquí no se revisan.

El número completo de la cuenta no se guarda nunca. Cada movimiento puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'savings-accounts': `**Ahorros.** Registra las cuentas que tienes en cada banco, lo que apartas, lo que sacas y los intereses que te pagan. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Ya tenías dinero en la cuenta | \`initialBalance\` | No cambia |
| Apartaste dinero | Un movimiento \`deposit\` | Resta en \`savingsDeposits\`. No es un gasto |
| Sacaste dinero | Un movimiento \`withdrawal\` | Suma en \`savingsWithdrawals\`. No es un ingreso |
| Abriste un depósito a plazo con dinero de la cuenta | El depósito, en \`/term-deposits\`, con \`savingsAccountId\` | El retiro se registra solo y no cambia |
| Invertiste desde la cuenta, o retiraste una inversión hacia ella | La inversión, en \`/investments\`, con \`savingsAccountId\` | El movimiento se registra solo, dice de qué inversión es y no cambia |
| Pagaste un gasto o una deuda desde la cuenta | El gasto o el pago, con \`savingsAccountId\` | El retiro se registra solo: suma lo mismo que resta el pago, así que cada dólar cuenta una vez |
| El banco te pagó intereses | Un movimiento \`interest\` | No cambia hasta que los saques |
| Pasaste dinero a otra de tus cuentas | Un \`withdrawal\` en una y un \`deposit\` en la otra | Uno compensa al otro |
| El banco te cobró una comisión | Un gasto en \`/transactions\` con \`savingsAccountId\` | Cuenta como gasto |
| Te depositaron el sueldo en la cuenta | Un ingreso en \`/transactions\` y un \`deposit\` | Cuenta como ingreso, y lo apartado resta |

El balance del mes es lo que tienes disponible fuera de los ahorros. Lo ahorrado, en total y por banco, está en \`GET /api/v1/savings-accounts/summary\`.

La tasa de interés es opcional y puede ser mensual o anual. Con ella, \`estimatedMonthlyInterest\` estima lo que ganas en un mes con el saldo de hoy; la anual se divide entre 12. No se suma sola al saldo: registra lo que el banco te pagó de verdad, para que coincida con el de tu cuenta.

Cada cuenta puede tener varias metas en \`/savings-accounts/{id}/goals\`, con su monto y, si quieres, su fecha. El avance sale del saldo de hoy, sin registrar nada más: llena primero la meta con la fecha más próxima, y al final las que no tienen fecha. Con fecha, \`projectedBalance\` es un aproximado de lo que tendrías en la cuenta ese día, al ritmo de los últimos 3 meses y con su tasa de interés; el ritmo no incluye el dinero que se mueve una sola vez, como el de un depósito a plazo. Cuando cumplas una, márcala como \`completed\` para que el saldo pase a las demás.

Desde una cuenta se puede pagar un gasto, un préstamo que te hicieron, un crédito bancario, un extrafinanciamiento, una tarjeta de crédito, un empeño o una deuda con Hacienda. Si corriges ese gasto, el retiro cambia con él; si eliminas el gasto o el pago, el dinero vuelve a la cuenta. Si la deuda tiene \`affectsBalance: false\`, ni el pago ni su retiro cuentan en el balance.

Una cuenta nunca queda con menos de cero, ningún día. El día de hoy es el de El Salvador. Pasados 3 meses desde que se registró, un movimiento no se puede eliminar; de una cuenta, no se pueden cambiar su saldo inicial ni su fecha, ni eliminarla.

Cada movimiento puede llevar un comprobante: un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo.`,
  'term-deposits': `**Depósitos a plazo.** Registra el dinero que dejas en un banco por un tiempo fijo, con su tasa, su vencimiento y lo que ganaría. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo los suyos.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Abriste un depósito | \`POST /term-deposits\` | Resta en \`savingsDeposits\`. No es un gasto |
| Ya lo tenías antes de usar la app | Lo mismo, con \`isPreexisting: true\` | No cambia |
| El banco te devolvió el dinero | \`POST /term-deposits/{id}/withdraw\` | Lo recibido, con sus intereses, suma en \`savingsWithdrawals\`. No es un ingreso |
| Lo renovaste | \`POST /term-deposits/{id}/renew\` | Solo cambia si retiraste o agregaste una parte |
| El banco te paga los intereses cada mes | Un movimiento \`interest\` en la cuenta de ahorro donde llegan, o un ingreso en \`/transactions\` si los recibes aparte | En la cuenta no cambia hasta que los saques; aparte, suma como ingreso |
| Lo abriste con dinero de una cuenta de ahorro | \`POST /term-deposits\` con \`savingsAccountId\` | No cambia: el retiro se registra solo y suma lo mismo que resta el depósito |
| Al retirarlo, el dinero llegó a una cuenta de ahorro | \`POST /term-deposits/{id}/withdraw\` con \`savingsAccountId\` | No cambia: el depósito en la cuenta se registra solo |

Al llegar \`dueDate\` pasa a \`matured\`, pero sigue contando como dinero en el banco hasta que registres el retiro: la app no sabe si el banco lo renovó.

El interés es simple, por día y con años de 365 días, sin impuestos ni comisiones. Es una estimación: cada banco puede calcular distinto, así que al retirarlo puedes enviar lo que recibiste de verdad. El día de hoy es el de El Salvador.

Pasados 3 meses desde que se registró, un depósito no se puede corregir ni eliminar, pero sí retirar. Un retiro se puede deshacer durante los 3 meses siguientes a registrarlo.`,
  investments: `**Inversiones.** Registra en qué inviertes, el dinero que agregas y lo que retiras, y calcula cuánto ganaste o perdiste. Todas las rutas piden \`accessToken\`, y cada usuario ve y cambia solo las suyas.

| Qué pasó | Cómo se registra | En el balance del mes |
| --- | --- | --- |
| Empezaste una inversión | \`POST /investments\` | Resta en \`savingsDeposits\`. No es un gasto |
| Ya la tenías antes de usar la app | Lo mismo, con \`isPreexisting: true\` | No cambia |
| Agregaste más dinero | \`POST /investments/{id}/contributions\` | Resta en \`savingsDeposits\` |
| Retiraste una parte o todo | \`POST /investments/{id}/withdrawals\`, con todo lo que tenías en \`totalValue\` | Lo retirado, con su ganancia, suma en \`savingsWithdrawals\`. No es un ingreso |
| La perdiste toda | Lo mismo, con \`totalValue: "0"\` | No cambia: ya se había restado |
| El dinero salió de una cuenta de ahorro, o llegó a ella | Lo mismo, con \`savingsAccountId\` | No cambia: el movimiento de la cuenta se registra solo |

La ganancia solo se sabe al retirar, cuando dices cuánto tenías: es \`totalValue\` menos lo que seguía invertido, y su porcentaje es sobre eso mismo. No es una tasa anual.

En un retiro parcial, tu dinero y la ganancia se reparten en proporción entre lo que sale y lo que queda. Con $1500.00 invertidos que ya valen $1800.00 ganaste 20 %. Si retiras $600.00, $500.00 son tu dinero y $100.00, ganancia; siguen invertidos $1000.00. Así la ganancia del siguiente retiro no repite la de este.

El día de hoy es el de El Salvador. Pasados 3 meses desde que se registró, un movimiento no se puede eliminar; de una inversión, no se pueden cambiar su monto inicial ni su fecha, ni eliminarla. Agregar dinero y retirar se puede siempre.`,
  'upcoming-payments': `**Próximos pagos.** Junta en una sola lista todo lo que tienes que pagar pronto: cuotas, tarjetas, empeños y gastos fijos. Es solo una consulta: no guarda, registra ni cambia nada. Pide \`accessToken\`, y cada usuario ve solo lo suyo.

Para que un pago salga de la lista, regístralo en su módulo: \`type\` e \`id\` dicen en cuál. Los gastos fijos se registran solos al llegar su fecha.

El día de hoy es el de El Salvador.`,
  projections: `**Proyecciones.** Calcula cómo te iría en los próximos meses con lo que ya registraste. Son solo consultas: no guardan, registran ni cambian nada, y se calculan de nuevo cada vez. Todas las rutas piden \`accessToken\`, y cada usuario ve solo lo suyo.

| Qué quieres saber | Ruta |
| --- | --- |
| Cuánto tendrías disponible | \`GET /projections/balance\` |
| Cuánto tendrías en cuentas de ahorro y depósitos a plazo | \`GET /projections/savings\` |
| Cuánto tendrían tus inversiones, en un caso bajo, uno normal y uno alto | \`GET /projections/investments\` |
| Cuándo terminas de pagar tus deudas y cuánto pagarías en intereses | \`GET /projections/debts\` |
| Qué pasaría si ahorras más al mes o pagas extra a una deuda | \`GET /projections/what-if\` |

No sumes el balance con los ahorros y las inversiones: no resta los aportes que esas dos suponen. Las cuotas de tus deudas sí están en el balance, salvo las que tienen \`affectsBalance: false\`.

Son un aproximado: suponen que tus gastos e ingresos fijos siguen igual, que gastas, ahorras e inviertes como en los últimos meses y que pagas tus deudas a tiempo. El día de hoy es el de El Salvador.`,
  health:
    '**Estado del servicio.** Lo usan los balanceadores y el monitoreo, no las apps. Es público, no lleva versión en la ruta y no cuenta para el límite de peticiones.',
};

const describeApi = (
  requestsPerMinute: number,
): string => `Gestión de gastos e ingresos y proyecciones de ahorro e inversión.

## Cómo probarla aquí

1. Crea una cuenta en \`POST /api/v1/auth/register\`, o entra con \`POST /api/v1/auth/login\`.
2. Copia el \`accessToken\` de la respuesta.
3. Pulsa **Authorize**, pégalo sin la palabra \`Bearer\` y confirma.
4. Ya puedes usar las rutas con candado, como \`GET /api/v1/users/me\`.

## Formato de las respuestas

Toda respuesta JSON, exitosa o fallida, trae las mismas seis claves:

| Clave | Contenido |
| --- | --- |
| \`success\` | \`true\` si la petición salió bien |
| \`statusCode\` | El mismo código HTTP de la respuesta |
| \`message\` | Texto breve en inglés, útil para depurar |
| \`data\` | El resultado; \`null\` si hubo un error o no hay nada que devolver |
| \`meta\` | La posición de la página en las listas paginadas; \`null\` en lo demás |
| \`error\` | \`null\` si salió bien; si no, \`code\` y \`details\` |

## Listas paginadas

Las listas llegan por páginas, menos la de bancos, que llega completa. Con \`limit\` eliges cuántos elementos traer (20 si no lo envías, 100 como máximo), y \`meta\` dice cómo seguir:

| Clave | Contenido |
| --- | --- |
| \`limit\` | El máximo de elementos que se aplicó |
| \`nextCursor\` | Envíalo en \`cursor\` para pedir la página siguiente; \`null\` en la última |
| \`hasMore\` | \`true\` si hay más elementos |

En los resúmenes y las tablas de amortización, la lista va dentro de \`data\`, junto a los totales. Solo la lista se divide en páginas: los totales siempre suman todo.

Mantén los mismos filtros al pasar de página. El cursor no se arma ni se modifica a mano.

## Errores

Para decidir qué hacer, usa \`error.code\` y no \`message\`, que puede cambiar.

| HTTP | \`error.code\` | Qué significa |
| --- | --- | --- |
| 400 | \`VALIDATION_ERROR\` | Un campo falta, no es válido o no existe; mira \`error.details\` |
| 400 | \`INVALID_CURSOR\` | El \`cursor\` no es válido o es de otra lista; vuelve a la primera página |
| 400 | \`INVALID_CATEGORY\` | La categoría no existe, es de otro usuario o es de otro tipo que el movimiento |
| 400 | \`PAYMENT_EXCEEDS_LOAN\` | El pago es mayor que lo que se debía ese día |
| 400 | \`LOAN_BELOW_PAID\` | El préstamo quedaría en menos de lo ya pagado |
| 400 | \`INVALID_PAYMENT_DATE\` | La primera cuota es anterior a la fecha del préstamo, crédito, extrafinanciamiento o deuda con Hacienda |
| 400 | \`INTEREST_RATE_REQUIRED\` | La deuda con Hacienda no tiene amnistía fiscal y falta alguna de sus dos tasas de interés |
| 400 | \`INVALID_RATE_DATE\` | Las tasas nuevas deben empezar después de la fecha de la deuda con Hacienda |
| 400 | \`INTEREST_WITH_AMNESTY\` | La deuda con Hacienda tiene amnistía fiscal, así que no lleva tasa de interés |
| 400 | \`INTEREST_PERIOD_REQUIRED\` | Hay interés, pero no se indicó si es mensual o anual |
| 400 | \`INVALID_MOVEMENT_DATE\` | Un movimiento del préstamo es anterior a su fecha |
| 400 | \`INVALID_COUNTERPARTY\` | El préstamo necesita \`person\` o \`email\`, no los dos, y de otra persona |
| 400 | \`USER_NOT_FOUND\` | Nadie tiene una cuenta con ese correo |
| 400 | \`INVALID_PRINCIPAL_AMOUNT\` | Lo que va a capital pasa del pago, o no es un pago |
| 400 | \`LOAN_ALREADY_PAID\` | No se debía nada en esa fecha |
| 400 | \`INVALID_PAYMENT_METHOD\` | Todo \`paymentMethod\` necesita \`creditCardId\`, menos \`cash\`, que no lo lleva. Un ingreso fijo nunca lo lleva |
| 400 | \`INVALID_POINTS\` | Con \`points\` o \`miles\` hay que indicar cuántos en \`points\`, y con lo demás no se envía |
| 400 | \`AMOUNT_REQUIRED\` | El movimiento pasa de puntos o millas a dinero y no tiene \`amount\` |
| 400 | \`CREDIT_CARD_NOT_FOUND\` | La tarjeta indicada no existe o es de otro usuario |
| 400 | \`INVALID_CARD_INSURANCE\` | El seguro de la tarjeta necesita frecuencia y monto |
| 400 | \`INVALID_OVERDRAFT\` | El sobregiro lleva tasa o monto, no los dos |
| 400 | \`PAYMENT_AMOUNT_REQUIRED\` | Ese pago de la tarjeta necesita \`amount\` |
| 400 | \`REWARDS_EXCEEDED\` | Se gastaría más cashback, puntos o millas de la tarjeta de lo recibido |
| 400 | \`NOTHING_TO_PAY\` | No se debía nada en la tarjeta ese día |
| 400 | \`COUNTRY_NOT_FOUND\` | El país no está en \`GET /api/v1/countries\` |
| 400 | \`INVALID_REMITTANCE\` | Un gasto no lleva datos de remesa |
| 400 | \`BANK_NOT_FOUND\` | El banco no está en \`GET /api/v1/banks\` |
| 400 | \`INVALID_TERM\` | El plazo de un crédito pasa de 40 años, o el de un depósito, de 10 |
| 400 | \`INVALID_INSURANCE_AMOUNT\` | El seguro es toda la cuota o más |
| 400 | \`INVALID_PAYMENT_PARTS\` | Las partes de un pago suman más que su monto |
| 400 | \`PRINCIPAL_PAYMENT_NOT_ALLOWED\` | El banco no acepta pagos a capital ese día |
| 400 | \`PAYMENT_EXCEEDS_CREDIT\` | El pago es mayor que lo que falta del crédito o de la deuda con Hacienda |
| 400 | \`PAYMENT_BEFORE_CREDIT\` | Hay un pago anterior a la fecha del crédito o de la deuda con Hacienda |
| 400 | \`CREDIT_BELOW_PAID\` | El crédito o la deuda con Hacienda quedaría en menos de lo ya pagado |
| 400 | \`CREDIT_ALREADY_PAID\` | No se debía nada en esa fecha |
| 400 | \`INVALID_END_DATE\` | El gasto o ingreso fijo termina antes de empezar |
| 400 | \`INVALID_DUE_DATE\` | La fecha límite es anterior al empeño |
| 400 | \`DUE_DATE_PASSED\` | Para reabrir ese empeño hace falta una \`dueDate\` de hoy en adelante |
| 400 | \`INVALID_PAWN_PAYMENT_DATE\` | Un pago es anterior al empeño o posterior a su fecha límite |
| 400 | \`PAYMENT_COVERS_PAWN\` | Los pagos cubren todo lo que se debía: eso es recuperar el artículo |
| 400 | \`INVALID_CLOSING_DATE\` | El empeño no se puede cerrar en esa fecha |
| 400 | \`MOVEMENT_BEFORE_ACCOUNT\` | Un movimiento es anterior a la fecha de la cuenta |
| 400 | \`TARGET_DATE_PAST\` | La fecha de la meta de ahorro ya pasó |
| 400 | \`INSUFFICIENT_SAVINGS\` | La cuenta de ahorro quedaría con menos de cero algún día |
| 400 | \`SAVINGS_ACCOUNT_NOT_FOUND\` | La cuenta de ahorro de la que sale o a la que llega el dinero no existe, está cerrada o es de otro usuario |
| 400 | \`BANK_ACCOUNT_NOT_FOUND\` | La cuenta corriente o simplificada no existe, está cerrada o es de otro usuario |
| 400 | \`INSUFFICIENT_FUNDS\` | La cuenta corriente o simplificada quedaría con menos de cero algún día, o pasaría de su límite de sobregiro |
| 400 | \`OVERDRAFT_NOT_ALLOWED\` | Solo las cuentas corrientes pueden tener sobregiro |
| 400 | \`INVALID_BANK_ACCOUNT_PAYMENT\` | Una cuenta corriente o simplificada solo recibe ingresos en efectivo, y paga gastos en efectivo y lo que debes |
| 400 | \`TWO_ACCOUNTS\` | Enviaste \`savingsAccountId\` y \`bankAccountId\` a la vez |
| 400 | \`INVALID_SAVINGS_PAYMENT\` | Con ahorros solo se pagan gastos en efectivo y lo que debes |
| 400 | \`INVALID_WITHDRAWAL_DATE\` | El retiro es anterior al depósito a plazo o posterior a hoy |
| 400 | \`WITHDRAWN_AMOUNT_REQUIRED\` | El depósito a plazo se retiró antes de vencer: hay que indicar cuánto entregó el banco |
| 400 | \`INVALID_DEPOSIT_SOURCE\` | El depósito a plazo ya lo tenías o es una renovación: no sale de una cuenta |
| 400 | \`RENEWAL_TOO_LARGE\` | El depósito a plazo renovado, con sus intereses, pasa de 10 dígitos |
| 400 | \`INVALID_INVESTMENT_DATE\` | Un movimiento es anterior a la inversión o posterior a hoy |
| 400 | \`WITHDRAWAL_EXCEEDS_VALUE\` | Se retira más de lo que había en la inversión |
| 400 | \`INVALID_INVESTMENT_SOURCE\` | Ya tenías la inversión antes de usar la app: no sale de una cuenta |
| 400 | \`BAD_REQUEST\` | El cuerpo no es JSON válido |
| 401 | \`MISSING_CREDENTIALS\` | La ruta pide \`accessToken\` y no se envió |
| 401 | \`UNAUTHORIZED\` | Las credenciales o el token no son válidos, o el token venció |
| 404 | \`NOT_FOUND\` | La ruta no existe, o el elemento no existe o es de otro usuario |
| 409 | \`CONFLICT\` | Choca con un dato que ya existe |
| 409 | \`CARD_HAS_EXTRA_FINANCINGS\` | La tarjeta tiene extrafinanciamientos y no se puede eliminar |
| 409 | \`PAWN_CLOSED\` | El artículo ya se recuperó o se dio por perdido |
| 409 | \`PAWN_NOT_CLOSED\` | El artículo sigue empeñado: no hay nada que reabrir |
| 409 | \`PAWN_INCOME\` | El ingreso de un empeño solo cambia con su empeño |
| 409 | \`CLOSED_SAVINGS_ACCOUNT\` | No se puede crear una meta en una cuenta de ahorro cerrada |
| 409 | \`CLOSED_ACCOUNT_WITH_MONEY\` | Una cuenta de ahorro cerrada no puede tener dinero |
| 409 | \`PAYMENT_WITHDRAWAL\` | El movimiento de una cuenta de ahorro que viene de un gasto, un pago, un depósito a plazo o una inversión solo cambia con él |
| 409 | \`DEPOSIT_WITHDRAWN\` | El depósito a plazo ya se retiró |
| 409 | \`DEPOSIT_RENEWED\` | El depósito a plazo se renovó: primero hay que eliminar la renovación |
| 409 | \`DEPOSIT_NOT_WITHDRAWN\` | El depósito a plazo sigue en el banco: no hay retiro que deshacer |
| 409 | \`INVESTMENT_CLOSED\` | Ya se retiró toda la inversión en esa fecha |
| 409 | \`OPENING_CONTRIBUTION\` | Lo invertido al empezar se corrige en la inversión, no se elimina |
| 409 | \`RECORD_LOCKED\` | Se registró hace más de 3 meses y ya no se puede corregir ni eliminar |
| 413 | \`PAYLOAD_TOO_LARGE\` | El cuerpo o el archivo es demasiado grande |
| 415 | \`UNSUPPORTED_MEDIA_TYPE\` | El archivo no es de un tipo permitido |
| 429 | \`TOO_MANY_REQUESTS\` | Se superó el límite de peticiones |
| 500 | \`INTERNAL_SERVER_ERROR\` | Falla del servidor; no revela detalles |
| 503 | \`SERVICE_UNAVAILABLE\` | La API no puede atender, por ejemplo sin base de datos |

## Límite de peticiones

Cada cliente (IP) puede hacer ${String(requestsPerMinute)} peticiones por minuto a cada ruta, salvo que la ruta indique otro límite. Los encabezados \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` y \`X-RateLimit-Reset\` dicen cuántas quedan y en cuántos segundos se reinicia.`;

export function createOpenApiDocument(
  app: INestApplication,
  { requestsPerMinute }: { requestsPerMinute: number },
): OpenAPIObject {
  const builder = new DocumentBuilder()
    .setTitle('Save Cash API')
    .setDescription(describeApi(requestsPerMinute))
    .setVersion('1')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description:
        'El `accessToken` que devuelven `register`, `login` y `refresh`. Pégalo sin la palabra `Bearer`.',
    });
  for (const [name, description] of Object.entries(TAGS)) {
    builder.addTag(name, description);
  }
  return documentEnvelope(SwaggerModule.createDocument(app, builder.build()));
}
