# Design

## Context

Motivación y alcance: `proposal.md`; requisitos: `specs/`. El contrato HTTP está en `docs/api/openapi.yaml`, la arquitectura en `docs/arquitectura.md` (§4, §5.6, §5.7, §7; D-3, D-6, D-8) y la tabla en `docs/modelo-de-datos.md` §3.4.

Estado actual que condiciona el cambio:

- `packages/shared` solo exporta `./contracts` (`dist` CommonJS para la API, `src` para Vite); `src/kernel` está vacío y el paquete no tiene ejecutor de tests: los contratos se prueban desde `apps/api` y `apps/web`.
- El puerto `Clock` ya existe en `application/shared/clock.ts`, con el adaptador `SystemClock`, pero `CLOCK` y `PrismaService` los provee `AuthModule` sin exportarlos.
- ESLint prohíbe en `domain/` y `application/` `@nestjs/*`, `@prisma/client`, `zod` y `@diario/shared/contracts`. `@diario/shared/kernel` no coincide con ningún patrón: ya está permitido.
- `AllExceptionsFilter` registra `exception.stack`, que incluye el mensaje.

Lo marcado como "comprobado" se probó al redactar este diseño con las versiones instaladas (NestJS 11, zod 4.6.7, Prisma 6.19.3) y un PostgreSQL desechable.

## Goals / Non-Goals

**Goals:**

- Que una escritura futura quede sujeta a `X-Client-Date` sin hacer nada, como ya pasa con la sesión.
- Que las reglas del texto de un objetivo vivan en el dominio, para que E2-1 las reutilice al crear objetivos desde el Diario.
- Un solo punto que sustituir cuando lleguen los contadores reales.

**Non-Goals:**

- `addMonths`, `Period` y un esquema zod de fecha: llegan con quien los usa (E6-1, E2-1).
- `UnitOfWork`: cada operación es una sola sentencia SQL, ya atómica. Llega con E2-1.

## Decisiones confirmadas

Las fuentes no fijaban estos puntos. La propietaria los decidió el 2026-12-30; coinciden con lo que ya recogían specs y tareas.

1. **`description` y `measurement` vacíos o de solo espacios en blanco** se guardan y se devuelven como `null`, como `outcome` y `evidence` en la tarea, para que "sin descripción" tenga un único valor.
2. **Un objetivo archivado se puede editar** y sigue archivado (RF-28 no distingue).

## Decisions

### 1. `CalendarDate`: clase inmutable y aritmética propia

`packages/shared/src/kernel/calendar-date.ts`, reexportada por `kernel/index.ts`. Constructor privado y:

- `CalendarDate.fromIso(text)`: lanza `InvalidCalendarDateError` (sin el valor recibido en el mensaje) si el texto no es una fecha real. El nombre es el que ya usa `modelo-de-datos.md` §4.
- `compareTo(other)`, `equals(other)`, `daysSince(other)`, `toString()` y `toJSON()`.

Valida el día del mes y cuenta días con aritmética entera, sin `Date`: no depende de la zona ni de la conversión de los años 0 a 99 que hace `Date.UTC`. El año 0000 se rechaza porque el tipo `date` de PostgreSQL no lo tiene. Alternativa: una cadena con tipo marcado y funciones sueltas; se descarta porque §5.3 pide un _value object_.

Los tests van en `apps/api/test/shared/calendar-date.spec.ts` (proyecto `unit` de Jest, como pide §9), más una importación desde la web en `shared-package.test.ts`. Alternativa: añadir Jest o Vitest a `packages/shared`; se aplaza, porque sería otra herramienta que mantener para un fichero.

### 2. Punto de entrada `@diario/shared/kernel`

`exports` gana `"./kernel"` con `require` a `dist/kernel/index.js` y `default` a `src/kernel/index.ts`, y `typesVersions` gana `kernel`, que necesita la resolución `node10` de la API. `tsconfig.build.json` ya compila todo `src/`.

En ESLint no cambia nada para las capas de la API; `layer-boundaries.spec.ts` fija que `kernel` se acepta en las cuatro. Se añade un bloque para `packages/shared/src/kernel/**` que rechaza todo import que no sea relativo y cualquiera de `contracts` (§4). `check-image.sh` comprueba además que la imagen carga `@diario/shared/kernel`.

### 3. `ClientDateInterceptor` global, con exclusión explícita

Se registra como `APP_INTERCEPTOR` en `AppModule`. En los métodos distintos de `GET`, `HEAD` y `OPTIONS` lee la cabecera, la convierte con `CalendarDate.fromIso`, exige `Math.abs(clientDate.daysSince(serverToday)) <= 1` y guarda la fecha en la petición. `@SkipClientDate()` marca `AuthController` como excluido. `@ClientDate()` entrega la `CalendarDate` al controlador y lanza un error interno si el interceptor no actuó.

- `serverToday` es `CalendarDate.fromIso(clock.now().toISOString().slice(0, 10))`: la conversión de §4 del modelo, siempre en UTC.
- Una cabecera repetida llega unida por comas y falla por formato.
- El error es `ClientDateInvalidException`, una `BadRequestException` propia que el filtro distingue de `VALIDATION_FAILED`. Su mensaje es el del ejemplo de `openapi.yaml`, sin el valor recibido.

Alternativa: `@UseInterceptors` en cada controlador; se descarta porque olvidarlo sería silencioso. Un test recorre las rutas registradas y comprueba que toda escritura fuera de `/api/auth` rechaza la petición sin cabecera.

`CreateObjective` y `UpdateObjective` no reciben `today`: ninguna de sus reglas depende de él (§5.1). El contrato exige la cabecera igualmente, y el interceptor la valida.

### 4. Orden de las comprobaciones

Orden real: `requireJsonContentType` → body parser → sesión → `SessionGuard` → `ClientDateInterceptor` → pipes → controlador. Nest ejecuta guards, interceptores y pipes en ese orden (comprobado). Por tanto:

`415`/`413`/JSON mal formado/ruta mal codificada → `401` → `CLIENT_DATE_INVALID` → `VALIDATION_FAILED` → `404`

El `401` precede a todo lo que valida la aplicación, pero **no** a los rechazos de transporte. La propietaria ya lo confirmó en `add-session-guard-expiry-isolation` ("Decisiones confirmadas"), porque no devuelven datos; este change no lo altera. Cambiarlo obligaría a montar la sesión antes del body parser y a comprobarla en un middleware.

La codificación inválida de la ruta (`%ZZ`) la rechaza el router de Express al emparejar, antes del guard. Se acepta como un rechazo de transporte más.

Ningún error repite la entrada, salvo el nombre de una propiedad no reconocida, en `details[].path`: el filtro usa mensajes fijos para toda `HttpException` que no sea propia. El error de JSON cita un trozo del cuerpo y Nest lo convierte en un `BadRequestException` corriente, así que un middleware montado tras el body parser lo sustituye antes por `InvalidJsonBodyException`. El de la ruta solo se distingue por el texto fijo de Express (`Failed to decode param`), que fija un test.

### 5. Reglas del texto: forma en el contrato, normalización en el dominio

- **Contratos** (`contracts/objectives.ts`): `CreateObjectiveRequestSchema`, `UpdateObjectiveRequestSchema`, `ObjectiveIdParamSchema` y `ObjectiveSchema`, todos `strictObject`. Los textos se recortan (`trim()`) antes de medirlos; el de edición exige al menos un campo.
- **Dominio** (`domain/objective/objective.ts`): tipo `Objective` y funciones que normalizan los datos de alta y de edición: recortan, convierten en `null` los textos opcionales vacíos, distinguen "ausente" de `null` y lanzan `InvalidObjectiveError` (con el campo) si el título queda en blanco o no hay ningún cambio. `mapApplicationError` lo traduce a `400 VALIDATION_FAILED`; por HTTP no debería alcanzarse, porque el contrato lo detecta antes.

El recorte se repite a propósito: es idempotente, el contrato lo necesita para medir y el dominio no debe fiarse de quien lo llame. La conversión a `null` vive solo en el dominio (§7: el paquete compartido no lleva reglas de escritura). Que no haya cambios se comprueba también en el dominio porque Prisma genera un `UPDATE` sin columnas y PostgreSQL lo rechaza (comprobado).

**Longitudes.** `z.string().max(n)` cuenta puntos de código en zod 4.6.7 (comprobado: acepta 200 emojis y rechaza 201), igual que `varchar(n)` en PostgreSQL. No hace falta una medida propia, pero un test con emojis en el límite lo fija, porque depende de la versión de zod. El contrato limita la longitud sin aclarar si es antes o después de recortar: se mide después, que es lo que se guarda, y `openapi.yaml` lo precisa.

**Caracteres imposibles.** Sin filtro, NUL provoca `22021` en PostgreSQL y un sustituto suelto, un error de Prisma; ambos acabarían en `500` (comprobado). El contrato los rechaza. No se prohíben los demás caracteres de control, tampoco un salto de línea dentro del título: el contrato no los excluye.

**Identificador.** Un `id` que no es UUID responde `400`: el contrato declara `format: uuid` y reserva `VALIDATION_FAILED` para la ruta. No contradice D-8, porque no revela nada de ningún registro. Se usa `z.guid()` y no `z.uuid()`, que rechaza UUID con versión o variante no estándar que PostgreSQL sí admite (comprobado). El pipe recibe el objeto de parámetros completo, para que el detalle lleve `path` `id`.

### 6. Repositorio y `404`

Puerto `ObjectiveRepository` en el dominio: `create(userId, data)` y `update(userId, id, changes)`, que devuelve `null` si no encuentra la fila. El adaptador actualiza con `updateManyAndReturn({ where: { id, userId }, data })`: un único `UPDATE … WHERE id = $ AND user_id = $ RETURNING …` (comprobado), sin lectura previa ni carrera. Prisma ignora los campos `undefined` y escribe los `null`. Alternativa: `update` con la clave compuesta; es equivalente, pero señala la ausencia con una excepción (`P2025`).

`UpdateObjective` convierte `null` en `ResourceNotFoundError` (`application/shared/errors.ts`, reutilizable), con un mensaje fijo: ajeno e inexistente son idénticos.

### 7. Contadores a cero en un solo punto

El repositorio devuelve `ObjectiveWithCounts`. Los contadores salen de **un único método privado** de `PrismaObjectiveRepository`, `countsFor(userId, objectiveId)`, que hoy devuelve tres ceros: es el valor real, porque no se pueden guardar tareas. Ni el dominio, ni los casos de uso, ni el controlador contienen ceros.

**E5-1.3 debe sustituir ese método por el cálculo real, también en la respuesta de `PATCH`**, no solo en la lista. Hasta entonces, y desde que E4-1.1 cree `task` y siembre tareas, `PATCH` devolvería ceros para objetivos con tareas; no hay interfaz que lo muestre, porque E5-1.5 depende de E5-1.3. Lo recuerdan un comentario en el código y una nota en el ticket E5-1.3.

### 8. Cableado

- `PersistenceModule` (`@Global`, §5.2) provee `PrismaService`, que sale de `AuthModule`, y `OBJECTIVE_REPOSITORY`. Un segundo proveedor de `PrismaService` abriría otro grupo de conexiones.
- `ClockModule` (`@Global`) provee `CLOCK`; `SystemClock` pasa a `infrastructure/clock/`. Los tests siguen sustituyendo `CLOCK` en `createTestApp`.
- `ObjectivesModule` construye los casos de uso con `useFactory`.
- `ZodValidationPipe` pasa de `interface/auth/` a `interface/validation/`, porque deja de ser solo del login.

### 9. Registro de errores sin contenido

El mensaje de un error de PostgreSQL puede traer la fila rechazada (`Failing row contains …`) y el de validación de Prisma, los argumentos; el change de E5-1.1 ya dejó escrito que E5-1.2 no debía registrarlos. `AllExceptionsFilter` reconoce los errores de Prisma por el nombre (`PrismaClient…`), sin importar `@prisma/client`, y registra solo nombre, código y las líneas de la traza que indican posición (`at …`). El resto de errores se registra como hasta ahora.

### 10. Tests

| Nivel       | Fichero (`apps/api/`)                                                                                         | Qué cubre                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Unitario    | `test/shared/calendar-date.spec.ts`, `src/domain/objective/*.spec.ts`, `src/application/objectives/*.spec.ts` | Fecha, normalización, casos de uso con repositorio en memoria                                    |
| Unitario    | `src/interface/objectives/objective-contracts.spec.ts`, `src/interface/client-date/*.spec.ts`                 | Esquemas, interceptor y decoradores                                                              |
| Contrato    | `test/client-date.e2e-spec.ts`, `test/objectives.e2e-spec.ts`                                                 | Orden de comprobaciones, estados, `Location`, cuerpos y cobertura de rutas, con reloj controlado |
| Integración | `test/integration/objective-repository.int-spec.ts`, `test/integration/isolation/objectives.int-spec.ts`      | SQL real, límites con emojis, nada guardado tras un `400`, aislamiento                           |

`expectUnchanged` compara respuestas HTTP de la dueña, y todavía no hay ninguna lectura de objetivos. El test de aislamiento compara la fila completa leída con Prisma y aplica `expectNotFound` a la respuesta; E5-1.3 lo ampliará con `expectUnchanged` sobre `GET /api/objectives`.

### OWASP Top 10 (ADR-0002)

| Categoría | Aplicación en este change                                                                                                                          |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A01       | `userId` solo de la sesión y obligatorio en el puerto; filtro `(id, user_id)` en la propia sentencia; `404` idéntico; `401` y aislamiento con test |
| A02       | No aplica: sin secretos ni criptografía nuevos                                                                                                     |
| A03       | Solo el cliente de Prisma, parametrizado; textos guardados tal cual y devueltos como JSON; el escape al mostrarlos corresponde a React             |
| A04       | Esquemas estrictos (sin asignación masiva de `userId` o `archived`), longitudes acotadas, cuerpo de 100 kB, margen de ±1 día en la fecha           |
| A05       | Errores sin trazas ni valores recibidos; ningún carácter de entrada provoca `500`                                                                  |
| A06, A08  | Sin dependencias nuevas                                                                                                                            |
| A07       | Sin cambios en la sesión; el guard sigue siendo global                                                                                             |
| A09       | El registro no guarda textos de la usuaria. Un `400` o un `404` no se registran (logging ligero del ADR)                                           |
| A10       | No aplica: no hay peticiones salientes                                                                                                             |

CSRF: se mantiene lo de §5.7. La cabecera propia añade una barrera, pero no se cuenta con ella como control.

## Risks / Trade-offs

- [Entre E4-1.1 y E5-1.3, `PATCH` devuelve contadores a cero aunque haya tareas] → sin interfaz que lo muestre; nota en E5-1.3 (decisión 7).
- [Una actualización de zod podría cambiar cómo mide `max()`] → tests con emojis en el límite.
- [Un título de caracteres invisibles que no son espacios (p. ej. U+200B) se acepta] → límite conocido; no daña nada y el contrato solo exige "no en blanco".
- [`Location` apunta a una ruta sin `GET`] → lo fija el contrato; sirve como identificador para `PATCH`.
- [Con el reloj del cliente mal puesto, todas las escrituras fallan] → es lo que decide D-3; el mensaje para la usuaria es de E5-1.4.
- [Mover `CLOCK`, `PrismaService`, `SystemClock` y `ZodValidationPipe` toca el login] → tarea propia, sin cambio de comportamiento, con los tests actuales en verde antes de seguir.

## Migration Plan

Sin migraciones ni configuración nueva. La web actual solo escribe en `/api/auth`, que queda excluido, así que las versiones se pueden desplegar en cualquier orden. Para volver atrás basta con desplegar la imagen anterior; los objetivos creados siguen siendo válidos.
