import { Prisma, PrismaClient, type TaskStatus } from "@prisma/client";
import * as argon2 from "argon2";
import { readSeedConfig, type SeedConfig } from "./seed-config";

// Standalone on purpose: the api image has no `src/`, so the seed must not
// import from it.

/** Fixed identifiers: identical in every environment (modelo-de-datos §9). */
export const SEED_USERS = {
  demo: { id: "a757d64a-3e97-4f3c-96eb-6f6d19bc18e1", username: "demo" },
  demo2: { id: "1a415399-a26e-4a87-8211-8468207fa747", username: "demo2" },
} as const;

/** Fictional objectives, with fixed identifiers like the users. */
export const SEED_OBJECTIVES = [
  {
    owner: "demo",
    id: "6b975d6e-fce7-4003-88f0-d8d05ea4c02a",
    title: "Reducir el tiempo de respuesta",
    description:
      "Atender antes las incidencias que llegan al equipo y dejar escrita la solución",
    measurement:
      "Mediana de primera respuesta por debajo de 4 horas laborables",
  },
  {
    owner: "demo",
    id: "6ab5d371-d1a5-4260-a17e-acef32e12069",
    title: "Compartir conocimiento con el equipo",
  },
  {
    owner: "demo2",
    id: "5aefe958-cd94-465a-9ba9-bd27f649d595",
    title: "Mejorar la documentación interna",
  },
] as const;

/** Fictional skills of `demo`. The seed cannot use the domain normalizer. */
export const SEED_SKILLS = [
  {
    id: "da916a02-a393-46c5-bd7c-b525b13f8dbc",
    name: "Automatización",
    nameKey: "automatización",
  },
  {
    id: "384491af-940c-4ba5-839b-b3bc91c2050b",
    name: "PostgreSQL",
    nameKey: "postgresql",
  },
  {
    id: "58946463-db9a-4c6e-9499-b8abf66483ff",
    name: "Documentación",
    nameKey: "documentación",
  },
] as const;

type SkillKey = (typeof SEED_SKILLS)[number]["nameKey"];

interface SeedTask {
  owner: keyof typeof SEED_USERS;
  number: number;
  id: string;
  title: string;
  status: TaskStatus;
  completedOn?: string;
  objectiveId?: string;
  skills: readonly SkillKey[];
  outcome?: string;
  evidence?: string;
  isAchievement?: boolean;
}

const [responseTime, sharing, documentation] = SEED_OBJECTIVES.map((o) => o.id);

export const SEED_TASKS: readonly SeedTask[] = [
  {
    owner: "demo",
    number: 1,
    id: "a2e83887-192f-42ae-aba3-93b0943876ec",
    title: "Automatizar la comprobación de las copias",
    status: "COMPLETED",
    completedOn: "2026-02-10",
    objectiveId: responseTime,
    skills: ["automatización", "postgresql"],
    outcome:
      "Las copias se comprueban solas cada noche y los fallos se detectan el mismo día",
    evidence: "https://example.com/informe-copias",
    isAchievement: true,
  },
  {
    owner: "demo",
    number: 2,
    id: "1d4f4ee7-d5cb-42e5-9c78-d82605ab8696",
    title: "Preparar una guía de incidencias frecuentes",
    status: "IN_PROGRESS",
    objectiveId: sharing,
    skills: ["documentación"],
  },
  {
    owner: "demo",
    number: 3,
    id: "25b4c8bf-11c1-4bbb-b5b7-8cb57c05977a",
    title: "Revisar los avisos de monitorización",
    status: "PAUSED",
    objectiveId: responseTime,
    skills: ["automatización"],
  },
  {
    owner: "demo",
    number: 4,
    id: "2d0d06fa-7cd9-4a93-9b1e-34884294ed9d",
    title: "Ordenar las plantillas del equipo",
    status: "COMPLETED",
    completedOn: "2026-02-05",
    skills: [],
  },
  {
    owner: "demo",
    number: 5,
    id: "3658e620-fcef-4ab1-a457-860af2041ee5",
    title: "Explorar un tablero de métricas",
    status: "IN_PROGRESS",
    skills: [],
  },
  {
    owner: "demo2",
    number: 1,
    id: "5e2e6171-0dcf-4541-8ac9-a6ef9656ff3f",
    title: "Actualizar el índice de la documentación",
    status: "IN_PROGRESS",
    objectiveId: documentation,
    skills: [],
  },
];

interface SeedEntryItem {
  id: string;
  task: number;
  status: TaskStatus;
  note: string;
  changedObjective?: boolean;
  changedSkills?: boolean;
  changedOutcome?: boolean;
  changedEvidence?: boolean;
  changedAchievement?: boolean;
}

interface SeedEntry {
  owner: keyof typeof SEED_USERS;
  id: string;
  date: string;
  /** In saving order: the index is the item position. */
  items: readonly SeedEntryItem[];
}

export const SEED_ENTRIES: readonly SeedEntry[] = [
  {
    owner: "demo",
    id: "81cb2c48-04e5-44aa-9303-17e847b3f636",
    date: "2026-02-03",
    items: [
      {
        id: "01b253b0-4f0c-45f6-a126-ceef67bc28f7",
        task: 1,
        status: "IN_PROGRESS",
        note: "Primera versión del script de comprobación",
        changedObjective: true,
        changedSkills: true,
      },
      {
        id: "378e6621-88ff-45e6-bf69-208a0966053b",
        task: 2,
        status: "IN_PROGRESS",
        note: "Lista de las incidencias más repetidas",
        changedObjective: true,
        changedSkills: true,
      },
    ],
  },
  {
    owner: "demo",
    id: "d7488894-753f-453a-8ded-12fe9bb34b28",
    date: "2026-02-05",
    items: [
      {
        id: "d7c8f3d7-dea4-408f-b255-a2b391ffbb2c",
        task: 3,
        status: "IN_PROGRESS",
        note: "Repaso de los avisos que nadie atiende",
        changedObjective: true,
        changedSkills: true,
      },
      {
        id: "7af84568-9095-47da-9d5f-83304f915ddb",
        task: 4,
        status: "COMPLETED",
        note: "",
      },
    ],
  },
  {
    owner: "demo",
    id: "2e12d27c-5716-4cfa-8e93-475baee1cf70",
    date: "2026-02-10",
    items: [
      {
        id: "04dd8ac4-ba36-4fa4-9810-5f90caf0e129",
        task: 1,
        status: "COMPLETED",
        note: "Comprobación en marcha y documentada",
        changedOutcome: true,
        changedEvidence: true,
        changedAchievement: true,
      },
      {
        id: "d942246e-feec-4325-9fa6-45df64a98bc2",
        task: 2,
        status: "IN_PROGRESS",
        note: "Redactados los tres primeros casos",
      },
    ],
  },
  {
    owner: "demo",
    id: "56302cdc-1874-4f71-8f09-f8a7e627dc14",
    date: "2026-02-12",
    items: [
      {
        id: "c3de22ee-88e0-4459-94fd-035429c73053",
        task: 3,
        status: "PAUSED",
        note: "A la espera de decidir qué avisos se retiran",
      },
    ],
  },
  {
    owner: "demo2",
    id: "94896770-824e-4300-9226-e88507ce61a2",
    date: "2026-02-03",
    items: [
      {
        id: "ca8d2a28-6083-4953-a194-05a4b7a8f738",
        task: 1,
        status: "IN_PROGRESS",
        note: "Revisados los primeros apartados",
        changedObjective: true,
      },
    ],
  },
];

export type SeedOutcome = "created" | "updated" | "unchanged";

export interface SeedResult {
  username: string;
  outcome: SeedOutcome;
}

async function seedUser(
  prisma: PrismaClient,
  user: { id: string; username: string },
  password: string,
): Promise<{ id: string; outcome: SeedOutcome }> {
  const existing = await prisma.appUser.findUnique({
    where: { username: user.username },
    select: { id: true, passwordHash: true },
  });
  // Argon2 salts every hash, so hashing again would change the row on each run:
  // only write when the stored hash no longer matches the password.
  if (existing && (await argon2.verify(existing.passwordHash, password))) {
    return { id: existing.id, outcome: "unchanged" };
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const { id } = await prisma.appUser.upsert({
    where: { username: user.username },
    create: { id: user.id, username: user.username, passwordHash },
    update: { passwordHash },
    select: { id: true },
  });
  return { id, outcome: existing ? "updated" : "created" };
}

type UserIds = Record<keyof typeof SEED_USERS, string>;

/** A calendar date as Prisma expects it for a `date` column: UTC midnight. */
const calendarDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Returns the actual owner of each seeded objective, by objective id. */
async function seedObjectives(
  prisma: PrismaClient,
  userIds: UserIds,
): Promise<Map<string, string>> {
  const owners = new Map<string, string>();
  for (const { owner, ...objective } of SEED_OBJECTIVES) {
    const { userId } = await prisma.objective.upsert({
      where: { id: objective.id },
      create: { ...objective, userId: userIds[owner] },
      // Empty on purpose: the seed runs on every deployment and must never
      // revert what a user has edited.
      update: {},
      select: { userId: true },
    });
    owners.set(objective.id, userId);
  }
  return owners;
}

// Skill links and entry items are created only together with their parent, in
// one transaction. An existing task or entry is never completed: whatever the
// user removed from it must stay removed. Tasks, skills and entries are looked
// up by their natural key, so a row the user already has is reused, not
// duplicated; the fixed id is only used to create.

async function findOrCreateSkill(
  tx: Prisma.TransactionClient,
  userId: string,
  nameKey: SkillKey,
): Promise<string> {
  const skill = SEED_SKILLS.find((s) => s.nameKey === nameKey)!;
  const { id } = await tx.skill.upsert({
    where: { userId_nameKey: { userId, nameKey } },
    create: { ...skill, userId },
    update: {},
    select: { id: true },
  });
  return id;
}

async function seedTask(
  prisma: PrismaClient,
  userId: string,
  objectiveOwners: Map<string, string>,
  { skills, completedOn, objectiveId, ...task }: Omit<SeedTask, "owner">,
): Promise<string> {
  const existing = await prisma.task.findUnique({
    where: { userId_number: { userId, number: task.number } },
    select: { id: true },
  });
  if (existing) return existing.id;

  return prisma.$transaction(async (tx) => {
    const { id } = await tx.task.create({
      data: {
        ...task,
        userId,
        completedOn: completedOn ? calendarDate(completedOn) : null,
        // Linking to another user's objective would break the foreign key.
        objectiveId:
          objectiveId && objectiveOwners.get(objectiveId) === userId
            ? objectiveId
            : null,
      },
      select: { id: true },
    });
    for (const [position, nameKey] of skills.entries()) {
      const skillId = await findOrCreateSkill(tx, userId, nameKey);
      await tx.taskSkill.create({
        data: { taskId: id, skillId, userId, position },
      });
    }
    return id;
  });
}

async function seedEntry(
  prisma: PrismaClient,
  userId: string,
  taskIds: Map<number, string>,
  { id, date, items }: SeedEntry,
): Promise<void> {
  const entryDate = calendarDate(date);
  const existing = await prisma.entry.findUnique({
    where: { userId_entryDate: { userId, entryDate } },
    select: { id: true },
  });
  if (existing) return;

  await prisma.$transaction([
    prisma.entry.create({ data: { id, userId, entryDate } }),
    prisma.entryItem.createMany({
      data: items.map(({ task, ...item }, position) => ({
        ...item,
        entryId: id,
        taskId: taskIds.get(task)!,
        userId,
        position,
      })),
    }),
  ]);
}

async function seedDiary(
  prisma: PrismaClient,
  userIds: UserIds,
  objectiveOwners: Map<string, string>,
): Promise<void> {
  // Task numbers are per user.
  const taskIds = { demo: new Map(), demo2: new Map() } as Record<
    keyof typeof SEED_USERS,
    Map<number, string>
  >;
  for (const { owner, ...task } of SEED_TASKS) {
    const userId = userIds[owner];
    taskIds[owner].set(
      task.number,
      await seedTask(prisma, userId, objectiveOwners, task),
    );
  }
  for (const entry of SEED_ENTRIES) {
    await seedEntry(prisma, userIds[entry.owner], taskIds[entry.owner], entry);
  }
}

/** Idempotent: running it again leaves the same rows. */
export async function runSeed(
  prisma: PrismaClient,
  config: SeedConfig,
): Promise<SeedResult[]> {
  const demo = await seedUser(prisma, SEED_USERS.demo, config.demoPassword);
  const demo2 = await seedUser(prisma, SEED_USERS.demo2, config.demo2Password);
  const userIds = { demo: demo.id, demo2: demo2.id };
  const objectiveOwners = await seedObjectives(prisma, userIds);
  await seedDiary(prisma, userIds, objectiveOwners);
  return [
    { username: SEED_USERS.demo.username, outcome: demo.outcome },
    { username: SEED_USERS.demo2.username, outcome: demo2.outcome },
  ];
}

async function main(): Promise<void> {
  let config: SeedConfig;
  try {
    config = readSeedConfig(process.env);
  } catch (error) {
    console.error(`seed: ${(error as Error).message}`);
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    for (const { username, outcome } of await runSeed(prisma, config)) {
      console.log(`seed: ${username} ${outcome}`);
    }
  } catch (error) {
    // Name the failure type only: the message could echo connection details.
    console.error(`seed: failed (${(error as Error).name})`);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  void main();
}
