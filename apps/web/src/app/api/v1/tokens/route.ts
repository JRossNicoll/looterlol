import { json, withApiGuard } from "@/lib/api";
import { supportedTokens } from "@/lib/tokens";

export const GET = withApiGuard("tokens", 120, async () => {
  return json({ tokens: supportedTokens() });
});
