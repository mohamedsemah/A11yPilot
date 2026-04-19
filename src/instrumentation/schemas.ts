import { z } from "zod";
import { InstrumentationEventSchema, RuntimeLogEntrySchema } from "@/shared/schemas";

export const InstrumentationExportSchema = z.object({
  exportedAt: z.number(),
  schemaVersion: z.literal(2),
  events: z.array(InstrumentationEventSchema),
  runtimeLogs: z.array(RuntimeLogEntrySchema).default([])
});

export type InstrumentationExport = z.infer<typeof InstrumentationExportSchema>;
