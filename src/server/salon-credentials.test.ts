import { describe, expect, it } from "vitest";

import {
  boardLoginCredentialCandidates,
  salonCredentialCandidates
} from "../../scripts/groupbuy-board-server.mjs";

describe("salon credential candidates", () => {
  it("keeps the legacy account first and loads numbered fallback accounts", () => {
    expect(
      salonCredentialCandidates({
        MG_SALON_ACCOUNT: "primary",
        MG_SALON_PASSWORD: "primary-password",
        MG_SALON_ACCOUNT_2: "secondary",
        MG_SALON_PASSWORD_2: "secondary-password"
      })
    ).toEqual([
      { account: "primary", password: "primary-password" },
      { account: "secondary", password: "secondary-password" }
    ]);
  });

  it("skips incomplete and duplicate account pairs", () => {
    expect(
      salonCredentialCandidates({
        MG_SALON_ACCOUNT: "primary",
        MG_SALON_PASSWORD: "primary-password",
        MG_SALON_ACCOUNT_2: "primary",
        MG_SALON_PASSWORD_2: "duplicate-password",
        MG_SALON_ACCOUNT_3: "incomplete"
      })
    ).toEqual([{ account: "primary", password: "primary-password" }]);
  });
});

describe("board login credential candidates", () => {
  it("loads numbered system login accounts in order", () => {
    expect(
      boardLoginCredentialCandidates({
        BOARD_LOGIN_ACCOUNT_3: "third",
        BOARD_LOGIN_PASSWORD_3: "third-password",
        BOARD_LOGIN_ACCOUNT_2: "second",
        BOARD_LOGIN_PASSWORD_2: "second-password"
      })
    ).toEqual([
      { account: "second", password: "second-password" },
      { account: "third", password: "third-password" }
    ]);
  });
});
