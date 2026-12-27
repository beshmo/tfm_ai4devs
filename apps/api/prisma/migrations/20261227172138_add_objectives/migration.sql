-- CreateTable
CREATE TABLE "objective" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(2000),
    "measurement" VARCHAR(2000),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "objective_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "objective_user_id_idx" ON "objective"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "objective_id_user_id_key" ON "objective"("id", "user_id");

-- AddForeignKey
ALTER TABLE "objective" ADD CONSTRAINT "objective_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Added by hand (Prisma cannot express CHECK constraints): a mandatory title cannot be blank.
ALTER TABLE "objective" ADD CONSTRAINT "objective_title_not_blank" CHECK (btrim("title") <> '');
