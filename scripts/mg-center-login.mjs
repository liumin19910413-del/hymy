import { randomBytes } from "node:crypto";

const defaultBaseUrl = "https://mg-cli.meimeifa.com";

export class MgLoginError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = "MgLoginError";
    this.status = status;
    this.statusCode = status;
  }
}

export function createMgLoginFlow({
  baseUrl = process.env.MG_CENTER_BASE_URL || defaultBaseUrl,
  fetchImpl = fetch,
  now = Date.now
} = {}) {
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(base.hostname)) {
    throw new Error("MG_CENTER_BASE_URL 必须使用 HTTPS。");
  }
  const pending = new Map();

  async function requestJson(path, { method = "GET", body, pollToken } = {}) {
    let response;
    try {
      response = await fetchImpl(new URL(path, base), {
        method,
        headers: {
          accept: "application/json",
          ...(body ? { "content-type": "application/json" } : {}),
          ...(pollToken ? { "x-wechat-poll-token": pollToken } : {})
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(12000)
      });
    } catch {
      throw new MgLoginError("MG 登录服务暂时无法连接，请稍后重试。", 502);
    }
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const message = String(result?.error || result?.message || result?.msg || "MG 登录服务请求失败。").slice(0, 160);
      throw new MgLoginError(message, response.status >= 500 ? 502 : response.status);
    }
    if (!result || typeof result !== "object") throw new MgLoginError("MG 登录服务返回格式异常。");
    return { statusCode: response.status, result };
  }

  function challenge(id) {
    const item = pending.get(id);
    if (!item) throw new MgLoginError("验证会话已失效，请重新登录。", 401);
    if (item.expiresAt <= now()) {
      pending.delete(id);
      throw new MgLoginError("验证已超时，请重新登录。", 410);
    }
    return item;
  }

  function publicChallenge(item) {
    return {
      status: "verification_required",
      loginPageUrl: item.loginPageUrl,
      smsAvailable: item.smsAvailable,
      maskedPhone: item.maskedPhone,
      expiresAt: item.expiresAt
    };
  }

  function finish(id, item, data) {
    if (!data?.token || typeof data.token !== "string") {
      throw new MgLoginError("MG 登录验证未返回有效凭证，请重新登录。");
    }
    pending.delete(id);
    return { status: "authorized", account: item.account };
  }

  async function start(account, password) {
    for (const [id, item] of pending) {
      if (item.expiresAt <= now()) pending.delete(id);
    }
    if (!account || !password) throw new MgLoginError("请输入账号和密码。", 400);
    const { result: config } = await requestJson("/api/auth/wechat/config");
    if (typeof config.required !== "boolean") throw new MgLoginError("MG 登录配置返回格式异常。");
    const { statusCode, result } = await requestJson("/api/auth/login", {
      method: "POST",
      body: { account, password, mode: "web", includeZentaoToken: false }
    });
    if (statusCode === 200 && !config.required) {
      if (!result.token) throw new MgLoginError("MG 登录未返回有效凭证。");
      return { status: "authorized", account };
    }
    if (statusCode !== 202 || !result.wechatSession) {
      throw new MgLoginError("MG 登录未完成两步验证，请重新登录。");
    }
    const session = result.wechatSession;
    const loginUrl = new URL(session.loginPageUrl || "", base);
    if (loginUrl.origin !== base.origin || !session.state || !session.pollToken) {
      throw new MgLoginError("MG 验证会话返回格式异常。");
    }
    const expiresAt = Math.min(
      Number(session.expiresAt || 0) * 1000 || now() + 300000,
      now() + 300000
    );
    if (expiresAt <= now()) throw new MgLoginError("MG 验证会话已过期，请重试。");
    const id = randomBytes(32).toString("hex");
    const item = {
      account,
      state: session.state,
      pollToken: session.pollToken,
      loginPageUrl: loginUrl.href,
      smsAvailable: Boolean(result.smsAvailable || result.methods?.includes("sms")) && config.smsEnabled === true,
      maskedPhone: String(result.maskedPhone || ""),
      expiresAt
    };
    pending.set(id, item);
    return { id, ...publicChallenge(item) };
  }

  async function poll(id) {
    const item = challenge(id);
    const { result } = await requestJson(`/api/auth/wechat/session/${encodeURIComponent(item.state)}`, {
      pollToken: item.pollToken
    });
    if (result.status === "authorized") return finish(id, item, result.data);
    if (result.status === "pending" || result.status === "need_bind") {
      return { status: result.status };
    }
    if (["failed", "expired", "consumed"].includes(result.status)) {
      pending.delete(id);
      throw new MgLoginError(
        result.status === "failed" ? String(result.error || "微信验证失败，请重新登录。").slice(0, 160) : "验证已失效，请重新登录。",
        result.status === "expired" ? 410 : 401
      );
    }
    throw new MgLoginError("MG 验证状态异常，请稍后重试。");
  }

  async function sendSms(id) {
    const item = challenge(id);
    if (!item.smsAvailable) throw new MgLoginError("该账号暂不支持短信验证。", 400);
    const { result } = await requestJson("/api/auth/sms/send", {
      method: "POST",
      body: { state: item.state }
    });
    return { sent: Boolean(result.sent), maskedPhone: String(result.maskedPhone || item.maskedPhone), cooldownSeconds: result.cooldownSeconds };
  }

  async function verifySms(id, code) {
    const item = challenge(id);
    if (!item.smsAvailable) throw new MgLoginError("该账号暂不支持短信验证。", 400);
    if (!/^\d{4}$/.test(code)) throw new MgLoginError("请输入 4 位短信验证码。", 400);
    const { result } = await requestJson("/api/auth/sms/verify", {
      method: "POST",
      pollToken: item.pollToken,
      body: { state: item.state, code }
    });
    if (result.status === "authorized" && result.data) return finish(id, item, result.data);
    return poll(id);
  }

  return {
    start,
    get: (id) => publicChallenge(challenge(id)),
    poll,
    sendSms,
    verifySms,
    cancel: (id) => pending.delete(id)
  };
}
