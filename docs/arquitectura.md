# Arquitectura del Diario de trabajo (MVP)

> **Estado:** Aceptada · **Fecha:** 2026-11-23
> **Base:** [PRD del MVP](./prd/mvp.md), [ADR-0001 — Stack tecnológico](./adr/0001-stack-tecnologico.md), [ADR-0002 — Prácticas de ingeniería](./adr/0002-practicas-de-ingenieria.md), [modelo de dominio](./modelo/dominio.md), [interfaz](./modelo/interfaz.md) e [informe de referencia](./modelo/informe.md).
> **Qué hay aquí:** la arquitectura del sistema, sus componentes principales, cómo se reparten las reglas del PRD entre ellos y cómo se despliega. El stack ya está decidido en ADR-0001 y no se vuelve a discutir; lo que este documento añade y no está en los ADR se recoge en la sección 11 (decisiones D-1 a D-8, revisadas y aprobadas).
> **Qué no hay aquí:** el modelo de datos detallado (columnas, tipos, migraciones), que está en [modelo-de-datos.md](./modelo-de-datos.md), ni la especificación completa de la API (cuerpos, códigos de error por endpoint), que está en [api/openapi.yaml](./api/openapi.yaml). Aquí solo aparecen al nivel necesario para entender los componentes.

---

## 1. Resumen

El Diario de trabajo es una aplicación web de **una sola usuaria** con tres piezas desplegables:

1. **`web`** — SPA en React + Vite, servida como estáticos por nginx, que además hace de _proxy_ inverso de `/api` hacia el backend. Navegador y API comparten origen.
2. **`api`** — API REST en NestJS organizada en **Clean Architecture** (dominio → aplicación → infraestructura/interfaz). Toda la lógica de las reglas del PRD (fusión, protección por fecha, recálculo, ID atómico, informe determinista) vive en el dominio y en los casos de uso, sin depender de Nest ni de Prisma.
3. **`postgres`** — PostgreSQL, que guarda tanto los datos del diario como las sesiones (`connect-pg-simple`).

Además hay un paquete compartido **`packages/shared`**, que usan los dos lados, con dos submódulos: **`kernel`**, TypeScript puro (`CalendarDate`, `Period` y sus utilidades, `TaskStatus`), y **`contracts`**, los esquemas zod y tipos de los DTO.

Los principios que guían el diseño, por orden de importancia:

| Principio                                | De dónde viene                   | Consecuencia arquitectónica                                                                                                           |
| ---------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Integridad de datos por cualquier camino | RNF-6, RNF-5, RF-10…RF-15, RF-24 | Las reglas viven en el **dominio del backend** y cada caso de uso es **una transacción**; el frontend nunca es la fuente de la verdad |
| Informe verificable byte a byte          | RF-39, P-2                       | El informe y su Markdown se generan con **funciones puras** del dominio, con orden total fijado y sin reloj ni aleatoriedad           |
| Privacidad y aislamiento                 | RF-2, RF-3, RNF-7, OWASP A01     | `userId` sale **solo de la sesión** y es parámetro obligatorio de cada puerto de repositorio                                          |
| Fechas de calendario sin hora            | RNF-4                            | Un _value object_ `CalendarDate` (`AAAA-MM-DD`) en todo el sistema; columnas `date` en PostgreSQL; nunca `Date` de JavaScript         |
| Testeable sin infraestructura            | ADR-0002, TDD                    | Dominio y casos de uso se prueban con dobles en memoria de los puertos                                                                |
| Simplicidad proporcionada a una usuaria  | RNF-3 (300 entradas, 600 tareas) | Sin colas, cachés ni servicios extra; el informe se calcula en memoria por petición                                                   |

---

## 2. Vista de contexto

```mermaid
flowchart LR
    owner(["👤 Propietaria<br/>(única usuaria)"])
    reviewer(["👤 Revisor externo<br/>(credenciales de prueba)"])

    subgraph system["Diario de trabajo"]
        web["web<br/>SPA React servida por nginx"]
        api["api<br/>NestJS · REST /api"]
        db[("PostgreSQL<br/>datos + sesiones")]
    end

    owner -- "HTTPS · navegador" --> web
    reviewer -- "HTTPS · navegador<br/>o docker compose local" --> web
    web -- "/api (mismo origen)" --> api
    api -- "Prisma · SQL" --> db
```

No hay sistemas externos: ni proveedores de identidad, ni integraciones, ni telemetría de terceros (alcance §4.2, RNF-7). Las evidencias de una tarea son texto y enlaces que solo pinta el navegador; el servidor nunca los visita (OWASP A10).

---

## 3. Vista de contenedores

```mermaid
flowchart TB
    subgraph browser["Navegador"]
        spa["SPA React<br/>• vistas Diario/Tareas/Objetivos/Informe<br/>• estado de servidor (TanStack Query)<br/>• cálculo del periodo y de 'hoy' local<br/>• descarga .md y generación de PDF"]
    end

    subgraph webc["Contenedor web (nginx)"]
        static["Estáticos de Vite<br/>(index.html, JS, CSS)"]
        proxy["proxy_pass /api → api:3000"]
    end

    subgraph apic["Contenedor api (Node.js)"]
        nest["NestJS<br/>interfaz → aplicación → dominio<br/>infraestructura (Prisma, sesión)"]
    end

    subgraph dbc["PostgreSQL"]
        appdb[("tablas del diario")]
        sess[("tabla session<br/>connect-pg-simple")]
    end

    spa -- "GET estáticos" --> static
    spa -- "fetch JSON · cookie de sesión" --> proxy
    proxy --> nest
    nest -- "transacciones" --> appdb
    nest -- "lectura/escritura de sesión" --> sess
```

| Contenedor | Tecnología                        | Responsabilidad                                                                                            | Estado     |
| ---------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------- |
| `web`      | React + Vite, servido por nginx   | Presentación, interacción, estado de servidor en caché, cálculo del periodo, portapapeles, descargas y PDF | Sin estado |
| `api`      | NestJS sobre Node.js (TypeScript) | Autenticación, autorización, reglas de dominio, transacciones, generación del informe y su Markdown        | Sin estado |
| `postgres` | PostgreSQL                        | Persistencia del diario, secuencias de ID por usuaria y sesiones                                           | Con estado |

Que nginx sirva la SPA y haga de _proxy_ de `/api` da **un único origen**: la cookie de sesión puede ser `SameSite=Strict`, no hace falta habilitar CORS (A05) y el mismo esquema funciona en `docker compose` y en Kubernetes.

---

## 4. Estructura del monorepo

```text
/
├── apps/
│   ├── api/                      # NestJS (Jest + supertest)
│   │   ├── src/
│   │   │   ├── domain/           # entidades, value objects, reglas, puertos, errores
│   │   │   ├── application/      # casos de uso (uno por operación)
│   │   │   ├── infrastructure/   # Prisma, repositorios, sesión, hashing, reloj
│   │   │   ├── interface/        # controllers, guards, pipes, filtros de error
│   │   │   └── main.ts
│   │   ├── prisma/               # schema.prisma, migraciones, seed idempotente
│   │   └── test/                 # tests de integración/contrato (supertest + PostgreSQL real)
│   └── web/                      # React + Vite (Vitest + Testing Library)
│       ├── src/
│       │   ├── app/              # shell, rutas, proveedores, cabecera, sesión
│       │   ├── features/         # diary/, tasks/, objectives/, report/
│       │   ├── shared/           # componentes comunes (toasts, confirmación en línea, carga)
│       │   └── api/              # cliente HTTP y hooks de TanStack Query
│       └── nginx.conf
├── packages/
│   └── shared/
│       └── src/
│           ├── kernel/           # puro: CalendarDate, Period, computePeriod, TaskStatus
│           └── contracts/        # esquemas zod de los DTO y tipos inferidos
├── e2e/                          # Playwright (flujo principal y RNF de interfaz)
├── deploy/
│   ├── compose/                  # docker-compose.yml (local y revisor)
│   └── k8s/                      # manifiestos para DOKS
└── .github/workflows/            # CI: lint, tests, audit, build y push de imágenes
```

Una regla de ESLint de límites de importación (p. ej. `eslint-plugin-boundaries` o `no-restricted-imports`) fija qué se puede importar. Refuerza lo que exige ADR-0002 (nada de `@nestjs/*` ni `@prisma/client` en dominio y aplicación) y añade los límites de `packages/shared`:

- `apps/api/src/domain/`: solo su propio código y `packages/shared/kernel`.
- `apps/api/src/application/`: su propio código, `domain/` y `packages/shared/kernel`.
- `apps/api/src/infrastructure/`: puede importar `packages/shared/kernel`, pero no `contracts`.
- `apps/api/src/interface/`: puede importar `kernel` y `contracts`; es la única capa de `api` que conoce los DTO.
- `packages/shared/src/kernel/`: solo su propio código; ninguna dependencia externa (ni zod ni frameworks) y nada de `contracts/`.
- `packages/shared/src/contracts/`: puede importar `kernel/`, nunca al revés.

En consecuencia, `domain/` y `application/` no pueden importar `@nestjs/*`, `@prisma/client`, `zod`, `packages/shared/contracts` ni las capas exteriores. `kernel` y `contracts` se publican como puntos de entrada separados (`exports` de `package.json`), sin un índice raíz que los reexporte juntos.

---

## 5. Backend (`apps/api`)

### 5.1 Capas y dependencias

```mermaid
flowchart TB
    subgraph interface["interface (NestJS)"]
        ctrl["Controllers<br/>auth · entries · tasks · objectives · skills · summary · reports"]
        guard["SessionGuard"]
        pipe["ZodValidationPipe · ClientDateInterceptor"]
        filter["DomainErrorFilter<br/>(error de dominio → HTTP)"]
    end

    subgraph application["application (TS puro)"]
        uc["Casos de uso<br/>SaveDailyEntry · UpdateEntry · DeleteEntry<br/>UpdateTask · DeleteTask<br/>Create/Update/Archive/Restore/DeleteObjective<br/>SuggestSkills · GetSummary · GeneratePeriodReport<br/>Login · Logout<br/>LoginAttemptLimiter (login)"]
    end

    subgraph domain["domain (TS puro)"]
        ent["Entidades y VO<br/>Entry · EntryItem · Task · Objective · Skill<br/>TaskCode"]
        rules["Servicios de dominio<br/>EntryMerger (fusión · reemplazo · marcas changedFields)<br/>TaskStateProjector (estado y datos de la tarea)<br/>SkillNormalizer · ReportBuilder · MarkdownRenderer"]
        ports["Puertos<br/>EntryRepository · TaskRepository · ObjectiveRepository<br/>SkillRepository · TaskCodeSequence · UnitOfWork<br/>PasswordHasher · UserRepository"]
    end

    subgraph infrastructure["infrastructure"]
        prisma["Prisma*Repository<br/>PrismaUnitOfWork · PrismaTaskCodeSequence"]
        sess["express-session + connect-pg-simple"]
        hash["Argon2PasswordHasher"]
    end

    subgraph sharedpkg["packages/shared"]
        contracts["contracts<br/>esquemas zod · tipos de los DTO"]
        kernel["kernel (TS puro)<br/>CalendarDate · Period · TaskStatus"]
    end

    ctrl --> uc
    guard --> ctrl
    uc --> ent
    uc --> rules
    uc --> ports
    rules --> ent
    prisma -. implementa .-> ports
    hash -. implementa .-> ports
    prisma --> db[("PostgreSQL")]
    sess --> db
    interface -. importa .-> contracts
    contracts -. importa .-> kernel
    interface -. importa .-> kernel
    application -. importa .-> kernel
    domain -. importa .-> kernel
    infrastructure -. importa .-> kernel
```

- **domain**: entidades, _value objects_, servicios de dominio y puertos. No conoce HTTP, SQL ni Nest. Su única dependencia fuera de la capa es `packages/shared/kernel`.
- **application**: un caso de uso por operación del producto. Recibe siempre un `userId` y, cuando la regla depende de "hoy", una `CalendarDate` explícita. Abre la transacción a través del puerto `UnitOfWork`. Define sus propios tipos de entrada y salida (p. ej. `SaveDailyEntryCommand`, `PeriodReport`); no conoce los DTO.
- **infrastructure**: adaptadores de Prisma que implementan los puertos; es la única capa que conoce el esquema de base de datos.
- **interface**: controladores finos que validan la entrada, extraen `userId` de la sesión, convierten el DTO al tipo de entrada del caso de uso, lo llaman y traducen el resultado (a DTO) o el error de dominio a HTTP.
- **Cableado**: cada módulo Nest declara `{ provide: TASK_REPOSITORY, useClass: PrismaTaskRepository }` y construye los casos de uso con `useFactory`, de modo que los casos de uso no llevan decoradores de Nest.

### 5.2 Módulos

| Módulo Nest                  | Casos de uso                                                                                                      | Requisitos                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `AuthModule`                 | `Login`, `Logout`, `GetCurrentUser`                                                                               | RF-1, RF-2, OWASP A02/A07       |
| `EntriesModule`              | `ListEntries`, `SaveDailyEntry`, `UpdateEntry`, `DeleteEntry`                                                     | RF-7…RF-12, RF-14, RF-16, RF-18 |
| `TasksModule`                | `ListTasks`, `GetTaskTimeline`, `UpdateTask`, `DeleteTask`, (`SearchTasks` S2)                                    | RF-15, RF-20…RF-26              |
| `ObjectivesModule`           | `ListObjectives`, `CreateObjective`, `UpdateObjective`, `ArchiveObjective`, `RestoreObjective`, `DeleteObjective` | RF-27…RF-31                     |
| `SkillsModule`               | `SuggestSkills` (y la normalización que usan entradas y tareas)                                                   | RF-13                           |
| `SummaryModule`              | `GetSummary`                                                                                                      | RF-4                            |
| `ReportsModule`              | `GeneratePeriodReport`                                                                                            | RF-32…RF-39                     |
| `PersistenceModule` (global) | `PrismaService`, `PrismaUnitOfWork`, repositorios                                                                 | —                               |
| `ClockModule` (global)       | `CLOCK` (`SystemClock`)                                                                                           | RNF-4                           |

### 5.3 Componentes clave del dominio

**`CalendarDate`** — _value object_ inmutable sobre una cadena `AAAA-MM-DD`, con comparación, `addMonths` con recorte al último día del mes (RF-32) y validación. Nunca se construye a partir de un `Date` con hora. Se define solo en `packages/shared/kernel`, porque el frontend lo usa para calcular el periodo y "hoy"; el dominio lo importa de ahí, igual que `Period` y `TaskStatus`.

**`TaskCode` y `TaskCodeSequence`** (RF-15) — `TaskCode` formatea `T-001`, `T-002`… (con tres cifras mínimo, sin límite superior). El puerto `TaskCodeSequence.next(userId)` devuelve el siguiente número. Su adaptador mantiene una fila por usuaria en `task_code_sequence(user_id, last_number)` y la incrementa dentro de la misma transacción que crea la tarea:

```sql
UPDATE task_code_sequence SET last_number = last_number + 1
WHERE user_id = $1 RETURNING last_number;
```

El bloqueo de fila serializa dos creaciones simultáneas; como el contador nunca baja, un ID eliminado no se reutiliza. Además, la restricción `UNIQUE (user_id, number)` en `task` garantiza que nunca se guarden dos tareas con el mismo ID aunque fallara la lógica; si salta, el caso de uso reintenta la transacción un número acotado de veces (RNF-5).

**`EntryMerger`** (RF-10, RF-11, RF-12, RF-14) — servicio puro y **único componente que calcula las marcas `changedFields`**. Recibe la entrada existente (o ninguna), los elementos del formulario ya normalizados por `SkillNormalizer` y los valores que tenían las tareas **antes de aplicar ningún elemento**; rechaza tareas repetidas en el formulario (`DuplicateTaskInEntryError`). Tiene dos operaciones:

| Operación                                      | Nota                                                                        | Estado del elemento | Orden                                          | Marcas                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------- | ------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `merge` — fusión (`PUT`, `SaveDailyEntry`)     | Concatena con una línea en blanco; si una está vacía, queda la otra (RF-10) | El nuevo            | El de guardado; las tareas nuevas van al final | Anterior **O** nueva, en cada dato. Los elementos no enviados no cambian                                                      |
| `replace` — reemplazo (`PATCH`, `UpdateEntry`) | Sustituye la anterior                                                       | El nuevo            | El del formulario                              | Elemento conservado: mantiene las suyas y suma las nuevas. Añadido: las nuevas. Quitado: las pierde. Conservado = misma tarea |

- Una marca nueva indica que el valor enviado difiere del que tenía la tarea (RF-12), **aunque la protección impida después aplicarlo**. Un dato ausente no se compara ni se marca. Una tarea recién creada se compara con sus valores vacíos: sin objetivo, competencias, resultado ni evidencias, y sin marca de logro.
- Las competencias se comparan **como conjunto, por `name_key`**: cambiar solo el orden no cuenta como cambio y tampoco se aplica a la tarea (decisión de la propietaria, 2026-11-30).
- Cada elemento guarda el estado elegido y sus marcas, sin los valores (decisión DM-1 de [modelo-de-datos.md](./modelo-de-datos.md)); el valor vigente vive solo en la tarea.
- `replace` indica además qué elementos se han quitado y, en cada conservado, si su estado difiere del que tenía guardado.

**`TaskStateProjector`** (RF-12, RF-14, RF-24) — decide qué pasa de los elementos a la tarea, por fecha de entrada y nunca por orden de guardado. No calcula marcas: solo lee las de las entradas posteriores. **No reproyecta el estado desde el historial**: parte del estado vigente de la tarea, que puede venir de la pestaña Tareas, y solo lo cambia en los casos siguientes. Estas reglas son las de [ADR-0003](./adr/0003-estado-de-tarea-sin-reproyeccion.md) (Aceptada), que corrige D-4:

- **Al guardar o editar — estado y fecha de finalización**: el estado del elemento se aplica solo si ninguna entrada con fecha posterior menciona la tarea; si es `Completada`, la fecha de finalización es la de la entrada; si no, se borra (RF-12). Un elemento **conservado** en una edición exige además que su estado difiera del que tenía guardado: corregir solo la nota no pisa un cambio hecho en Tareas (decisión de la propietaria, 2026-11-30). La fusión (`PUT`) no lleva esta condición.
- **Al guardar o editar — cada dato de detalle**: un valor que difiere del de la tarea se aplica solo si ninguna entrada con fecha posterior tiene ese dato en `changedFields`.
- **Al eliminar una entrada o quitar un elemento**: solo se recalcula si era la mención más reciente de la tarea **y** queda alguna otra; el estado pasa a ser el de la mención restante más reciente y la fecha de finalización, la de esa entrada si es `Completada`, o ninguna si no lo es. En cualquier otro caso, el estado y la fecha de finalización no cambian. Los datos de detalle no se tocan nunca (RF-14).
- **Cambios desde Tareas** (RF-23): no crean elementos; `UpdateTask` fija o borra la fecha de finalización. Rellenar una fecha anterior a otra mención, o eliminar una mención antigua, nunca revierte el estado ni la fecha de finalización fijados así. Sí los cambian guardar un elemento sin menciones posteriores (RF-12) y eliminar la mención más reciente cuando queda otra (RF-14).
- Invariante comprobada en la entidad `Task`: `completedOn !== null ⇔ status === 'Completada'` (RF-24). Cualquier camino que la incumpla lanza un error de dominio antes de persistir.

**`SkillNormalizer`** (RF-13) — compara sin distinguir mayúsculas (y recortando espacios), reutiliza la grafía ya existente de la usuaria y elimina duplicados dentro de la misma tarea. Las sugerencias son una consulta por prefijo/subcadena sobre las competencias de la usuaria.

**`ReportBuilder` y `MarkdownRenderer`** (RF-33…RF-39) — funciones puras:

- `ReportBuilder(period, entries, tasks, objectives)` → `ReportModel` con las cuatro secciones, aplicando literalmente la semántica del PRD (trabajada = mencionada por una entrada del rango; completada/logro = fecha de finalización en el rango; intervalos y recuentos solo con entradas del rango; un solo día se muestra como una fecha) y **todos los desempates** de RF-34, RF-35 y RF-36, de modo que el orden es total.
- `MarkdownRenderer(model)` → `string` con el formato exacto de `docs/modelo/informe.md`: sin fecha de generación, saltos de línea `\n`, ordenación con comparación de cadenas por código de unidad (no `localeCompare`, que depende del entorno) salvo donde se defina otra cosa, y sin ninguna fuente de no determinismo (RF-39).

### 5.4 Flujo: guardar la entrada del día

```mermaid
sequenceDiagram
    autonumber
    actor U as Usuaria
    participant W as web (EntryEditor)
    participant C as EntriesController
    participant S as SaveDailyEntry
    participant UoW as UnitOfWork (Prisma $transaction)
    participant D as EntryMerger / TaskStateProjector
    participant DB as PostgreSQL

    U->>W: Guardar entrada (fecha, elementos)
    W->>C: PUT /api/entries/2026-03-10<br/>cookie + X-Client-Date: 2026-11-23
    C->>C: SessionGuard → userId<br/>ZodValidationPipe → DTO → SaveDailyEntryCommand
    C->>S: execute(userId, today, command)
    S->>S: date ≤ today, sin tareas repetidas (RF-7, RF-11)
    S->>UoW: run(tx => …)
    UoW->>DB: BEGIN
    S->>DB: crear objetivos nuevos (solo título)
    S->>DB: UPDATE task_code_sequence … RETURNING (por cada tarea nueva)
    S->>DB: INSERT task (T-00n)
    S->>DB: SELECT entrada de la fecha + valores actuales de las tareas<br/>+ menciones y marcas de entradas posteriores
    S->>D: EntryMerger.merge: fusionar (RF-10) y calcular changedFields<br/>con los valores previos de las tareas
    D-->>S: entrada fusionada con sus marcas
    S->>D: TaskStateProjector: aplicar estado y datos por fecha (RF-12)
    D-->>S: tareas actualizadas
    S->>DB: UPSERT entry / entry_item, UPDATE task, skills normalizadas
    UoW->>DB: COMMIT (o ROLLBACK completo: RNF-5)
    S-->>C: entrada guardada
    C-->>W: 200 + entrada
    W->>W: invalidar entries, tasks, objectives, summary
    W-->>U: toast "Entrada guardada"
```

Editar y eliminar siguen el mismo patrón de transacción, persistencia e invalidación de consultas en el cliente, con estas diferencias:

- **`UpdateEntry` (`PATCH`)**: lee la entrada y los valores previos de las tareas; `EntryMerger.replace` sustituye los elementos y calcula las marcas; `TaskStateProjector` aplica los conservados y los añadidos con las reglas de §5.3. Los elementos quitados se tratan como en `DeleteEntry`.
- **`DeleteEntry` (`DELETE`)**: **antes de borrar las filas**, comprueba en cada tarea afectada si la mención eliminada es la más reciente y si queda otra. Solo entonces recalcula `TaskStateProjector`; si no, la tarea no se modifica ([modelo-de-datos.md](./modelo-de-datos.md) §7.2).

### 5.5 Flujo: generar el informe

```mermaid
sequenceDiagram
    autonumber
    participant W as web (ReportTab)
    participant C as ReportsController
    participant G as GeneratePeriodReport
    participant R as Repositorios (lectura)
    participant B as ReportBuilder + MarkdownRenderer

    W->>W: calcular periodo con CalendarDate<br/>(hoy local, recorte fin de mes, intercambio si está invertido)
    W->>C: GET /api/reports?from=2026-05-23&to=2026-11-23
    C->>G: execute(userId, period)
    G->>R: entradas del rango, tareas trabajadas o completadas en el rango, objetivos
    G->>B: build(period, datos) → ReportModel → Markdown
    B-->>G: { summary, achievements, strengths, byObjective, markdown }
    G-->>C: PeriodReport
    C->>C: PeriodReport → ReportDto
    C-->>W: 200 JSON
    W->>W: pintar secciones, vista previa, copiar/descargar .md, PDF (S1)
```

La validación de "Personalizado" con fechas vacías (RF-32) es de interfaz: si falta alguna fecha, el cliente no llama a la API y muestra el mensaje propio. La API, por su parte, rechaza con `400` una petición sin `from` o `to`.

### 5.6 "Hoy" y la zona horaria del navegador

El PRD fija que "hoy" es la **fecha local del navegador** (RNF-4, supuesto 4.3.3), pero hay dos reglas de servidor que dependen de ella: no guardar entradas con fecha futura (RF-7) y fijar "hoy" como fecha de finalización al completar desde Tareas una tarea sin entradas (RF-23).

- El cliente envía su fecha local en la cabecera `X-Client-Date: AAAA-MM-DD` en cada petición de escritura (la añade el cliente HTTP de forma centralizada).
- Un interceptor la valida y la convierte en `CalendarDate`. Para que no pueda usarse para saltarse la regla, el servidor la acepta solo si está a ±1 día de su fecha UTC (cubre cualquier zona horaria real); fuera de ese margen responde `400`.
- Los casos de uso reciben `today` como parámetro y nunca leen el reloj, lo que los hace deterministas y fáciles de probar.

### 5.7 Autenticación, sesión y autorización

| Aspecto                 | Diseño                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cuentas                 | Solo las del _seed_ (dos usuarias de prueba, R-6). Contraseñas con hash Argon2id (A02). Sin registro ni recuperación                                                                                                                                                                                                                                                                                                        |
| Login                   | `POST /api/auth/login`; mensaje de error genérico que no revela si el usuario existe (RF-1); `session.regenerate()` tras autenticar (A07); límite propio `LoginAttemptLimiter` (en lugar de `@nestjs/throttler`, que cuenta peticiones por ventana y no se reinicia con un éxito), **por `username` normalizado y sin tener en cuenta la IP**: 3 fallos seguidos, que no caducan, bloquean 15 min con `429` y `Retry-After` |
| Sesión                  | `express-session` + `connect-pg-simple`; cookie `HttpOnly`, `SameSite=Strict`, `Secure` por defecto (desactivable solo con `SESSION_COOKIE_SECURE=false`, que usa `docker compose` por servir en HTTP); `rolling: true` con `maxAge` de 30 min, de modo que cada petición reinicia la inactividad (RF-1)                                                                                                                    |
| Logout                  | `POST /api/auth/logout` destruye la sesión en la base y borra la cookie                                                                                                                                                                                                                                                                                                                                                     |
| Guard global            | `SessionGuard` exige sesión en todo `/api` salvo `login` y `health`; sin sesión, `401` (RF-2). Un test de contrato recorre todas las rutas registradas y comprueba el `401`                                                                                                                                                                                                                                                 |
| Aislamiento (RF-3, A01) | `userId` se toma solo de la sesión, nunca del cuerpo ni de la URL. Todos los métodos de los puertos lo exigen y todas las consultas filtran por él; un recurso de otra usuaria responde `404`, igual que uno inexistente                                                                                                                                                                                                    |
| CSRF                    | Mismo origen + `SameSite=Strict` + exigencia de `Content-Type: application/json` en las escrituras                                                                                                                                                                                                                                                                                                                          |
| Errores                 | `DomainErrorFilter` traduce errores de dominio a `400`/`404`/`409`/`422` con un código estable; nunca se exponen trazas en producción (A05). Se registran los fallos de login (A09)                                                                                                                                                                                                                                         |

### 5.8 Superficie de la API

Recursos principales (la especificación completa está en [api/openapi.yaml](./api/openapi.yaml)). Todo bajo `/api`, en inglés, JSON, fechas como `AAAA-MM-DD`.

| Método y ruta                                             | Caso de uso                           | Notas                                                                                                                                       |
| --------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | `Login` · `Logout` · `GetCurrentUser` | `me` permite a la SPA saber si hay sesión al arrancar                                                                                       |
| `GET /summary`                                            | `GetSummary`                          | Entradas, tareas, logros (RF-4)                                                                                                             |
| `GET /entries`                                            | `ListEntries`                         | Orden descendente; la agrupación por mes es de interfaz (RF-16)                                                                             |
| `PUT /entries/{date}`                                     | `SaveDailyEntry`                      | Crea o **fusiona** en la fecha (RF-10); nunca crea una segunda entrada, pero no es idempotente: repetir la petición vuelve a añadir la nota |
| `PATCH /entries/{date}`                                   | `UpdateEntry`                         | Reemplaza los elementos; la fecha no cambia (RF-14)                                                                                         |
| `DELETE /entries/{date}`                                  | `DeleteEntry`                         | Recalcula las tareas afectadas (RF-14)                                                                                                      |
| `GET /tasks` · `GET /tasks/{code}/timeline`               | `ListTasks` · `GetTaskTimeline`       | Orden de RF-20 calculado en el servidor; `?q=&status=…` para S2                                                                             |
| `PATCH /tasks/{code}` · `DELETE /tasks/{code}`            | `UpdateTask` · `DeleteTask`           | `409` si la tarea tiene entradas (RF-25)                                                                                                    |
| `GET/POST /objectives` · `PATCH/DELETE /objectives/{id}`  | CRUD de objetivos                     | Contadores en la respuesta (RF-29); `409` con tareas (RF-30)                                                                                |
| `POST /objectives/{id}/archive` · `/restore`              | `Archive/RestoreObjective`            | RF-28                                                                                                                                       |
| `GET /skills?q=`                                          | `SuggestSkills`                       | RF-13                                                                                                                                       |
| `GET /reports?from=&to=`                                  | `GeneratePeriodReport`                | Devuelve modelo y Markdown (RF-33…RF-39)                                                                                                    |

El identificador público de una tarea es su código (`T-003`); internamente cada tabla usa una clave sustituta y la unicidad del código es por usuaria.

### 5.9 Persistencia (vista general)

```mermaid
erDiagram
    app_user ||--o{ entry : "posee"
    app_user ||--o{ task : "posee"
    app_user ||--o{ objective : "posee"
    app_user ||--o{ skill : "posee"
    app_user ||--|| task_code_sequence : "tiene"
    entry ||--|{ entry_item : "contiene"
    task ||--o{ entry_item : "mencionada en"
    objective |o--o{ task : "agrupa"
    task }o--o{ skill : "usa (task_skill)"
```

- `entry`: `UNIQUE (user_id, entry_date)` — una entrada por fecha (RF-10).
- `entry_item`: `UNIQUE (entry_id, task_id)` — una tarea por entrada (RF-11); guarda posición, nota, estado y las marcas `changedFields` de RF-12, sin los valores (DM-1).
- `task`: `UNIQUE (user_id, number)` (RF-15); `CHECK ((status = 'COMPLETED') = (completed_on IS NOT NULL))` (RF-24) como red de seguridad de la regla de dominio.
- Claves foráneas compuestas `(x_id, user_id)` en `entry_item`, `task_skill` y `task` → `objective`: la base rechaza enlazar registros de dos usuarias (RF-3, DM-5 y [ADR-0004](./adr/0004-foranea-compuesta-objetivo.md)).
- Borrado de tarea u objetivo con `ON DELETE RESTRICT` además de la comprobación del caso de uso (RF-25, RF-30), para que la regla se cumpla "por cualquier camino" (RNF-6).
- `skill`: `UNIQUE (user_id, name_key)` — normalización sin distinguir mayúsculas (RF-13), con la columna `name_key` calculada por el dominio (decisión DM-3 de [modelo-de-datos.md](./modelo-de-datos.md)).
- Índices por `(user_id, entry_date)` y `(task_id)` en `entry_item`, suficientes para la escala de RNF-3.
- El _seed_ (`prisma/seed.ts`) es **idempotente** (_upsert_ por claves naturales): permite regenerar los datos si se pierde el volumen en Kubernetes (ADR-0001).

---

## 6. Frontend (`apps/web`)

### 6.1 Componentes

```mermaid
flowchart TB
    app["App<br/>QueryClientProvider · contexto del cliente HTTP · Router"]
    auth["AuthGate<br/>GET /auth/me → cargando · error y reintento · LoginPage · Shell"]
    login["LoginPage"]
    shell["AppShell<br/>Header (SummaryCounters · LogoutButton) · Tabs · ToastHost"]

    subgraph diary["features/diary"]
        editor["EntryEditor<br/>DatePicker · EntryItemForm[] · TaskDetails<br/>TaskSelect · ObjectiveSelect (+ Nuevo objetivo…)"]
        history["EntryHistory<br/>MonthGroup · EntryCard · ItemRow"]
    end
    subgraph tasks["features/tasks"]
        tlist["TaskList · TaskRow"]
        tdetail["TaskDetail · TaskTimeline · TaskEditForm"]
        tfilter["TaskFilters (S2)"]
    end
    subgraph objectives["features/objectives"]
        olist["ObjectiveList · ObjectiveCard · ArchivedSection · ObjectiveForm"]
    end
    subgraph report["features/report"]
        rperiod["PeriodSelector"]
        rsections["SummaryStrip · Achievements · Strengths · ByObjective"]
        rexport["MarkdownPreview · CopyButton · DownloadMd · DownloadPdf (S1)"]
    end
    subgraph shared["shared"]
        skills["SkillsInput (sugerencias, Intro no envía)"]
        confirm["InlineConfirm"]
        states["QueryView · LoadingState · LoadError · EmptyState"]
    end

    app --> auth --> login
    auth --> shell
    shell --> diary & tasks & objectives & report
    editor --> skills
    tdetail --> skills
    history --> confirm
    tdetail --> confirm
    olist --> confirm
```

El tema claro u oscuro es solo CSS (variables y `prefers-color-scheme`), sin `ThemeProvider`. `AuthGate` tiene cuatro estados, en un reductor propio fuera de la caché de TanStack Query:

| Estado          | Se muestra                                      | Se llega desde                                                                          |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------- |
| `checking`      | Aviso de carga                                  | Arranque; "Reintentar"                                                                  |
| `unavailable`   | Error de conexión y "Reintentar"                | `GET /auth/me` con cualquier fallo que no sea `401`                                     |
| `anonymous`     | `LoginPage`, con o sin aviso de sesión caducada | `401` al arrancar, cierre correcto (sin aviso) o `401` con el marco abierto (con aviso) |
| `authenticated` | `AppShell`                                      | `me` `200` o inicio de sesión correcto                                                  |

| Componente / pieza               | Responsabilidad                                                                                                                                                                                                                                           | Requisitos              |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `AuthGate` + cliente HTTP        | Detecta la sesión al arrancar; ante cualquier `401` limpia la caché y vuelve a `LoginPage`                                                                                                                                                                | RF-1, RF-2              |
| `AppShell` / `Header`            | Pestañas, resumen en vivo (consulta `summary` invalidada tras cada mutación), "Cerrar sesión" en las cuatro pestañas                                                                                                                                      | RF-1, RF-4              |
| `ToastHost`                      | Un mensaje a la vez, "Entrada guardada" / "No se pudo guardar…", publicado por cada mutación; dentro de `AppShell`, así que termina con la sesión. Al cerrarlo, el foco vuelve al control del que venía o pasa al contenido principal                     | RF-5                    |
| `InlineConfirm`                  | Confirmación de eliminaciones dentro de la página; nunca `window.confirm`                                                                                                                                                                                 | RF-5                    |
| `QueryView` y estados            | `QueryView` elige entre `LoadingState`, `LoadError` con "Reintentar", `EmptyState` y los datos: el vacío solo tras una respuesta correcta sin elementos. Los envuelve en una zona con nombre (`label`), que recibe el foco cuando "Reintentar" desaparece | RF-6                    |
| `EntryEditor`                    | Formulario único del Diario: fecha (máximo hoy), elementos, tarea u objetivo nuevos en línea; conserva lo escrito si falla                                                                                                                                | RF-7…RF-9, RNF-1, RNF-5 |
| `SkillsInput`                    | Sugerencias en vivo, sustitución del fragmento, Intro elige la primera y no envía el formulario                                                                                                                                                           | RF-13, RNF-11           |
| `EntryHistory`                   | Agrupación por mes, enlace del ID a Tareas (`/tasks?open=T-003`), editar y eliminar                                                                                                                                                                       | RF-16…RF-19             |
| `TaskList` / `TaskDetail`        | Lista en el orden del servidor, un solo desplegado (estado en la URL), línea de tiempo con indicador solo en los cambios de estado                                                                                                                        | RF-20…RF-25             |
| `ObjectiveList`, `ObjectiveForm` | Tarjetas con contadores y edición en línea; `ObjectiveForm` sirve para el alta y la edición, envía solo lo cambiado y conserva lo escrito si falla. Archivados en su sección y bloqueo de eliminación con propuesta de archivar (E5-2)                    | RF-27…RF-31             |
| `PeriodSelector`                 | Las cuatro opciones; usa `CalendarDate` y `computePeriod` de `packages/shared/kernel`; mensajes propios si faltan fechas                                                                                                                                  | RF-32                   |
| `MarkdownPreview` y exportación  | Muestra el Markdown **tal cual lo devuelve la API**; copiar con alternativa de selección; descarga con nombre `informe-diario-<desde>_<hasta>.md`                                                                                                         | RF-37, RF-38, RF-39     |
| `DownloadPdf` (S1)               | Genera el PDF A4 en el navegador a partir del `ReportModel` (no del Markdown), con numeración de páginas, cargado de forma diferida                                                                                                                       | RF-40                   |

### 6.2 Estado y lógica en el cliente

- **Estado de servidor** con TanStack Query: una consulta por colección (`entries`, `tasks`, `objectives`, `summary`, `report`). Cada mutación, al terminar, **invalida** las consultas afectadas en vez de replicar en el cliente las reglas de fusión o de recálculo; la verdad siempre es la respuesta del servidor (RNF-6). Con la escala de RNF-3 el coste de recargar es despreciable.
- **Dónde viven las consultas y cuándo se recargan**: las que puede necesitar más de una _feature_ (hoy `objectives`) están en `apps/web/src/api/` y reciben el cliente como argumento; ninguna _feature_ importa de otra. La recarga va en `onSettled`, también si la mutación falla, porque el cambio puede haberse guardado, y cancela antes la carga en curso para no reutilizar una respuesta anterior a la escritura.
- **Fallar enseguida** (`createQueryClient`): consultas sin reintentos automáticos (`retry: false`), para que el error se muestre y se reintente con "Reintentar"; consultas y mutaciones con `networkMode: "always"`, para que sin conexión fallen en lugar de quedar en pausa; las consultas fijan además `refetchOnReconnect: true`, para recargar al recuperar la red.
- **Estado de interfaz** local a cada componente (formularios, pestaña, tarea desplegada en la URL). Sin Redux ni almacén global.
- **Lógica pura en funciones/hooks separados** (ADR-0002): `computePeriod`, agrupación por mes, filtrado de sugerencias, cálculo de los indicadores de la línea de tiempo. Se prueban con Vitest sin montar el DOM.
- **Diseño**: CSS con variables para el tema claro/oscuro según `prefers-color-scheme` y _layout_ que pasa a una columna en pantallas estrechas, sin desplazamiento horizontal (RNF-8). Textos en español (RNF-10).

---

## 7. Paquete compartido (`packages/shared`)

| Submódulo   | Contenido                   | Para qué                                                                                                             | Quién lo importa                                    |
| ----------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `kernel`    | `CalendarDate`              | Fecha de calendario sin hora                                                                                         | `web`, `contracts` y las cuatro capas de `api`      |
| `kernel`    | `Period`, `computePeriod`   | Aritmética de periodos; el cliente calcula el periodo y el servidor valida `from`/`to` con la misma implementación   | `web`, `contracts` y las capas de `api` que lo usen |
| `kernel`    | `TaskStatus`                | Valores estables (`IN_PROGRESS`, `PAUSED`, `COMPLETED`); las etiquetas en español son de la interfaz                 | `web`, `contracts` y las capas de `api` que lo usen |
| `contracts` | Esquemas zod de los DTO     | Mismo contrato en los dos lados: el backend valida con un `ZodValidationPipe`; el frontend tipa y valida formularios | `web` e `interface` de `api`                        |
| `contracts` | Tipos inferidos (`z.infer`) | Tipado extremo a extremo sin duplicar interfaces                                                                     | `web` e `interface` de `api`                        |

`kernel` es TypeScript puro: sin zod, sin DTO y sin dependencias de framework. Es la única parte de `packages/shared` que pueden importar `domain/` y `application/` (§4).

**Cada tipo se define una sola vez.** `CalendarDate`, `Period` y `TaskStatus` se declaran solo en `kernel`; el dominio no tiene copias y `contracts` construye sus esquemas zod a partir de ellos. El enum de Prisma ([modelo-de-datos.md](./modelo-de-datos.md) §3.1) y el esquema de [openapi.yaml](./api/openapi.yaml) son las representaciones de `TaskStatus` en la base y en el contrato HTTP.

El paquete no contiene reglas de negocio de escritura: esas viven solo en el dominio del backend.

**Cómo se consume.** Cada submódulo es un punto de entrada propio (`@diario/shared/kernel`, hoy con `CalendarDate` y `TaskStatus`, y `@diario/shared/contracts`), sin índice raíz. La API es CommonJS y lo carga compilado desde `dist/`; Vite, Vitest y el _typecheck_ de la web leen el código fuente de `src/`. Por eso hay que compilar `shared` (`make build-shared` o `pnpm --filter @diario/shared build`) antes de comprobar tipos, probar, compilar o arrancar la API: los objetivos de `make`, `pnpm test` y el `Dockerfile` de la API ya lo hacen. Quien ejecute a mano `pnpm --filter @diario/api …` tiene que compilarlo antes, también después de modificarlo.

---

## 8. Despliegue

### 8.1 Local y revisor externo (`docker compose`)

```mermaid
flowchart LR
    dev(["Navegador<br/>localhost:8080"]) --> web["web (nginx)<br/>:8080"]
    web -- "/api" --> api["api (Node)<br/>:3000"]
    api --> pg[("postgres<br/>volumen pgdata")]
    migrate["api: prisma migrate deploy + seed<br/>(servicio de arranque, una vez)"] --> pg
```

Un `docker compose up` levanta los tres servicios; un servicio de arranque ejecuta migraciones y el _seed_ idempotente antes de que `api` acepte tráfico. Las variables salen de `.env` (plantilla `.env.example` con valores vacíos, RNF-7, RNF-12).

### 8.2 Nube (Kubernetes en DOKS)

```mermaid
flowchart TB
    user(["Navegador"]) -- HTTPS --> lb["DigitalOcean Load Balancer"]
    subgraph cluster["Clúster DOKS · namespace diario"]
        ing["Ingress (ingress-nginx)<br/>TLS"]
        websvc["Service web"] --> webdep["Deployment web<br/>nginx + estáticos"]
        apisvc["Service api"] --> apidep["Deployment api<br/>readiness /api/health"]
        pgsvc["Service postgres (headless)"] --> pgsts["StatefulSet postgres"]
        pvc[("PersistentVolumeClaim<br/>DO Block Storage")]
        job["Job migrate-seed<br/>prisma migrate deploy + seed"]
        cfg["ConfigMap · Secret"]
    end
    lb --> ing
    ing -- "/" --> websvc
    ing -- "/api" --> apisvc
    apidep --> pgsvc
    job --> pgsvc
    pgsts --- pvc
    cfg -. env .-> apidep
    cfg -. env .-> pgsts
    cfg -. env .-> job
    ghcr[("Registro de imágenes<br/>GHCR")] -. pull .-> webdep & apidep & job
```

- En el clúster, el _routing_ de `/api` lo hace el Ingress; el nginx de `web` se limita a servir estáticos (su `proxy_pass` solo se usa en `docker compose`). En los dos casos el navegador ve un único origen.
- `api` y `web` sin estado, con una réplica cada uno (suficiente para una usuaria); `api` tiene _readiness probe_ sobre un `GET /api/health` sin datos.
- PostgreSQL como `StatefulSet` de una réplica con PVC (decisión de ADR-0001). El `Job` de migraciones y _seed_ se lanza a mano en cada despliegue.
- Secretos (`DATABASE_URL`, `SESSION_SECRET`, contraseñas del _seed_) en un `Secret` creado a mano en el clúster, nunca en el repositorio.
- Despliegue manual con `kubectl apply -f deploy/k8s/` (ADR-0001), documentado paso a paso en el README.

### 8.3 Integración continua

```mermaid
flowchart LR
    push["push / PR"] --> install["pnpm install --frozen-lockfile"]
    install --> lint["eslint + prettier --check"]
    lint --> test["tests api (Jest, con servicio PostgreSQL)<br/>tests web (Vitest)"]
    test --> e2e["E2E Playwright<br/>(docker compose)"]
    e2e --> audit["pnpm audit (A06)"]
    audit --> build["docker build api · web"]
    build -- "solo main" --> pushimg["push a GHCR<br/>tag = SHA del commit"]
```

El pipeline no despliega en DOKS (ADR-0001). Las imágenes se construyen solo en CI (A08), con base mínima y usuario no root (A05).

---

## 9. Estrategia de pruebas por componente

| Nivel                      | Herramienta              | Qué cubre                                                                                                                                                     |
| -------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unitario de dominio        | Jest                     | `EntryMerger`, `TaskStateProjector`, `SkillNormalizer`, `CalendarDate`, `ReportBuilder`, `MarkdownRenderer` con los ejemplos de aceptación del PRD como casos |
| Unitario de casos de uso   | Jest + dobles en memoria | Orquestación, validaciones y errores de dominio sin Nest ni base de datos                                                                                     |
| Integración de adaptadores | Jest + PostgreSQL real   | Repositorios Prisma, `TaskCodeSequence` con creaciones concurrentes (RF-15), restricciones `UNIQUE`/`CHECK`/`RESTRICT`, rollback completo (RNF-5)             |
| Contrato HTTP              | Jest + supertest         | `401` en todas las rutas (RF-2), aislamiento entre las dos usuarias del _seed_ (RF-3), mapeo de errores, determinismo del Markdown byte a byte (RF-39)        |
| Frontend                   | Vitest + Testing Library | Funciones puras, `SkillsInput` (Intro no envía), `PeriodSelector`, `InlineConfirm`, estados de carga y error                                                  |
| E2E                        | Playwright               | Flujo principal del alcance (§4.1), 0 cambios de pestaña (RNF-1), sin diálogos nativos (RF-5), 360 px y tema oscuro (RNF-8), zona horaria no UTC (RNF-4)      |

Todo se escribe siguiendo TDD (`docs/base-standards.md`): primero el test con el ejemplo del PRD, luego el código.

### 9.1 Casos de integridad del registro diario

Tests que se escriben antes que `EntryMerger` y `TaskStateProjector`. Todas las fechas son de 2026. Cada mención se escribe «fecha: estado». "Completada en Tareas" significa cambiada después de las menciones indicadas (RF-23). Tras cada caso se comprueba también RF-24.

**Estado y fecha de finalización.** Donde se edita para quitar un elemento, la entrada contiene otra tarea, porque no puede quedar vacía.

| #    | Regla           | Estado inicial                                                                          | Acción                                                       | Resultado esperado                                                                    |
| ---- | --------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| S-01 | RF-14, RF-23    | T-007 — 05-07: `En curso`; 05-14: `En curso`. Completada en Tareas (finalización 05-14) | `DELETE` 05-07 (mención antigua)                             | T-007 sigue `Completada`, finalización 05-14                                          |
| S-02 | RF-14, RF-23    | Como S-01                                                                               | `PATCH` 05-07 que quita T-007                                | T-007 sigue `Completada`, finalización 05-14                                          |
| S-03 | RF-12, RF-23    | T-007 — 05-14: `En curso`. Completada en Tareas (finalización 05-14)                    | `PUT` 05-10, T-007 `En curso` (fecha pasada)                 | El elemento del 05-10 guarda `En curso`; T-007 sigue `Completada`, finalización 05-14 |
| S-04 | RF-12, RF-23    | T-007 — 05-14: `Completada`. Pasada a `En curso` en Tareas (sin finalización)           | `PUT` 05-10, T-007 `Completada`                              | El elemento guarda `Completada`; T-007 sigue `En curso`, sin finalización             |
| S-05 | RF-12           | T-007 — 03-10: `En curso`. Completada en Tareas (finalización 03-10). Hoy = 03-20       | `PUT` 03-15, T-007 `En curso` (sin menciones posteriores)    | T-007 `En curso`, sin finalización                                                    |
| S-06 | RF-12           | T-001 — 03-12: `Completada` (finalización 03-12)                                        | `PUT` 03-15, T-001 `Completada`                              | T-001 `Completada`, finalización 03-15                                                |
| S-07 | RF-14           | T-006 — 04-01: `En curso`; 04-08: `Completada` (finalización 04-08)                     | `DELETE` 04-08 (mención más reciente)                        | T-006 `En curso`, sin finalización                                                    |
| S-08 | RF-14           | T-006 — 04-01: `Completada`; 04-08: `En pausa` (sin finalización)                       | `PATCH` 04-08 que quita T-006                                | T-006 `Completada`, finalización 04-01                                                |
| S-09 | RF-14           | T-006 — 04-01: `En curso`; 04-08: `En curso`. Completada en Tareas (finalización 04-08) | `DELETE` 04-08 (más reciente, queda otra)                    | T-006 `En curso`, sin finalización: se recalcula aunque hubiera un cambio en Tareas   |
| S-10 | RF-14           | T-014 — 04-15: `Completada` (finalización 04-15)                                        | `DELETE` 04-15 (única mención)                               | T-014 se conserva `Completada`, finalización 04-15, con 0 entradas                    |
| S-11 | RF-14           | T-014 — 04-15: `En curso`. Completada en Tareas (finalización 04-15)                    | `DELETE` 04-15 (única mención)                               | T-014 se conserva `Completada`, finalización 04-15, con 0 entradas                    |
| S-12 | RF-14           | T-015 — 04-20: `En pausa`                                                               | `PATCH` 04-20 que quita T-015 (única mención)                | T-015 se conserva `En pausa`, sin finalización, con 0 entradas                        |
| S-13 | RF-12, ADR-0003 | T-007 — 05-14: `En curso`, nota "Migracion". Completada en Tareas (finalización 05-14)  | `PATCH` 05-14, nota "Migración", estado `En curso` sin tocar | La nota cambia; T-007 sigue `Completada`, finalización 05-14                          |
| S-14 | RF-12, ADR-0003 | Como S-13                                                                               | `PATCH` 05-14, T-007 a `En pausa`                            | Elemento y tarea `En pausa`, sin finalización                                         |
| S-15 | RF-12           | T-007 — 05-07: `En curso`; 05-14: `En curso`                                            | `PATCH` 05-07, T-007 a `Completada`                          | El elemento del 05-07 guarda `Completada`; T-007 sigue `En curso`, sin finalización   |
| S-16 | RF-10, RF-12    | T-007 — 05-14: `En curso`. Completada en Tareas (finalización 05-14)                    | `PUT` 05-14, T-007 `En curso` (fusión)                       | T-007 `En curso`, sin finalización: la condición de S-13 es solo de `PATCH`           |

**Marcas `changedFields`.** Entre llaves, las marcas del elemento; las no citadas son falsas.

| #    | Regla        | Estado inicial                                                                                                                   | Acción                                                                                               | Resultado esperado                                                                                                                  |
| ---- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| M-01 | RF-12        | T-002 con resultado "Borrador" y competencias [SQL]; sin entradas                                                                | `PUT` 04-10, resultado "Latencia reducida un 30 %", competencias [SQL], sin enviar evidencias        | Marcas {resultado}; las evidencias no se tocan                                                                                      |
| M-02 | RF-12        | Tarea nueva                                                                                                                      | `PUT` 04-10, "Nueva tarea…" con resultado "Borrador" y competencias []                               | Marcas {resultado}: se compara con los valores vacíos                                                                               |
| M-03 | RF-10, RF-12 | T-002 — 04-10: nota "Medición inicial", marcas {resultado}; tarea con resultado "Latencia reducida un 30 %" y competencias [SQL] | `PUT` 04-10, nota "Panel publicado", mismo resultado, competencias [SQL, Grafana] (fusión)           | Nota "Medición inicial", línea en blanco, "Panel publicado"; marcas {resultado, competencias}                                       |
| M-04 | RF-14, RF-12 | T-002 — 04-10: nota "Medición inicial", marcas {resultado}; tarea sin marca de logro y resultado "Latencia reducida un 30 %"     | `PATCH` 04-10, nota "Medición final", mismo resultado, marca de logro activada (elemento conservado) | Nota "Medición final"; marcas {resultado, logro}; la tarea queda con marca de logro                                                 |
| M-05 | RF-14, RF-12 | T-002 — 04-03: `En curso`, sin marcas; 04-10: `En curso`, marcas {resultado}; resultado "Latencia reducida un 30 %"              | 1) `PATCH` 04-10 que quita T-002. 2) `PUT` 04-03, T-002 con resultado "Primer prototipo"             | 1) Las marcas del 04-10 desaparecen y el resultado no cambia. 2) T-002 pasa a "Primer prototipo" y el 04-03 queda con {resultado}   |
| M-06 | RF-12        | T-002 — 04-10: marcas {resultado, logro}; resultado "Latencia reducida un 30 %", logro activado, competencias [SQL]              | `PUT` 04-03, resultado "Primer prototipo", logro desactivado, competencias [SQL, Grafana]            | La tarea conserva resultado y logro, y gana Grafana; el 04-03 queda con {resultado, logro, competencias}, aunque dos no se apliquen |
| M-07 | RF-12, RF-13 | T-002 con competencias [SQL, Python], sin menciones posteriores                                                                  | `PUT` 04-10, competencias [python, SQL]                                                              | Sin marcas; la tarea conserva [SQL, Python] en ese orden                                                                            |
| M-08 | RF-12, RF-23 | T-003 — 04-10: sin marcas. Después, resultado "Informe publicado" puesto en Tareas                                               | `PUT` 04-03, resultado "Borrador"                                                                    | T-003 pasa a "Borrador": los cambios de Tareas no activan la protección; el 04-03 queda con {resultado}                             |

---

## 10. Trazabilidad de requisitos a componentes

| Requisito                    | Componente principal (backend)                     | Componente principal (frontend)           | Red de seguridad en la base                                  |
| ---------------------------- | -------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------ |
| RF-1, RF-2                   | `AuthModule`, `SessionGuard`, sesión en PostgreSQL | `AuthGate`, `LogoutButton`                | Tabla `session` con caducidad                                |
| RF-3                         | Puertos con `userId` obligatorio                   | —                                         | `user_id` en todas las tablas y foráneas compuestas          |
| RF-4                         | `GetSummary`                                       | `SummaryCounters` + invalidación          | —                                                            |
| RF-5, RF-6                   | `DomainErrorFilter`                                | `ToastHost`, `InlineConfirm`, `LoadError` | —                                                            |
| RF-7, RF-8, RF-9             | `SaveDailyEntry` + `X-Client-Date`                 | `EntryEditor`, selectores                 | —                                                            |
| RF-10, RF-11                 | `EntryMerger` (`merge`, `replace`)                 | —                                         | `UNIQUE (user_id, entry_date)`, `UNIQUE (entry_id, task_id)` |
| RF-12 (marcas)               | `EntryMerger` (`changedFields`)                    | —                                         | Columnas `changed_*`                                         |
| RF-12 (efecto), RF-14, RF-24 | `TaskStateProjector`, entidad `Task`               | —                                         | `CHECK` estado ⇔ fecha de finalización                       |
| RF-13                        | `SkillNormalizer`, `SuggestSkills`                 | `SkillsInput`                             | `UNIQUE (user_id, name_key)` (DM-3)                          |
| RF-15                        | `TaskCodeSequence`                                 | —                                         | `UNIQUE (user_id, number)`, contador por usuaria             |
| RF-16…RF-19                  | `ListEntries`                                      | `EntryHistory`                            | —                                                            |
| RF-20…RF-23, RF-25, RF-26    | `ListTasks`, `UpdateTask`, `DeleteTask`            | `TaskList`, `TaskDetail`, `TaskFilters`   | `ON DELETE RESTRICT`                                         |
| RF-27…RF-31                  | Casos de uso de objetivos                          | `ObjectiveList`, `ObjectiveForm`          | `ON DELETE RESTRICT`                                         |
| RF-32                        | Validación de `from`/`to`                          | `PeriodSelector` + `computePeriod`        | —                                                            |
| RF-33…RF-39                  | `ReportBuilder`, `MarkdownRenderer`                | Secciones del informe, exportación        | —                                                            |
| RF-40 (S1)                   | — (usa el `ReportModel`)                           | `DownloadPdf`                             | —                                                            |
| RNF-2, RNF-3                 | Informe en memoria, índices por usuaria y fecha    | Caché de TanStack Query                   | Índices                                                      |
| RNF-4                        | `CalendarDate`, `X-Client-Date`                    | `CalendarDate` en `shared/kernel`         | Columnas `date`                                              |
| RNF-5, RNF-6                 | `UnitOfWork` (una transacción por caso de uso)     | El formulario conserva lo escrito         | Restricciones                                                |
| RNF-7, RNF-12                | Secretos por entorno, _seed_ ficticio idempotente  | —                                         | —                                                            |

---

## 11. Decisiones de este documento

Decisiones que no estaban en ADR-0001 ni en ADR-0002, revisadas y aprobadas por la propietaria el 2026-11-23. Cambiar cualquiera de ellas exige un ADR propio que la sustituya.

| #   | Decisión                                                                                                                                                                                                                                                                                                                                                     | Motivo                                                                                                                   | Alternativa descartada                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| D-1 | nginx sirve la SPA y la API se expone en el mismo origen bajo `/api`                                                                                                                                                                                                                                                                                         | Cookie `SameSite=Strict`, sin CORS, misma topología en local y en Kubernetes                                             | Dominios separados para `web` y `api` con CORS                                   |
| D-2 | El informe y su Markdown se generan en el **backend**; el PDF, en el navegador                                                                                                                                                                                                                                                                               | El Markdown es una regla de dominio con test byte a byte (RF-39); el PDF debe generarse en el navegador (RF-40)          | Generar el Markdown en el frontend (duplicaría la lógica del informe en React)   |
| D-3 | "Hoy" viaja en `X-Client-Date`, aceptado a ±1 día de la fecha UTC del servidor                                                                                                                                                                                                                                                                               | El PRD fija la fecha local del navegador, pero RF-7 y RF-23 se aplican en el servidor                                    | Usar la fecha del servidor (rompe RNF-4 cerca de medianoche)                     |
| D-4 | Estado y datos de tarea se **proyectan** desde el historial de elementos (`changedFields` por elemento). **Sustituida en parte por [ADR-0003](./adr/0003-estado-de-tarea-sin-reproyeccion.md) (Aceptada, 2026-11-30):** el estado y la fecha de finalización no se reproyectan; se aplican o recalculan solo en los casos de §5.3. El resto de D-4 no cambia | RF-12 y RF-14 deciden por fecha de entrada, no por orden de guardado; proyectar evita casos borde de aplicar diferencias | Aplicar cambios incrementales sobre la tarea en cada guardado                    |
| D-5 | Secuencia de ID en una tabla contador por usuaria, más `UNIQUE` y reintento acotado                                                                                                                                                                                                                                                                          | Cumple RF-15 (sin reutilizar ID eliminados) con un bloqueo de fila, sin `SERIALIZABLE` global                            | `MAX(number) + 1` (reutiliza el ID más alto eliminado y compite en concurrencia) |
| D-6 | Contratos con zod en `packages/shared`                                                                                                                                                                                                                                                                                                                       | Un solo esquema valida en el backend y tipa el frontend                                                                  | `class-validator` en Nest y tipos duplicados en React                            |
| D-7 | TanStack Query para estado de servidor, invalidando tras cada mutación                                                                                                                                                                                                                                                                                       | Resuelve carga, error y resumen en vivo (RF-4, RF-6) sin replicar reglas en el cliente                                   | Redux o un almacén global con lógica de dominio en el cliente                    |
| D-8 | Recursos de otra usuaria responden `404`, no `403`                                                                                                                                                                                                                                                                                                           | No revela la existencia de registros ajenos (RF-3, A01)                                                                  | `403 Forbidden`                                                                  |

## 12. Riesgos técnicos

| Riesgo                                                                         | Mitigación                                                                                                               |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `TaskStateProjector` es la pieza más delicada y concentra RF-12, RF-14 y RF-24 | Se construye primero, con TDD y los ejemplos de aceptación del PRD como tabla de casos; test de propiedades opcional     |
| Fechas desplazadas por zona horaria (`Date` de JS, `timestamp` en Prisma)      | `CalendarDate` en todas las capas, columnas `@db.Date`, conversión solo en el adaptador, E2E en zona no UTC              |
| Pérdida del PVC de PostgreSQL en DOKS                                          | Datos ficticios y _seed_ idempotente (ADR-0001); `Job` de _seed_ documentado                                             |
| Diferencias de ordenación entre entornos que rompan el determinismo            | Comparadores explícitos en el dominio, sin `localeCompare` dependiente de ICU ni `ORDER BY` con _collation_ del servidor |
| Deriva hacia lógica de negocio en controladores o componentes React            | Regla de ESLint de límites de importación y revisión en cada cambio de OpenSpec                                          |
