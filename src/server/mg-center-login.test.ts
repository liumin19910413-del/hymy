import { describe, expect, it, vi } from "vitest";

import { createMgLoginFlow } from "../../scripts/mg-center-login.mjs";

const config = { enabled: true, required: true, openEnabled: true, smsEnabled: true };
const page = "https://mg-cli.meimeifa.com/?wechatState=state-1";
const session = { state: "state-1", pollToken: "private-poll-token", loginPageUrl: page, expiresIn: 300 };
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockRequests(...replies: Response[]) {
  const requests: { path: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: URL, init: RequestInit) => {
    requests.push({ path: url.pathname, init });
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected request");
    return reply;
  });
  return { requests, fetchImpl };
}

describe("MG login and second step", () => {
  it("checks config first and only completes a mandatory login after the one-time WeChat claim", async () => {
    const { requests, fetchImpl } = mockRequests(
      response(config),
      response({ status: "wechat_required", wechatSession: session, smsAvailable: true, maskedPhone: "138****8000" }, 202),
      response({ status: "pending" }),
      response({ status: "authorized", data: { token: "secret-mg-token" } })
    );
    const flow = createMgLoginFlow({ fetchImpl });
    const started = await flow.start("user-1", "secret-password");
    expect(started.status).toBe("verification_required");
    expect(started).not.toHaveProperty("account");
    expect(JSON.stringify(started)).not.toContain("private-poll-token");
    expect(requests.slice(0, 2).map((entry) => entry.path)).toEqual(["/api/auth/wechat/config", "/api/auth/login"]);
    expect(JSON.parse(requests[1].init.body as string)).toMatchObject({ account: "user-1", mode: "web" });
    expect(await flow.poll(started.id)).toEqual({ status: "pending" });
    expect(await flow.poll(started.id)).toEqual({ status: "authorized", account: "user-1" });
    expect(requests[2].init.headers).toMatchObject({ "x-wechat-poll-token": "private-poll-token" });
    await expect(flow.poll(started.id)).rejects.toMatchObject({ status: 401 });
  });

  it("accepts the direct 200 response only when two-step verification is not required", async () => {
    const ok = mockRequests(response({ required: false }), response({ token: "token" }));
    expect(await createMgLoginFlow({ fetchImpl: ok.fetchImpl }).start("user", "pw"))
      .toEqual({ status: "authorized", account: "user" });

    const inconsistent = mockRequests(response(config), response({ token: "token" }));
    await expect(createMgLoginFlow({ fetchImpl: inconsistent.fetchImpl }).start("user", "pw"))
      .rejects.toThrow("未完成两步验证");
  });

  it("supports SMS retry without creating a session after a bad code", async () => {
    const { fetchImpl, requests } = mockRequests(
      response(config),
      response({ wechatSession: session, smsAvailable: true, maskedPhone: "138****8000" }, 202),
      response({ sent: true, maskedPhone: "138****8000" }),
      response({ error: "验证码不正确" }, 400),
      response({ status: "authorized", data: { token: "secret-mg-token" } })
    );
    const flow = createMgLoginFlow({ fetchImpl });
    const started = await flow.start("user", "pw");
    expect(await flow.sendSms(started.id)).toMatchObject({ sent: true });
    await expect(flow.verifySms(started.id, "0000")).rejects.toMatchObject({ status: 400 });
    expect(await flow.verifySms(started.id, "1234")).toEqual({ status: "authorized", account: "user" });
    expect(requests[4].init.headers).toMatchObject({ "x-wechat-poll-token": "private-poll-token" });
    expect(JSON.stringify(started)).not.toContain("secret-mg-token");
  });

  it("rejects an untrusted verification link and a claimed result without tokens", async () => {
    const badUrl = mockRequests(response(config), response({ wechatSession: { ...session, loginPageUrl: "https://evil.example/" } }, 202));
    await expect(createMgLoginFlow({ fetchImpl: badUrl.fetchImpl }).start("user", "pw"))
      .rejects.toThrow("验证会话返回格式异常");

    const noToken = mockRequests(response(config), response({ wechatSession: session }, 202), response({ status: "authorized" }));
    const flow = createMgLoginFlow({ fetchImpl: noToken.fetchImpl });
    const started = await flow.start("user", "pw");
    await expect(flow.poll(started.id)).rejects.toThrow("未返回有效凭证");
  });
});
