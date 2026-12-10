// Zod input/output of the statistics procedures. The sample bounds are the domain's; the contract only fixes the
// shape and bounds the size of what reaches it.
import { z } from "zod";

export const computeSummaryInput = z.object({
  values: z.array(z.number()).max(10_000, "At most 10000 values."),
});

export const listSummariesInput = z
  .object({ limit: z.number().int().min(1, "Limit must be at least 1.").max(100, "Limit must be at most 100.").optional() })
  .optional();

export const summaryRecordOutput = z.object({
  id: z.string(),
  count: z.number().int(),
  mean: z.number(),
  min: z.number(),
  max: z.number(),
  stdev: z.number(),
  createdAt: z.string(),
});

export const summaryListOutput = z.array(summaryRecordOutput);
