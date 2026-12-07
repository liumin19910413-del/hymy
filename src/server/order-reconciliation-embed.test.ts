import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { createOrderReconciliationEmbed } from "./order-reconciliation-embed.js";

describe("createOrderReconciliationEmbed", () => {
  it("在服务端生成 HS256 短时看板凭证", () => {
    const secret = "server-only-secret";
    const result = createOrderReconciliationEmbed({
      secret,
      baseUrl: "https://bi.example.com/private/dashboard/1",
      nowSeconds: 1_700_000_000,
      ttlSeconds: 600
    });
    const url = new URL(result.url);
    const token = url.searchParams.get("jwtParam") || "";
    const [header, payload, signature] = token.split(".");

    expect(url.searchParams.get("activeAuth")).toBe("jwt-param");
    expect(JSON.parse(Buffer.from(header, "base64url").toString("utf8"))).toEqual({
      alg: "HS256",
      typ: "JWT"
    });
    expect(JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))).toMatchObject({
      uniqueName: "viewer",
      roles: ["data viewer"],
      iat: 1_700_000_000,
      exp: 1_700_000_600
    });
    expect(signature).toBe(
      createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url")
    );
    expect(result.url).not.toContain(secret);
  });

  it("拒绝在未配置密钥时生成凭证", () => {
    expect(() => createOrderReconciliationEmbed({ secret: "" })).toThrow("验签密钥未配置");
  });
});
