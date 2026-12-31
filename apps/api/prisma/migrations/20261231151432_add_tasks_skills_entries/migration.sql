-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('IN_PROGRESS', 'PAUSED', 'COMPLETED');

-- CreateTable
CREATE TABLE "task" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "status" "task_status" NOT NULL DEFAULT 'IN_PROGRESS',
    "completed_on" DATE,
    "objective_id" UUID,
    "outcome" VARCHAR(4000),
    "evidence" VARCHAR(4000),
    "is_achievement" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "skill" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "name_key" VARCHAR(60) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_skill" (
    "task_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "task_skill_pkey" PRIMARY KEY ("task_id","skill_id")
);

-- CreateTable
CREATE TABLE "entry" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "entry_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entry_item" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entry_id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "status" "task_status" NOT NULL,
    "changed_objective" BOOLEAN NOT NULL DEFAULT false,
    "changed_skills" BOOLEAN NOT NULL DEFAULT false,
    "changed_outcome" BOOLEAN NOT NULL DEFAULT false,
    "changed_evidence" BOOLEAN NOT NULL DEFAULT false,
    "changed_achievement" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "entry_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "task_user_id_completed_on_idx" ON "task"("user_id", "completed_on");

-- CreateIndex
CREATE INDEX "task_objective_id_idx" ON "task"("objective_id");

-- CreateIndex
CREATE UNIQUE INDEX "task_user_id_number_key" ON "task"("user_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "task_id_user_id_key" ON "task"("id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "skill_user_id_name_key_key" ON "skill"("user_id", "name_key");

-- CreateIndex
CREATE UNIQUE INDEX "skill_id_user_id_key" ON "skill"("id", "user_id");

-- CreateIndex
CREATE INDEX "task_skill_skill_id_idx" ON "task_skill"("skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "entry_user_id_entry_date_key" ON "entry"("user_id", "entry_date");

-- CreateIndex
CREATE UNIQUE INDEX "entry_id_user_id_key" ON "entry"("id", "user_id");

-- CreateIndex
CREATE INDEX "entry_item_task_id_idx" ON "entry_item"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "entry_item_entry_id_task_id_key" ON "entry_item"("entry_id", "task_id");

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task" ADD CONSTRAINT "task_objective_id_user_id_fkey" FOREIGN KEY ("objective_id", "user_id") REFERENCES "objective"("id", "user_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "skill" ADD CONSTRAINT "skill_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_skill" ADD CONSTRAINT "task_skill_task_id_user_id_fkey" FOREIGN KEY ("task_id", "user_id") REFERENCES "task"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_skill" ADD CONSTRAINT "task_skill_skill_id_user_id_fkey" FOREIGN KEY ("skill_id", "user_id") REFERENCES "skill"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry" ADD CONSTRAINT "entry_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_item" ADD CONSTRAINT "entry_item_entry_id_user_id_fkey" FOREIGN KEY ("entry_id", "user_id") REFERENCES "entry"("id", "user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entry_item" ADD CONSTRAINT "entry_item_task_id_user_id_fkey" FOREIGN KEY ("task_id", "user_id") REFERENCES "task"("id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Added by hand (Prisma cannot express CHECK constraints).
-- A completion date exists if and only if the task is completed.
ALTER TABLE "task" ADD CONSTRAINT "task_completed_on_iff_completed" CHECK (("status" = 'COMPLETED') = ("completed_on" IS NOT NULL));
-- Task numbers start at 1.
ALTER TABLE "task" ADD CONSTRAINT "task_number_positive" CHECK ("number" > 0);
-- Mandatory titles and names cannot be blank, and the comparison key is trimmed.
ALTER TABLE "task" ADD CONSTRAINT "task_title_not_blank" CHECK (btrim("title") <> '');
ALTER TABLE "skill" ADD CONSTRAINT "skill_name_not_blank" CHECK (btrim("name") <> '');
ALTER TABLE "skill" ADD CONSTRAINT "skill_name_key_normalized" CHECK ("name_key" <> '' AND "name_key" = btrim("name_key"));
-- Positions are never negative.
ALTER TABLE "task_skill" ADD CONSTRAINT "task_skill_position_non_negative" CHECK ("position" >= 0);
ALTER TABLE "entry_item" ADD CONSTRAINT "entry_item_position_non_negative" CHECK ("position" >= 0);
