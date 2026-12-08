# Design

## Context

Estado actual (E1-1.2 aplicado): `app_user` (`id` uuid por defecto en la base, `username` único, `password_hash`, `created_at`) y `session` existen vía la migración `add_auth`; hay un arnés de integración (`test/integration/`, proyecto Jest `integration`) que crea una base temporal `diario_test_*`, aplica las migraciones y trunca entre tests. `apps/api/src/{domain,application,infrastructure,interface}` existen; `infrastructure/` está vacío y `domain/` y `application/` tienen prohibido importar `@nestjs/*` y `@prisma/client`. No hay dependencia de hash de contraseñas ni puerto `PasswordHasher` (llega con E1-1.4). `docs/modelo-de-datos.md` §9 y el ticket E1-1.3 sitúan el _seed_ en `prisma/seed.ts`. La imagen `api` (`check-image.sh`) no puede llevar `src/`, `typescript`, `@nestjs/cli` ni `jest`. Motivación y alcance: `proposal.md`; requisitos: `specs/seed-data/spec.md`.

## Goals / Non-Goals

**Goals:**

- Un _seed_ ejecutable en local, en tests y dentro de la imagen `api` (para `migrate-seed`), idempotente y sin secretos.
- Una estructura a la que E4-1.1 y E5-1.1 puedan añadir sus datos sin reescribir el _seed_.

**Non-Goals:**

- Datos de negocio (tareas, competencias, entradas, objetivos): sus tablas aún no existen.
- Puerto `PasswordHasher`, adaptador `Argon2PasswordHasher`, `Login` y sesiones (E1-1.4).
- Cambiar el Dockerfile o el compose: lo hace `add-container-images-compose-ci` (4.1), que ejecutará `tsx prisma/seed.ts` en la imagen.

## Decisions

1. **El _seed_ vive en `apps/api/prisma/seed.ts` y se ejecuta con `tsx`** (decisión de la propietaria, respetando la ruta del ticket y del modelo de datos §9). `tsx` pasa a `dependencies` de `apps/api` para que `pnpm --prod deploy` lo deje en la imagen `api`, donde el servicio `migrate-seed` ejecutará `tsx prisma/seed.ts`. Se comprobó contra `check-image.sh` y la spec `container-images`: la imagen no puede contener `/app/src`, `typescript`, `@nestjs/cli` ni `jest`; `tsx` se apoya en `esbuild` y no requiere `typescript`, así que no choca. Consecuencia: **`prisma/seed.ts` no puede importar nada de `src/`** (no existirá en la imagen), por eso el _hash_ se hace con `argon2` directamente (decisión 5). Estructura: `prisma/seed.ts` (exporta `runSeed(prisma, config)` y, solo si es el punto de entrada, lee el entorno, ejecuta y fija el código de salida) y `prisma/seed-config.ts` (lee y valida un objeto de entorno). Alternativa: compilar el _seed_ con `nest build` bajo `src/` y ejecutarlo con `node`, sin `tsx`; se descarta por decisión de la propietaria.
2. **`runSeed` recibe la configuración y el cliente, no lee `process.env`.** Los tests le pasan contraseñas generadas por ejecución (`crypto.randomBytes`), de modo que los tests del _seed_ real no llevan ninguna contraseña de cuenta en el código (RNF-7; los tests que solo prueban la validación de la configuración usan valores de relleno como `x`, que no son contraseñas de nada) y no dependen de variables definidas en la máquina. El punto de entrada de `prisma/seed.ts` es la única pieza que lee `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD`. La validación (ambas presentes y no vacías) ocurre antes de abrir ninguna escritura y el mensaje nombra cada variable que falta (OWASP A05: sin contraseña supuesta).
3. **Identificadores y claves naturales fijos.** Las dos usuarias se definen como constantes (`id` UUID escritos en el código, `username`), y se hace `upsert` por `username` (clave única) fijando el `id` en la creación. Los UUID no son secretos y deben ser iguales en todos los entornos (los usarán los tests de aislamiento y el _seed_ de E4-1.1). Alternativa: dejar que la base genere el `id`; se descarta porque el modelo exige UUID fijos (§9) y los datos posteriores los referenciarán.
4. **El `upsert` no reescribe un hash que ya verifica.** Argon2 usa sal aleatoria, así que volver a hashear la misma contraseña cambiaría `password_hash` en cada ejecución y rompería el "mismas filas" de la idempotencia. Por eso, si la usuaria existe, se comprueba `verify(hash_guardado, contraseña)`: si verifica, no se toca la fila; si no, se actualiza el hash (así una contraseña rotada en el entorno se aplica en el siguiente despliegue). Alternativa: no actualizar nunca el hash existente; se descarta porque dejaría una contraseña antigua activa tras cambiar la variable. Alternativa: sal fija para obtener hashes deterministas; se descarta por debilitar el hash (A02).
5. **`argon2` (node-argon2) con `argon2id` explícito, usado directamente desde el _seed_.** El _seed_ llama a `argon2.hash(plain, { type: argon2.argon2id })` y `argon2.verify`, con los parámetros por defecto de la librería (memoria 64 MiB, 3 pasadas, paralelismo 4), que superan el mínimo recomendado por OWASP. Se elige `argon2` por ser la librería que nombra la arquitectura (`Argon2PasswordHasher`, §5) y traer binarios precompilados. Alternativa: `@node-rs/argon2` o `bcrypt`; se descartan porque el modelo de datos fija Argon2id. El adaptador `Argon2PasswordHasher` y el puerto `PasswordHasher` los crea E1-1.4 en `src/`; para evitar que ambos se desvíen, un test de integración (en E1-1.4 o aquí si el adaptador ya existe) verifica que el hash del _seed_ es aceptado por el adaptador. Mientras tanto, el test de este change comprueba el formato `$argon2id$` y la verificación con `argon2.verify`.
6. **`argon2` y `tsx` (vía `esbuild`) traen binarios y _install scripts_**: pnpm los bloquea hasta aprobarlos, así que se añaden a `allowBuilds` de `pnpm-workspace.yaml` lo que haga falta (como ya se hizo con Prisma); se verificará en el apply qué paquetes lo piden. En la imagen (`node:22-slim`, glibc) los binarios precompilados son compatibles; se comprobará en el change de contenedores.
7. **Ejecución.** Script `db:seed` en `apps/api` (`tsx prisma/seed.ts`, sin `build` previo) y destino `db-seed` del `Makefile`. El punto de entrada usa su propio `PrismaClient` (el _seed_ no arranca Nest) y lo desconecta siempre al terminar. Salida: una línea por usuaria con su `username` y si se creó, actualizó o quedó igual; nunca contraseñas ni hashes (A09).
8. **Tests de integración (TDD, primero rojos):** `test/integration/seed.int-spec.ts` con el arnés existente: dos usuarias y `id` fijos, ejecutar dos veces deja las mismas filas y el mismo hash, hash `$argon2id$` que verifica y no contiene la contraseña, cada usuaria con su contraseña, rotación de una sola contraseña, recuperación tras vaciar `app_user`. `test/seed-config.spec.ts` (unitario, sin base): variables ausentes o vacías, mensajes que las nombran. Un test del punto de entrada lo ejecuta como proceso hijo (`tsx prisma/seed.ts`) y comprueba que el error de configuración no escribe en la base y que la salida no contiene secretos; así también se prueba el mismo comando que usará la imagen.
9. **Capas.** El _seed_ está fuera de `src/` (en `prisma/`), así que no toca `domain/` ni `application/` y la regla de ESLint existente no necesita cambios. Hay que comprobar en el apply que `tsc --noEmit` (`make typecheck`) y ESLint cubren `prisma/seed.ts` o dejarlos conscientemente fuera.

## Risks / Trade-offs

- [`tsx` en producción añade `esbuild` (un binario nativo) a la imagen final] → es un coste de tamaño aceptado por la propietaria; `check-image.sh` seguirá pasando. Si más adelante se quisiera una imagen mínima, se puede mover el _seed_ a una imagen o etapa aparte.
- [`prisma/seed.ts` no puede reutilizar código de `src/`] → el _seed_ solo depende de `@prisma/client` y `argon2`; el riesgo de que su hash y el del adaptador de E1-1.4 se desvíen se cubre con el test de compatibilidad de la decisión 5.
- [Una contraseña en el entorno con espacios o símbolos] → se usa tal cual, sin recortarla; solo se rechaza la vacía.
- [Hash de 64 MiB por usuaria ralentiza los tests] → son dos hashes por ejecución del _seed_; aceptable. Si el tiempo molestara, los tests pueden pasar parámetros más bajos al adaptador, nunca el _seed_ real.
- [El `username` fijo es la clave del `upsert`: si alguien crea otra usuaria `demo` a mano, el _seed_ la adopta] → es el comportamiento buscado para recuperar el volumen; no hay alta de usuarias en el producto (RF-1).
- [E4-1.1 y E5-1.1 amplían el _seed_] → deben ampliar el mismo `prisma/seed.ts` y no crear otro.

## Migration Plan

1. Aplicar el change en una rama `feature/…` (no en `main`).
2. Con `postgres` levantado y `SEED_USER1_PASSWORD` y `SEED_USER2_PASSWORD` solo en el `.env` local (git-ignorado): `make db-migrate`, `make db-seed`; repetir `make db-seed` y comprobar que no cambia nada.
3. Retroceso: no hay migración nueva; basta con revertir el commit y vaciar `app_user` si se quiere.

## Open Questions

- Ninguna que cambie los requisitos. Las contraseñas de `demo` y `demo2` las facilita la propietaria fuera del repositorio cuando haga falta ejecutar el _seed_ a mano; los tests no las necesitan.
