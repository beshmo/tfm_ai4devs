import { z } from "zod";

// Mirrors the objective schemas of docs/api/openapi.yaml.

// PostgreSQL rejects NUL in text and cannot store a lone surrogate (\p{Cs}).
const STORABLE = /^[^\0\p{Cs}]*$/u;
const STORABLE_MESSAGE = "Must not contain NUL or lone surrogates";

// `max()` counts code points, like `varchar(n)`, and runs on the trimmed text.
const text = (max: number) =>
  z.string().trim().max(max).regex(STORABLE, STORABLE_MESSAGE);

const title = text(200).min(1);
const optionalText = text(2000).nullable().optional();

export const CreateObjectiveRequestSchema = z.strictObject({
  title,
  description: optionalText,
  measurement: optionalText,
});
export type CreateObjectiveRequest = z.infer<
  typeof CreateObjectiveRequestSchema
>;

export const UpdateObjectiveRequestSchema = z
  .strictObject({
    title: title.optional(),
    description: optionalText,
    measurement: optionalText,
  })
  .refine(
    (body) => Object.values(body).some((value) => value !== undefined),
    "At least one field is required",
  );
export type UpdateObjectiveRequest = z.infer<
  typeof UpdateObjectiveRequestSchema
>;

// `guid`, not `uuid`: PostgreSQL also accepts non-standard versions and variants.
export const ObjectiveIdParamSchema = z.strictObject({ id: z.guid() });
export type ObjectiveIdParam = z.infer<typeof ObjectiveIdParamSchema>;

const counter = z.int().min(0);

export const ObjectiveSchema = z.strictObject({
  id: z.guid(),
  title: z.string(),
  description: z.string().nullable(),
  measurement: z.string().nullable(),
  archived: z.boolean(),
  counts: z.strictObject({
    tasks: counter,
    completed: counter,
    achievements: counter,
  }),
});
export type Objective = z.infer<typeof ObjectiveSchema>;

export const ObjectiveListSchema = z.strictObject({
  items: z.array(ObjectiveSchema),
});
export type ObjectiveList = z.infer<typeof ObjectiveListSchema>;
