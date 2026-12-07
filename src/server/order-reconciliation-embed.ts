import { createHmac } from "node:crypto";

export const DEFAULT_ORDER_RECONCILIATION_BI_URL =
  "https://bi.meimeifa.com/private/share/E2F280FFFCEF4218B68CB56451FFE0183/dashboard/1";

type OrderReconciliationEmbedOptions = {
  baseUrl?: string;
  secret: string;
  nowSeconds?: number;
  ttlSeconds?: number;
};

function encodeJwtPart(value: Record<string, unknown>) {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function createOrderReconciliationEmbed(options: OrderReconciliationEmbedOptions) {
  const secret = String(options.secret || "").trim();
  if (!secret) throw new Error("订单对账 JWT 验签密钥未配置。");

  const issuedAt = Math.floor(options.nowSeconds ?? Date.now() / 1000);
  const ttlSeconds = Math.max(60, Math.min(Number(options.ttlSeconds || 600), 86400));
  const expiresAt = issuedAt + ttlSeconds;
  const header = encodeJwtPart({ alg: "HS256", typ: "JWT" });
  const payload = encodeJwtPart({
    uniqueName: "viewer",
    name: "viewer",
    roles: ["data viewer"],
    sub: "viewer",
    exp: expiresAt,
    iat: issuedAt
  });
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac("sha256", secret).update(unsignedToken).digest("base64url");
  const token = `${unsignedToken}.${signature}`;
  const url = new URL(options.baseUrl || DEFAULT_ORDER_RECONCILIATION_BI_URL);
  url.searchParams.set("activeAuth", "jwt-param");
  url.searchParams.set("jwtParam", token);

  return {
    url: url.toString(),
    expiresAt: new Date(expiresAt * 1000).toISOString()
  };
}
