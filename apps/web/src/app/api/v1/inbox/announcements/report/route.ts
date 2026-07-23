import { z } from "zod";
import { json, parseBody, withApiGuard } from "@/lib/api";
import { logger } from "@/lib/logger";

const reportSchema = z
  .object({
    announcementId: z.string().uuid(),
    reason: z.enum(["spam", "malformed", "abuse", "other"]),
  })
  .strict();

/** Operational hook only; it never accepts ciphertext, recipient data, or secrets. */
export const POST = withApiGuard("inbox-announcement-report", 10, async (req) => {
  const parsed = await parseBody(req, reportSchema, 1_024);
  if (!parsed.ok) return parsed.response;
  logger.warn(parsed.data, "Inbox announcement abuse report received");
  return json({ received: true }, 202);
});
