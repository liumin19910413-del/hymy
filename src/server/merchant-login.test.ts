import { afterEach, describe, expect, it, vi } from "vitest";

import { verifySalonAccount } from "../../scripts/groupbuy-board-server.mjs";

const merchant = "merchant-regression-account";
const loginResponse = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

afterEach(() => vi.unstubAllGlobals());

describe("merchant password login", () => {
  it("uses the Lite merchant login and requires its data token", async () => {
    const request = vi.fn(async () => loginResponse({ code: 1, response: { token: "salon-token", salon_id: 18695 } }));
    vi.stubGlobal("fetch", request);

    const user = await verifySalonAccount(merchant, "merchant-secret");
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0]?.[0]).toBe("https://api-sy-z1.meimeifa.com/common/loginCenter");
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body as string)).toMatchObject({ account: merchant, password: "merchant-secret" });
    expect(user).toMatchObject({ account: merchant, token: "salon-token", salonId: 18695, sessionToken: expect.any(String) });
  });

  it("rejects bad credentials, missing tokens and upstream outages", async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(loginResponse({ code: 0, msg: "账号或密码错误" }))
      .mockResolvedValueOnce(loginResponse({ code: 1, response: {} }))
      .mockRejectedValueOnce(new Error("network offline"));
    vi.stubGlobal("fetch", request);

    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 401 });
    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 502 });
    await expect(verifySalonAccount(merchant, "wrong-secret")).rejects.toMatchObject({ status: 502 });
  });
});
