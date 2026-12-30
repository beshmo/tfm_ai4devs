# Design

## Context

Motivación: `proposal.md`; requisitos: `specs/`. Estado de partida:

- `ZodValidationPipe` convierte los problemas de zod en `details` (una entrada por clave desconocida) y lanza `ValidationFailedException`; el filtro copia la lista tal cual. Todas las validaciones de entrada pasan por esa excepción.
- `describeForLog`, en el filtro, registra de un error de Prisma el nombre, `code` o `errorCode` y las posiciones de la traza.
- Dónde está el SQLSTATE, comprobado con Prisma 6.19.3 contra PostgreSQL:

| Caso                            | Error                             | `code`                    | SQLSTATE                                      |
| ------------------------------- | --------------------------------- | ------------------------- | --------------------------------------------- |
| `CHECK` con el cliente tipado   | `PrismaClientUnknownRequestError` | ninguno                   | solo en el mensaje: `PostgresError { code: …` |
| SQL directo                     | `PrismaClientKnownRequestError`   | `P2010`                   | `meta.code`                                   |
| Unicidad, clave ajena, longitud | `PrismaClientKnownRequestError`   | `P2002`, `P2003`, `P2000` | no se expone                                  |

En el primer caso el texto de la usuaria va en `detail`, después del código y con las comillas escapadas (`\"`).

## Goals / Non-Goals

**Goals:** que ninguna validación futura tenga que ocuparse de los límites, y que el registro solo reciba del error valores con formato comprobado.

**Non-Goals:** cambiar qué se valida, el orden de los problemas o el registro de los errores que no son de Prisma.

## Decisions

### 1. Recortar en el constructor de `ValidationFailedException`

El constructor se queda con las 20 primeras entradas y recorta el `path` de cada una. Los dos límites son constantes de ese fichero. `path` se corta por puntos de código (`Array.from`), no con `slice`, que puede partir un emoji; así coincide con `maxLength` de OpenAPI, que también cuenta puntos de código. No se añade ninguna marca de recorte.

`ZodValidationPipe` no cambia. Sigue creando un objeto pequeño por clave desconocida, pero son como mucho los que caben en 100 kB, zod ya ha reunido antes la lista de claves y se descartan al momento. El coste observado era la respuesta, no esos objetos. Limitar también en el pipe duplicaría la regla.

Con zod 4.6.7, los problemas de los campos conocidos van antes que las claves desconocidas del mismo objeto, así que estas no desplazan a aquellos.

`mapApplicationError` construye `details` sin esta excepción para `InvalidObjectiveError`: es una sola entrada con un nombre de campo fijo y no necesita límite.

Alternativa descartada: recortar en el filtro. La excepción seguiría transportando la lista entera y el límite quedaría lejos del tipo al que pertenece.

### 2. De dónde se toma el SQLSTATE

Una función en `all-exceptions.filter.ts` obtiene un candidato según el error:

- `code` `P2010` → `meta.code`.
- `PrismaClientUnknownRequestError` → el valor del primer `PostgresError { code: "…" }` del mensaje.
- Cualquier otro → ninguno.

El candidato solo se registra si es un texto que cumple `^[0-9A-Z]{5}$`. Si el primero no es válido no se busca otro: el segundo podría ser texto de la usuaria.

La búsqueda en el mensaje se limita a ese tipo porque otros, como `PrismaClientValidationError`, citan los argumentos de la llamada sin que haya respuesta de PostgreSQL. Un texto que imite el patrón no se confunde con el código: va detrás del real y, al llevar las comillas escapadas, tampoco cumple el patrón.

La primera línea del registro queda así:

```text
PrismaClientUnknownRequestError SQLSTATE 23514
PrismaClientKnownRequestError P2010 SQLSTATE 23514
PrismaClientKnownRequestError P2002
```

La etiqueta `SQLSTATE` lo distingue del código de Prisma. No se registra el nombre de la restricción: está en el mensaje, que no se registra.

Alternativa descartada: traducir los errores en los repositorios. Obligaría a cada uno a hacerlo, y aquí se trata de fallos no previstos.

### 3. Test de integración con errores reales

Los tests de contrato usan errores imitados y no detectarían un cambio de formato en Prisma. Un test de integración provoca un `CHECK` real (`objective_title_not_blank`) con el cliente tipado y con SQL directo, y pasa esos errores por el filtro en una aplicación mínima con `configureApp` y un controlador de prueba. No usa `POST /api/objectives`, porque el contrato rechaza antes un título en blanco.

### 4. OWASP

- **A03**: el valor extraído solo tiene `0-9` y `A-Z`, así que no permite inyectar líneas en el registro.
- **A04**: la respuesta de error deja de crecer con la petición, también sin sesión.
- **A05**: la respuesta no incluye el SQLSTATE ni ningún otro dato de la base de datos.
- **A09**: el registro permite identificar la clase de fallo sin guardar contenido de la usuaria.
- **A01, A02, A06, A07, A08, A10**: sin efecto. No cambian accesos, credenciales, dependencias ni llamadas salientes.

## Risks / Trade-offs

- [Prisma cambia el formato del mensaje] → se pierde el SQLSTATE, pero no se filtra nada; el test de integración falla y avisa.
- [Quien envía más de 20 errores no ve el resto ni sabe que faltan] → aceptado: al corregir los primeros aparecen los siguientes, y OpenAPI documenta el límite.
- [`maxItems: 20` afecta al esquema `Error` completo, también a `DUPLICATE_TASK_IN_ENTRY`, aún sin implementar] → la historia que lo implemente debe respetar el límite.
- [En listas de objetos (los `items` de una entrada del diario, hasta 50), los problemas de los primeros elementos pueden agotar las 20 entradas y ocultar los de los siguientes] → aceptado: quien implemente esas pantallas debe tratar `details` como parcial o validar antes de enviar.
