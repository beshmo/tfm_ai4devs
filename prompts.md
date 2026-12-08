> Detalla en esta sección los prompts principales utilizados durante la creación del proyecto, que justifiquen el uso de asistentes de código en todas las fases del ciclo de vida del desarrollo. Esperamos un máximo de 3 por sección, principalmente los de creación inicial o los de corrección o adición de funcionalidades que consideres más relevantes.
> Puedes añadir adicionalmente la conversación completa como link o archivo adjunto si así lo consideras

---

**Herramientas**

- Claude Code

**Modelos**

- Opus 5.5 para análisis, diseño y documentación
- Sonnet 5.5 para mejora de prompts y revisión de documentación

**Contexto avanzado**

- CLAUDE.md: el CLAUDE.md de la raíz recoge el estado del proyecto, el stack, las herramientas, el flujo OpenSpec y los estándares (TDD, Clean Architecture, OWASP Top 10, idioma, commits y ramas). .claude/CLAUDE.md indica cuándo usar CodeGraph, y AGENTS.md remite al CLAUDE.md raíz para otros agentes.
- Rules: los estándares están en docs/base-standards.md, resumidos en CLAUDE.md, y el contexto para OpenSpec está en openspec/config.yaml. No se usa .claude/rules/. Algunas reglas se aplican de forma automática:
  - Permisos (.claude/settings.json): impiden que Claude edite prompts.md y los documentos de docs/propuesta/.
  - Hook de Claude Code: bloquea los git commit en main.
  - Hooks de Husky: pre-commit ejecuta los tests (aún sin configurar) y lint-staged; commit-msg rechaza el trailer Co-Authored-By.
- Subagentes: product-agent (modelo Opus) redacta y revisa la documentación de producto y su coherencia: alcance, PRD, backlog, historias, tickets, modelo de datos y API. Tiene fuentes de verdad, reglas inviolables y herramientas limitadas a lectura, búsqueda y edición; no escribe código de aplicación.
- Skills:
  - Propias: alcance-mvp, prd-mvp y backlog-mvp, con el procedimiento para generar cada documento desde su plantilla (docs/templates/). Están asignadas a product-agent.
  - OpenSpec: seis skills openspec-* (explore, propose, apply, verify, sync y archive) para el desarrollo guiado por especificaciones.
- Comandos: /alcance, /prd y /backlog delegan en product-agent; /opsx:* da acceso al flujo OpenSpec.
- MCP y plugins: servidor MCP CodeGraph (.mcp.json) y plugin security-guidance, configurados en el proyecto. A nivel de usuario hay otros plugins habilitados, como superpowers, context7, playwright y commit-commands.

---

## Índice

1. [Descripción general del producto](#1-descripción-general-del-producto)
2. [Arquitectura del sistema](#2-arquitectura-del-sistema)
3. [Modelo de datos](#3-modelo-de-datos)
4. [Especificación de la API](#4-especificación-de-la-api)
5. [Historias de usuario](#5-historias-de-usuario)
6. [Tickets de trabajo](#6-tickets-de-trabajo)
7. [Pull requests](#7-pull-requests)

---

## 1. Descripción general del producto

**Prompt 1:** /alcance define el alcance del producto y sus funcionalidades principales a partir de la propuesta de dominio y la interfaz de usuario

**Prompt 2:** /prd genera el PRD del MVP a partir del alcance y de la propuesta de dominio y la interfaz de usuario

**Prompt 3:** /prd realiza una revisión para detectar inconsistencias con evidencias claras que van a afectar durante la implementación, para cada evidencia clara indica los RF/RNF afectados y solución recomendada, si no ves evidencias claras y objetivas no lo incluyas en el informe

---

## 2. Arquitectura del Sistema

### **2.1. Diagrama de arquitectura:**

**Prompt 1:** diseña la arquitectura, componentes, diagrama, etc. de la aplicación descrita en docs/prd/mvp.md Escribe la arquitectura, y los componentes principales de la aplicación, dentro del fichero
docs/arquitectura.md

**Prompt 2:** revisa los diagramas de arquitectura de docs/arquitectura.md y el del README (§2.1). Contrástalos entre sí, con el texto de ambos documentos, con docs/adr/0001 y 0002, con docs/modelo-de-datos.md y con docs/api/openapi.yaml.

**Prompt 3:** corrige los diagramas de arquitectura de docs/arquitectura.md y del README (§2.1), y el texto relacionado, con estos criterios:

- packages/shared: dominio y aplicación solo pueden importar un submódulo puro (CalendarDate, Period, TaskStatus), sin zod, DTO ni dependencias de framework. Dibuja esa dependencia, ajusta la regla de límites de importación y define cada tipo en un único sitio.

### **2.2. Descripción de componentes principales:**

**Prompt 1:** revisa el diseño de componentes de docs/arquitectura.md (§5, §6, §7 y §10) y la tabla de componentes del README (§2.2). Contrástalo con docs/prd/mvp.md, docs/modelo-de-datos.md, docs/api/openapi.yaml, docs/backlog y los ADR.

**Prompt 2:** Corrige en la documentación dos fallos del diseño de integridad del registro diario. Antes de editar, contrasta cada punto con RF-10, RF-12, RF-14, RF-23 y RF-24 de docs/prd/mvp.md. Si alguno contradice el PRD o una decisión aceptada, para y pregúntame.

1. Recálculo del estado de la tarea. El diseño reproyecta siempre el estado desde la entrada más reciente y puede borrar un cambio hecho en Tareas. Debe cumplir estas reglas:
   - Al guardar o editar, el estado del elemento y la fecha de finalización solo se aplican si ninguna entrada posterior menciona la tarea (RF-12).
   - Al eliminar una entrada o quitar un elemento, solo se recalcula si era la mención más reciente de la tarea y queda alguna otra. Si no, el estado y la fecha de finalización no cambian (RF-14).
   - Rellenar una fecha pasada o eliminar una mención antigua nunca revierte un cambio hecho desde Tareas (RF-23).
     Corrige docs/arquitectura.md (§5.3, §5.4 y D-4), docs/modelo-de-datos.md (§7.2) y docs/api/openapi.yaml (PATCH y DELETE de /entries/{date}). En §7.2, la comprobación debe hacerse antes de borrar las filas. Como D-4 está aprobada, redacta un borrador de ADR con el siguiente número libre y la plantilla de docs/templates, en estado Propuesta, y no des la decisión por aceptada.

2. Marcas changedFields. Asigna a un único componente de dominio el cálculo de las marcas y separa dos operaciones:
   - Fusión (PUT): concatena notas, y cada marca es «anterior O nueva».
   - Reemplazo (PATCH): sustituye notas; un elemento conservado mantiene sus marcas y suma las nuevas; un elemento quitado pierde las suyas.
     Las marcas se calculan con el valor que tenía la tarea antes de aplicar el elemento. Actualiza docs/arquitectura.md (§5.1, §5.3, §5.4 y §10), docs/modelo-de-datos.md si hace falta y el ticket 2 del README (§6), incluido su plan de tests.

Antes de editar, pregúntame y no decidas por mí:
a) Si corrijo solo la nota de la entrada más reciente de una tarea que después cambié desde Tareas, ¿el estado guardado en esa entrada pisa el de la tarea?
b) ¿Cambiar solo el orden de las competencias cuenta como «cambiado» (RF-12, DM-6)?

Añade a docs/arquitectura.md, en la estrategia de pruebas o junto a las reglas, una tabla de casos de test para TDD con datos concretos: estado inicial, acción y resultado esperado. Incluye al menos: eliminar una mención antigua tras completar desde Tareas; rellenar una fecha pasada tras completar desde Tareas; eliminar la mención más reciente; eliminar la única mención; fusionar conservando una marca previa; editar conservando un elemento; quitar un elemento con marcas.

Haz solo estos cambios. No edites docs/prd, prompts.md ni otros hallazgos pendientes, y no hagas commit. Al terminar, busca contradicciones con el resto de documentos, resume los cambios por punto y di qué has verificado y qué no.

Por qué está así:

- Preguntas a) y b): RF-12 dice que el estado elegido se aplica si no hay menciones posteriores. Leído al pie de la letra, en a) corregir una errata de la nota puede revertir un cambio hecho en Tareas. En b) el PRD no dice si el orden importa.
- ADR en «Propuesta»: la arquitectura exige un ADR propio para cambiar D-4, y tú decides si se acepta.
- Tabla de casos: deja listos los tests antes de escribir código, como pide la norma de TDD.

Los bloqueos al borrar (hallazgo 7) también tocan md §7.2, pero los he dejado fuera para que este cambio sea revisable por separado.

**Prompt 3:** Acepto el ADR-0003, márcalo como Aceptada, lleva al PRD las respuestas a) y b) y alinea los documentos listados.

### **2.3. Descripción de alto nivel del proyecto y estructura de ficheros**

**Prompt 1:** Crea un plan para el esqueleto de carpetas del monorepo del proyecto "Diario de trabajo",
siguiendo la sección 4 de docs/arquitectura.md y usa openspec para generar la estructura de carpetas y ficheros iniciales package.json, pnpm-workspace.yaml.

**Prompt 2:** /openspec-propose monorepo-structure

**Prompt 3:** /openspec-verify-change

### **2.4. Infraestructura y despliegue**

**Prompt 1:** Prepara un plan para documentar la infraestructura y despliegue en DOKS: manifiestos de Kubernetes en deploy/k8s y procedimiento de despliegue manual, y utiliza openspec para generar el cambio con la estructura base.

**Prompt 2:** /openspec-propose add-container-images-compose-ci

**Prompt 3:** /openspec-verify-change

### **2.5. Seguridad**

**Prompt 1:**

**Prompt 2:**

**Prompt 3:**

### **2.6. Tests**

**Prompt 1:**

**Prompt 2:**

**Prompt 3:**

---

### 3. Modelo de Datos

**Prompt 1:** define y documenta el modelo de datos (técnico) — traduce docs/modelo/dominio.md al esquema real (tablas/colecciones) con la arquitectura ya definida en docs/arquitectura.md

**Prompt 2:** Revisa el modelo de datos técnico de docs/modelo-de-datos.md y el del README (§3.1 y §3.2). Contrástalos entre sí y con docs/prd/mvp.md, docs/modelo/dominio.md, docs/modelo/informe.md, docs/arquitectura.md, docs/adr, docs/api/openapi.yaml, los tickets de docs/backlog y los del README (§6). Solo informa: no edites nada ni hagas commit.

**Prompt 3:** Corrige A1, A2 (con ADR)

---

### 4. Especificación de la API

**Prompt 1:** define y documenta la especificación de la API — necesita arquitectura y modelo de datos para definir endpoints y payloads coherentes

**Prompt 2:** ! pnpm dlx --package=@redocly/cli redocly lint docs/api/openapi.yaml

**Prompt 3:** Revisa la especificación de la API de docs/api/openapi.yaml y la del README (§4). Contrástalas entre sí y con docs/prd/mvp.md, docs/arquitectura.md (§5, §6, §7, §9 y §11), docs/modelo-de-datos.md, docs/modelo/interfaz.md, docs/modelo/informe.md, docs/adr, las historias y tickets de docs/backlog y los del README (§6). Solo informa: no edites nada ni hagas commit.

---

### 5. Historias de Usuario

**Prompt 1:** /backlog crea las historias de usuario

**Prompt 2:** ayudame a resolver los dos huecos reales que el agente encontró en el PRD que bloquean una historia y necesitan mi decisión

**Prompt 3:** documenta 3 historias de usuario principales en el punto 5 del README

---

### 6. Tickets de Trabajo

**Prompt 1:** /backlog crea los tickets de trabajo (backend, frontend, BD)

**Prompt 2:** Revisa los tickets de trabajo de docs/backlog (E1-1, E5-1, E4-1, E2-1 y E3-1) y los tres del README (§6). Contrástalos entre sí y con los criterios de aceptación de sus historias, docs/backlog/backlog-mvp.md (Definition of Done común, bloqueos y orden), docs/prd/mvp.md, docs/arquitectura.md, docs/modelo-de-datos.md, docs/api/openapi.yaml, docs/modelo/interfaz.md, docs/adr y docs/base-standards.md. Comprueba que cada criterio esté cubierto por algún ticket, que cada ticket quepa en una sesión y tenga un DoD verificable, y que las dependencias sean coherentes. En los del README, comprueba además que el detalle baste para desarrollarlos de inicio a fin. Da los hallazgos por gravedad, con archivo y línea, evidencia y corrección propuesta; separa los que necesiten una decisión mía. Solo informa: no edites nada ni hagas commit.

**Prompt 3:**

---

### 7. Pull Requests

**Prompt 1:** Crea la pull request de la especificación de la API (rama chore/api-specification) hacia main. Antes de abrirla, pasa Prettier y redocly lint a docs/api/openapi.yaml, y comprueba que todas las $ref resuelven y que los ejemplos validan contra sus esquemas. Corrige los avisos del lint en un commit aparte; si dejas alguno, dilo y explica por qué.

**Prompt 2:**

**Prompt 3:**
