import { z } from "zod";

export const StepSchema = z.object({
  stepIndex: z.number(),
  description: z.string(),
  command: z.string(),
  status: z.enum(["passed", "failed", "running", "pending"]),
  screenshotUrl: z.string(),
  durationFrames: z.number().min(30),
  errorMessage: z.string().nullable().optional(),
});

export const TestRunCompositionSchema = z.object({
  testName: z.string(),
  testId: z.string(),
  baseUrl: z.string().nullable().optional(),
  steps: z.array(StepSchema),
  totalFrames: z.number(),
});

export type StepProps = z.infer<typeof StepSchema>;
export type TestRunProps = z.infer<typeof TestRunCompositionSchema>;
