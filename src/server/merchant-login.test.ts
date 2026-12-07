import { beforeEach, describe, expect, it, vi } from "vitest";

import { execYzMgCli } from "../../scripts/yz-mg-cli-runner.mjs";
import { verifySalonAccount } from "../../scripts/groupbuy-board-server.mjs";

vi.mock("../../scripts/yz-mg-cli-runner.mjs", () => ({ execYzMgCli: vi.fn() }));

const login = vi.mocked(execYzMgCli);
const merchant = "merchant-regression-account";

beforeEach(() => login.mockReset());

describe("merchant password login", () => {
  it("uses salon-login and returns the merchant data credentials", async () => {
    login.mockResolvedValue({ stdout: JSON.stringify({ token: "salon-token", session_token: "salon-session", salon_id: 18695 }) });
    const user = await verifySalonAccount(merchant, "merchant-secret");
    expect(login).toHaveBeenCalledWith(
      ["salon-login", "--field", "all"],
      expect.objectContaining({ env: expect.objectContaining({ MG_SALON_ACCOUNT: merchant, MG_SALON_PASSWORD: "merchant-secret" }) })
    );
    expect(user).toMatchObject({ account: merchant, token: "salon-token", sessionToken: "salon-session", salonId: 18695 });
  });

  it("does not issue a board session for a rejected or empty upstream login", async () => {
    login.mockResolvedValueOnce({ stdout: JSON.stringify({ message: "账号或密码错误" }) });
    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 401 });
    login.mockResolvedValueOnce({ stdout: "{}" });
    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 502 });
    login.mockRejectedValueOnce(Object.assign(new Error("login rejected"), { stderr: "invalid credentials" }));
    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 401 });
  });
});
