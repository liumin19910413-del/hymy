import { describe, expect, it } from "vitest";

import {
  AI_MEMBER_SYSTEM_URL,
  createAiMemberSystemLoginUrl
} from "./ai-member-system-login.js";

describe("AI member system login URL", () => {
  it("opens the configured Hengyi member system directly", () => {
    const url = createAiMemberSystemLoginUrl({ token: "token with symbols/+", zoneId: "1" });

    expect(url).toBe(AI_MEMBER_SYSTEM_URL);
  });

  it("does not require a salon token for the direct destination", () => {
    expect(createAiMemberSystemLoginUrl({})).toBe(AI_MEMBER_SYSTEM_URL);
  });
});
