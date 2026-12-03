// Validation for shipment import HTTP route inputs.
// It contains no workflow rules or file parsing.

import { columnMappingSchema } from "@freight-desk/shared";
import { z } from "zod";

export const importIdParams = z.object({ id: z.string().uuid() });
export const importNameQuery = z.object({ name: z.string().min(1).max(200) });
export const importProcessBody = z
  .object({ mapping: columnMappingSchema, format: z.enum(["csv", "xlsx"]) })
  .strict();
export const importPreviewBody = z
  .object({ mapping: columnMappingSchema })
  .strict();
export const rememberMappingBody = z
  .object({
    name: z.string().min(1).max(100),
    mapping: columnMappingSchema,
  })
  .strict();
