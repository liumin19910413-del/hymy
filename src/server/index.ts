import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";

import {
  bindingDateRangeFromSearch,
  buildBindingBoard,
  buildBoard,
  dateRangeFromSearch,
  fetchBindingPayload,
  fetchPayload,
  readLoginAuditLogs,
  reconciliationStore,
  recordSuccessfulLogin,
  refreshGroupbuyCredentials,
  saveGroupbuyCredentials
} from "../../scripts/groupbuy-board-server.mjs";
import { createMgLoginFlow } from "../../scripts/mg-center-login.mjs";
import { createAiMemberSystemLoginUrl } from "./ai-member-system-login.js";
import { importReconciliationWorkbook } from "./reconciliation-jobs.js";
import {
  createOrderReconciliationEmbed,
  DEFAULT_ORDER_RECONCILIATION_BI_URL
} from "./order-reconciliation-embed.js";
import { buildOrgTreeReport } from "./org-tree.js";
import {
  buildSalesAnalysisReport,
  buildSalesPeopleDetail,
  ensureProcessedSales,
  listAttributedOrders
} from "./sales-analysis-report.js";
import { startSalesAnalysisScheduler } from "./sales-analysis-scheduler.js";
import { createSalesAnalysisStore } from "./sales-analysis-store.js";
import { resolveSalesSyncRange, syncSalesAnalysis } from "./sales-analysis-sync.js";
import { createSessionStore, type SessionPayload } from "./session-store.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const env = process.env;
const host = env.GROUPBUY_BOARD_HOST || "127.0.0.1";
const port = Number(env.GROUPBUY_BOARD_PORT || 8787);
const appBasePath = `/${String(env.APP_BASE_PATH || "").replace(/^\/+|\/+$/g, "")}`.replace(/^\/$/, "");
const appPath = (pathname: string) => {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${appBasePath}${path}` || "/";
};
const sessionCookieName = "hy_board_session";
const challengeCookieName = "hy_mg_login_challenge";
const mgLogin = createMgLoginFlow();
const sessionTtlMs = Number(env.BOARD_SESSION_TTL_HOURS || 12) * 60 * 60 * 1000;
const uploadMaxBytes = Number(env.RECONCILIATION_UPLOAD_MAX_MB || 80) * 1024 * 1024;
const sessionDatabasePath = path.resolve(
  projectRoot,
  env.BOARD_SESSION_DATABASE || "data/sessions.sqlite"
);
const reconciliationDataRoot = path.resolve(
  projectRoot,
  env.RECONCILIATION_DATA_DIR || "data"
);

const sessions = createSessionStore(sessionDatabasePath, sessionTtlMs);
const salesAnalysisStore = createSalesAnalysisStore(
  path.resolve(reconciliationDataRoot, env.SALES_ANALYSIS_DATABASE || "sales-analysis.sqlite")
);
salesAnalysisStore.seedFromDirectory(path.join(reconciliationDataRoot, "sales-analysis"));
ensureProcessedSales(salesAnalysisStore);
let salesAnalysisSyncing: Promise<unknown> | null = null;
if (salesAnalysisStore.getMeta("sync_running")?.value === "1") {
  salesAnalysisStore.setMeta("sync_running", "0");
  salesAnalysisStore.setMeta("sync_message", "");
}
const app = Fastify({
  logger: {
    level: env.LOG_LEVEL || "info"
  },
  trustProxy: true,
  bodyLimit: uploadMaxBytes + 1024 * 1024
});

await app.register(cookie);
await app.register(multipart, {
  limits: {
    files: 1,
    fileSize: uploadMaxBytes,
    fields: 4
  }
});
await app.register(fastifyStatic, {
  root: path.join(projectRoot, "dist", "client"),
  prefix: `${appBasePath}/` || "/",
  decorateReply: true,
  cacheControl: env.NODE_ENV === "production",
  maxAge: env.NODE_ENV === "production" ? "1h" : 0
});

function requestSession(request: FastifyRequest): (SessionPayload & { id: string }) | null {
  const id = request.cookies[sessionCookieName] || "";
  const session = sessions.get(id);
  return session ? { id, ...session } : null;
}

function setSessionCookie(request: FastifyRequest, reply: FastifyReply, id: string) {
  const secureSetting = String(env.BOARD_COOKIE_SECURE || "auto").toLowerCase();
  const secure = secureSetting === "true" || (secureSetting === "auto" && request.protocol === "https");
  reply.setCookie(sessionCookieName, id, {
    path: appBasePath || "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: Math.floor(sessionTtlMs / 1000)
  });
}

function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(sessionCookieName, {
    path: appBasePath || "/",
    httpOnly: true,
    sameSite: "lax"
  });
}

function setChallengeCookie(request: FastifyRequest, reply: FastifyReply, id: string) {
  const secureSetting = String(env.BOARD_COOKIE_SECURE || "auto").toLowerCase();
  reply.setCookie(challengeCookieName, id, {
    path: appBasePath || "/",
    httpOnly: true,
    sameSite: "lax",
    secure: secureSetting === "true" || (secureSetting === "auto" && request.protocol === "https"),
    maxAge: 300
  });
}

function clearChallengeCookie(request: FastifyRequest, reply: FastifyReply) {
  mgLogin.cancel(request.cookies[challengeCookieName] || "");
  reply.clearCookie(challengeCookieName, { path: appBasePath || "/", httpOnly: true, sameSite: "lax" });
}

async function completeLogin(request: FastifyRequest, reply: FastifyReply, account: string) {
  const { id } = sessions.create({ account });
  clearChallengeCookie(request, reply);
  await recordSuccessfulLogin(request.raw, { account });
  setSessionCookie(request, reply, id);
  return { ok: true };
}

async function requireSession(request: FastifyRequest, reply: FastifyReply) {
  const session = requestSession(request);
  if (!session) {
    await reply.code(401).send({ error: "请先使用门店系统账号登录。" });
    return null;
  }
  return session;
}

function queryParams(request: FastifyRequest) {
  const values = request.query as Record<string, string | string[] | undefined>;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values || {})) {
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value !== undefined) params.set(key, String(value));
  }
  return params;
}

function currentMonthKeys(today = new Date()) {
  const begin = new Date(today.getFullYear(), today.getMonth(), 1);
  const fmt = (date: Date) =>
    [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  return { beginDate: fmt(begin), endDate: fmt(today) };
}

function uniqueCourseNames(params: URLSearchParams) {
  const names = [
    ...params.getAll("course_name"),
    ...String(params.get("course_names") || "").split(",")
  ].map((name) => name.trim()).filter(Boolean);
  return [...new Set(names)];
}

function salesAnalysisFilters(params: URLSearchParams) {
  const fallback = currentMonthKeys();
  const courseNames = uniqueCourseNames(params);
  return {
    beginDate: String(params.get("begin_date") || fallback.beginDate),
    endDate: String(params.get("end_date") || fallback.endDate),
    courseName: courseNames.length === 1 ? courseNames[0] || "" : "",
    courseNames,
    view: String(params.get("view") || "shop").trim() || "shop",
    keyword: String(params.get("keyword") || "").trim(),
    role: String(params.get("role") || "").trim(),
    shopKeyword: String(params.get("shop_keyword") || "").trim(),
    cobuilderKeyword: String(params.get("cobuilder_keyword") || "").trim(),
    shopId: Number(params.get("shop_id") || 0) || undefined,
    shopName: String(params.get("shop_name") || "").trim(),
    personKey: String(params.get("person_key") || "").trim(),
    unmatched: params.get("unmatched") === "1",
    memberHandset: String(params.get("member_handset") || "").trim()
  };
}

async function refreshSalesAnalysisCredentials(session?: SessionPayload | null) {
  const fallbackSalonId = String(env.SALES_ANALYSIS_SALON_ID || env.GROUPBUY_SALON_ID || session?.salonId || "18695");
  const fallbackBrandId = String(env.SALES_ANALYSIS_BRAND_ID || env.GROUPBUY_BRAND_ID || session?.brandId || "1637");
  const refreshed = await refreshGroupbuyCredentials(session || {});
  const token = String(refreshed.token || refreshed.accessToken || "");
  const sessionToken = String(refreshed.sessionToken || randomUUID());
  if (!token) {
    throw Object.assign(new Error("门店登录未返回有效 token，无法同步销售分析数据。"), { status: 503 });
  }
  return {
    token,
    sessionToken,
    salonId: String(refreshed.salonId || fallbackSalonId),
    brandId: String(refreshed.brandId || fallbackBrandId)
  };
}

function currentSalesSyncRange() {
  return resolveSalesSyncRange(
    salesAnalysisStore,
    new Date(),
    env.SALES_ANALYSIS_INITIAL_BEGIN_DATE
  );
}

function ensureSalesAnalysisSync(session?: SessionPayload | null) {
  if (salesAnalysisSyncing) return salesAnalysisSyncing;
  const range = currentSalesSyncRange();
  const initialMessage =
    range.mode === "initial"
      ? `首次同步：正在拉取 ${range.beginDate} ~ ${range.endDate} 全年水单`
      : `增量同步：正在拉取近两月 ${range.beginDate} ~ ${range.endDate}`;
  salesAnalysisStore.setMeta("sync_running", "1");
  salesAnalysisStore.setMeta("sync_mode", range.mode);
  salesAnalysisStore.setMeta("sync_range", `${range.beginDate}~${range.endDate}`);
  salesAnalysisStore.setMeta("sync_message", initialMessage);
  salesAnalysisStore.setMeta("last_sync_error", "");
  salesAnalysisSyncing = (async () => {
    salesAnalysisStore.setMeta("sync_message", "正在用门店账号登录并换取新 token");
    const credentials = await refreshSalesAnalysisCredentials(session);
    return syncSalesAnalysis(salesAnalysisStore, credentials, {
      orderBeginDate: range.beginDate,
      orderEndDate: range.endDate,
      auditUrl: env.SALES_AUDIT_URL,
      customerUrl: env.SALES_CUSTOMER_URL,
      partnerUrl: env.SALES_PARTNER_URL,
      markInitialDone: range.mode === "initial",
      refreshCredentials: () => refreshSalesAnalysisCredentials(session),
      onProgress: (progress) => {
        salesAnalysisStore.setMeta("sync_message", progress.message);
      }
    });
  })()
    .catch((error) => {
      salesAnalysisStore.setMeta("last_sync_error", error instanceof Error ? error.message : String(error));
      throw error;
    })
    .finally(() => {
      salesAnalysisStore.setMeta("sync_running", "0");
      if (!salesAnalysisStore.getMeta("last_sync_error")?.value) {
        salesAnalysisStore.setMeta("sync_message", "");
      }
      salesAnalysisSyncing = null;
    });
  return salesAnalysisSyncing;
}

async function runSalesAnalysisSync(session?: SessionPayload | null) {
  return ensureSalesAnalysisSync(session);
}

function startSalesAnalysisSync(session?: SessionPayload | null) {
  const alreadyRunning = Boolean(salesAnalysisSyncing);
  const range = currentSalesSyncRange();
  void ensureSalesAnalysisSync(session).catch((error) => {
    app.log.error({ err: error }, "sales analysis sync failed");
  });
  return {
    status: "syncing" as const,
    running: true,
    alreadyRunning,
    mode: range.mode,
    range: { beginDate: range.beginDate, endDate: range.endDate },
    message: salesAnalysisStore.getMeta("sync_message")?.value || ""
  };
}

app.get("/healthz", async () => ({
  ok: true,
  runtime: "fastify-typescript",
  uptimeSeconds: Math.round(process.uptime()),
  time: new Date().toISOString()
}));

if (appBasePath) {
  app.get(appPath("/healthz"), async () => ({
    ok: true,
    runtime: "fastify-typescript",
    uptimeSeconds: Math.round(process.uptime()),
    time: new Date().toISOString()
  }));
}

app.get(appPath("/login"), async (request, reply) => {
  if (requestSession(request)) return reply.redirect(appPath("/groupbuy"));
  return reply.sendFile("index.html", { maxAge: 0, immutable: false });
});

app.post(appPath("/api/login"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  const body = (request.body || {}) as { account?: string; password?: string };
  clearChallengeCookie(request, reply);
  const result = await mgLogin.start(String(body.account || "").trim(), String(body.password || ""));
  if (result.status === "authorized") return completeLogin(request, reply, result.account);
  setChallengeCookie(request, reply, result.id);
  return reply.code(202).send({
    status: result.status,
    loginPageUrl: result.loginPageUrl,
    smsAvailable: result.smsAvailable,
    maskedPhone: result.maskedPhone,
    expiresAt: result.expiresAt
  });
});

app.get(appPath("/api/login/challenge"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  const id = request.cookies[challengeCookieName];
  if (!id) return reply.code(404).send({ error: "没有待验证的登录。" });
  return mgLogin.get(id);
});

app.post(appPath("/api/login/challenge/cancel"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  clearChallengeCookie(request, reply);
  return { ok: true };
});

app.post(appPath("/api/login/challenge/poll"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  const result = await mgLogin.poll(request.cookies[challengeCookieName] || "");
  if (result.status === "authorized") return completeLogin(request, reply, result.account);
  return result;
});

app.post(appPath("/api/login/challenge/sms/send"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  return mgLogin.sendSms(request.cookies[challengeCookieName] || "");
});

app.post(appPath("/api/login/challenge/sms/verify"), async (request, reply) => {
  reply.header("cache-control", "no-store");
  const body = (request.body || {}) as { code?: string };
  const result = await mgLogin.verifySms(request.cookies[challengeCookieName] || "", String(body.code || ""));
  if (result.status === "authorized") return completeLogin(request, reply, result.account);
  return result;
});

app.get(appPath("/logout"), async (request, reply) => {
  const session = requestSession(request);
  if (session) sessions.destroy(session.id);
  clearChallengeCookie(request, reply);
  clearSessionCookie(reply);
  return reply.redirect(appPath("/login"));
});

app.get(appPath("/ai-member-system"), async (request, reply) => {
  const session = await requireSession(request, reply);
  if (!session) return;

  reply.header("cache-control", "no-store");
  reply.header("referrer-policy", "no-referrer");
  return reply.redirect(createAiMemberSystemLoginUrl(session));
});

for (const route of [appBasePath || "/", ...(appBasePath ? [`${appBasePath}/`] : []), appPath("/groupbuy"), appPath("/logs")]) {
  app.get(route, async (request, reply) => {
    if (!requestSession(request)) return reply.redirect(appPath("/login"));
    return reply.sendFile("index.html", { maxAge: 0, immutable: false });
  });
}

app.get(appPath("/api/login-logs"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  const limit = Math.max(1, Math.min(Number(params.get("limit") || 300), 1000));
  return { logs: await readLoginAuditLogs(limit) };
});

app.get(appPath("/api/order-reconciliation/embed"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const secret = String(env.ORDER_RECONCILIATION_JWT_SECRET || "").trim();
  if (!secret) {
    return reply.code(503).send({ error: "订单对账验签密钥未配置。" });
  }
  reply.header("cache-control", "no-store");
  return createOrderReconciliationEmbed({
    secret,
    baseUrl: env.ORDER_RECONCILIATION_BI_URL || DEFAULT_ORDER_RECONCILIATION_BI_URL,
    ttlSeconds: Number(env.ORDER_RECONCILIATION_JWT_TTL_SECONDS || 600)
  });
});

app.get(appPath("/api/reconciliation/status"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  return reconciliationStore.status();
});

app.get(appPath("/api/reconciliation/records"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  return reconciliationStore.listRecords({
    sourceType: params.get("type") || "",
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("page_size") || 20),
    query: params.get("query") || "",
    billNo: params.get("bill_no") || "",
    cardNo: params.get("card_no") || "",
    beginDate: params.get("begin_date") || "",
    endDate: params.get("end_date") || ""
  });
});

app.get(appPath("/api/reconciliation/processed/records"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  return reconciliationStore.listProcessedRecords({
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("page_size") || 20),
    query: params.get("query") || "",
    billNo: params.get("bill_no") || "",
    cardNo: params.get("card_no") || "",
    beginDate: params.get("begin_date") || "",
    endDate: params.get("end_date") || "",
    status: params.get("status") || "all"
  });
});

app.get(appPath("/api/reconciliation/processed/export"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  const exported = await reconciliationStore.exportProcessedWorkbook({
    query: params.get("query") || "",
    billNo: params.get("bill_no") || "",
    cardNo: params.get("card_no") || "",
    beginDate: params.get("begin_date") || "",
    endDate: params.get("end_date") || "",
    status: params.get("status") || "all"
  });
  reply
    .header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .header(
      "content-disposition",
      `attachment; filename="processed-redemptions.xlsx"; filename*=UTF-8''${encodeURIComponent(exported.filename)}`
    )
    .header("cache-control", "no-store");
  return reply.send(exported.buffer);
});

app.post(appPath("/api/reconciliation/import"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  const upload = await request.file();
  if (!upload) return reply.code(400).send({ error: "请选择要上传的 Excel 文件。" });
  const buffer = await upload.toBuffer();
  return importReconciliationWorkbook({
    projectRoot,
    dataRoot: reconciliationDataRoot,
    sourceType: params.get("type") || "",
    filename: upload.filename || "upload.xlsx",
    buffer
  });
});

app.post(appPath("/api/groupbuy/session"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  if (String(env.GROUPBUY_ALLOW_BROWSER_SESSION_UPDATE || "false") !== "true") {
    return reply.code(404).send({ error: "Not found" });
  }
  const body = (request.body || {}) as { sessionToken?: string; url?: string; value?: string };
  const result = await saveGroupbuyCredentials(body.sessionToken || body.url || body.value);
  return { ok: true, ...result };
});

app.get(appPath("/api/groupbuy"), async (request, reply) => {
  const session = await requireSession(request, reply);
  if (!session) return;
  const filters = dateRangeFromSearch(queryParams(request));
  return buildBoard(await fetchPayload(filters, session), filters);
});

app.get(appPath("/api/binding"), async (request, reply) => {
  const session = await requireSession(request, reply);
  if (!session) return;
  const filters = bindingDateRangeFromSearch(queryParams(request));
  return buildBindingBoard(await fetchBindingPayload(session, filters), filters);
});

app.get(appPath("/api/sales-analysis"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  return buildSalesAnalysisReport(salesAnalysisStore, salesAnalysisFilters(queryParams(request)));
});

app.get(appPath("/api/org-tree"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  return buildOrgTreeReport(salesAnalysisStore);
});

app.get(appPath("/api/sales-analysis/people"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  const filters = salesAnalysisFilters(params);
  return buildSalesPeopleDetail(salesAnalysisStore, {
    ...filters,
    courseName: filters.courseName || "",
    shopId: Number(params.get("shop_id") || 0),
    shopName: String(params.get("shop_name") || ""),
    shopPhone: String(params.get("shop_phone") || ""),
    unmatched: params.get("unmatched") === "1"
  });
});

app.get(appPath("/api/sales-analysis/orders"), async (request, reply) => {
  if (!(await requireSession(request, reply))) return;
  const params = queryParams(request);
  const filters = salesAnalysisFilters(params);
  return {
    rows: listAttributedOrders(salesAnalysisStore, {
      ...filters,
      shopId: Number(params.get("shop_id") || 0) || undefined,
      shopName: String(params.get("shop_name") || ""),
      personKey: String(params.get("person_key") || ""),
      unmatched: params.get("unmatched") === "1",
      memberHandset: String(params.get("member_handset") || "")
    })
  };
});

app.post(appPath("/api/sales-analysis/refresh"), async (request, reply) => {
  const session = await requireSession(request, reply);
  if (!session) return;
  return startSalesAnalysisSync(session);
});

app.setNotFoundHandler(async (request, reply) => {
  if (request.url.startsWith(appPath("/api/"))) return reply.code(404).send({ error: "Not found" });
  return reply.code(404).type("text/plain; charset=utf-8").send("Not found");
});

app.setErrorHandler(async (error, request, reply) => {
  const appError = error as Error & {
    status?: number;
    statusCode?: number;
    details?: Record<string, unknown>;
  };
  const status = Number(appError.status || appError.statusCode || 500);
  request.log.error({ err: error }, "request failed");
  return reply.code(status).send({
    error: appError.message || String(error),
    status,
    retryable: status >= 500,
    ...(appError.details ? { details: appError.details } : {})
  });
});

const stopSalesAnalysisScheduler = startSalesAnalysisScheduler(async () => {
  app.log.info("sales analysis nightly sync started");
  await runSalesAnalysisSync();
  app.log.info("sales analysis nightly sync finished");
});

const close = async () => {
  stopSalesAnalysisScheduler();
  sessions.close();
  salesAnalysisStore.close();
  await app.close();
};
process.once("SIGINT", close);
process.once("SIGTERM", close);

try {
  await app.listen({ host, port });
  const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  app.log.info(`数据中心已启动：http://${displayHost}:${port}${appPath("/groupbuy")}`);
} catch (error) {
  app.log.error(error);
  stopSalesAnalysisScheduler();
  sessions.close();
  salesAnalysisStore.close();
  process.exitCode = 1;
}
