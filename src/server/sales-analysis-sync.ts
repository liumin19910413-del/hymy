import { rebuildProcessedSales } from "./sales-analysis-report.js";
import type { CourseOrderRecord, CustomerRecord, PartnerRecord, PayItem, SalesAnalysisStore } from "./sales-analysis-store.js";
import { normalizeSnapshotCustomer, normalizeSnapshotPartner } from "./sales-analysis-store.js";

export type SalesSyncCredentials = {
  token: string;
  sessionToken: string;
  salonId: string;
  brandId: string;
};

export type SalesSyncProgress = {
  phase: "orders" | "customers" | "partners" | "rebuild";
  current?: number;
  total?: number;
  beginDate?: string;
  endDate?: string;
  message: string;
};

export type SalesSyncOptions = {
  orderBeginDate: string;
  orderEndDate: string;
  auditUrl?: string;
  customerUrl?: string;
  partnerUrl?: string;
  pageSize?: number;
  markInitialDone?: boolean;
  onProgress?: (progress: SalesSyncProgress) => void;
  refreshCredentials?: () => Promise<SalesSyncCredentials>;
};

export function isSalesAuthError(error: unknown) {
  return /登录状态校验失败|授权.*过期|授权失效|登录状态/.test(
    error instanceof Error ? error.message : String(error)
  );
}

async function withAuthRetry<T>(
  credentials: SalesSyncCredentials,
  options: SalesSyncOptions,
  run: () => Promise<T>
) {
  try {
    return await run();
  } catch (error) {
    if (!options.refreshCredentials || !isSalesAuthError(error)) throw error;
    options.onProgress?.({
      phase: "orders",
      message: "登录已过期，正在用门店账号重新登录换 token"
    });
    Object.assign(credentials, await options.refreshCredentials());
    return run();
  }
}

function asRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function compactPays(list: unknown): PayItem[] {
  if (!Array.isArray(list)) return [];
  return list.map((item) => {
    const row = asRecord(item);
    return {
      type: Number(row.type || 0),
      name: String(row.name || ""),
      amount: Number(row.amount || 0)
    };
  });
}

export function extractCourseOrder(input: unknown): CourseOrderRecord | null {
  const order = asRecord(input);
  const purchase = asRecord(order.order_course_item);
  const refund = asRecord(order.order_refund_course_item);
  const memberCourse = asRecord(purchase.member_course);
  if (!purchase.id && !refund.member_course_id && !refund.course_id && !memberCourse.name) return null;
  const member = asRecord(order.member);
  const orderDate = String(order.order_date || "");
  const isRefund = Number(order.order_type) === 11 || (Boolean(refund.member_course_id || refund.course_id) && !purchase.id) ? 1 : 0;
  return {
    id: Number(order.id || 0),
    systemCode: String(order.system_code || ""),
    salonCode: String(order.salon_code || ""),
    orderDate,
    orderDay: orderDate.slice(0, 10),
    type: Number(order.type || 0),
    orderType: Number(order.order_type || 0),
    orderStatus: Number(order.order_status || 0),
    isRefund,
    orderAmount: Number(order.order_amount || 0),
    receiveAmount: Number(order.receive_amount || 0),
    memberId: Number(member.id || order.member_id || 0),
    memberName: String(member.name || ""),
    memberHandset: String(member.handset || ""),
    courseId: Number(purchase.course_id || refund.course_id || memberCourse.course_id || 0),
    courseName: String(memberCourse.name || refund.member_course_name || ""),
    memberCourseId: Number(purchase.member_course_id || refund.member_course_id || memberCourse.id || 0),
    memberCourseNum: String(memberCourse.member_course_num || refund.member_course_num || ""),
    pays: compactPays(order.order_pay),
    refundPays: compactPays(
      Array.isArray(order.order_refund_pays) && order.order_refund_pays.length
        ? order.order_refund_pays
        : order.order_refund_pay
    )
  };
}

function formatDay(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function rollingTwoMonthRange(today = new Date()) {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const begin = new Date(end);
  begin.setMonth(begin.getMonth() - 2);
  return { beginDate: formatDay(begin), endDate: formatDay(end) };
}

export function calendarYearRange(today = new Date()) {
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const begin = new Date(end.getFullYear(), 0, 1);
  return { beginDate: formatDay(begin), endDate: formatDay(end) };
}

export function monthRanges(beginDate: string, endDate: string) {
  if (!beginDate || !endDate || beginDate > endDate) return [];
  const ranges: Array<{ beginDate: string; endDate: string }> = [];
  const last = new Date(`${endDate}T00:00:00`);
  const start = new Date(`${beginDate}T00:00:00`);
  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cursor <= last) {
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
    ranges.push({
      beginDate: formatDay(cursor),
      endDate: formatDay(monthEnd < last ? monthEnd : last)
    });
    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }
  return ranges;
}

export function resolveSalesSyncRange(
  store: Pick<SalesAnalysisStore, "getMeta">,
  today = new Date(),
  initialBeginDate = ""
) {
  const incremental = rollingTwoMonthRange(today);
  if (store.getMeta("initial_sync_done")?.value === "1") {
    return { ...incremental, mode: "incremental" as const };
  }
  const year = calendarYearRange(today);
  const configured = String(initialBeginDate || "").trim();
  const beginDate = configured && configured <= year.endDate ? configured : year.beginDate;
  return { beginDate, endDate: year.endDate, mode: "initial" as const };
}

async function postForm(url: string, body: URLSearchParams) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      accept: "application/json, text/plain, */*",
      "content-type": "application/x-www-form-urlencoded",
      origin: "https://sy-z1.meimeifa.com",
      referer: "https://sy-z1.meimeifa.com/"
    },
    body
  });
  const json = (await response.json()) as { code?: number; msg?: string; response?: unknown };
  if (Number(json.code) !== 1) {
    throw new Error(`水单接口失败：${json.msg || `code=${json.code}`}`);
  }
  return asRecord(json.response);
}

async function getJson(url: string) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json, text/plain, */*",
      origin: "https://sy-z1.meimeifa.com",
      referer: "https://sy-z1.meimeifa.com/"
    }
  });
  const json = (await response.json()) as { code?: number; msg?: string; response?: unknown };
  if (Number(json.code) !== 1) {
    throw new Error(`关系接口失败：${json.msg || `code=${json.code}`}`);
  }
  return asRecord(json.response);
}

async function paginate<T>(
  loadPage: (page: number) => Promise<{ data: T[]; lastPage: number; total: number }>,
  onPage?: (page: number, lastPage: number, count: number) => void
) {
  const first = await loadPage(1);
  const rows = [...first.data];
  const lastPage = Number(first.lastPage || 1);
  for (let page = 2; page <= lastPage; page += 1) {
    let attempt = 0;
    while (true) {
      try {
        const resp = await loadPage(page);
        rows.push(...resp.data);
        onPage?.(page, lastPage, rows.length);
        break;
      } catch (error) {
        if (isSalesAuthError(error)) throw error;
        attempt += 1;
        if (attempt >= 4) throw error;
        await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
      }
    }
  }
  return { rows, total: Number(first.total || rows.length) };
}

export async function fetchCourseOrders(credentials: SalesSyncCredentials, options: SalesSyncOptions) {
  const url = options.auditUrl || "https://api-sy-z1.meimeifa.com/salon/order/audit/list";
  const pageSize = options.pageSize || 100;
  const { rows } = await withAuthRetry(credentials, options, () => paginate(async (page) => {
    const body = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
      begin_date: options.orderBeginDate,
      end_date: options.orderEndDate,
      query: "",
      goods: "[]",
      service: "[]",
      course: "[]",
      type: "",
      trashed: "1",
      sort: "3",
      snap_account_id: "",
      pay_account_id: "",
      is_count: "",
      is_specify: "",
      is_cross: "",
      is_exception: "",
      cash_qr_code_ids: "",
      service_status: "",
      is_signed: "",
      used_wechat_discount_card: "",
      not_with_order: "0",
      order_filter_type: "0",
      token: credentials.token,
      session_token: credentials.sessionToken,
      salon_id: credentials.salonId,
      brand_id: credentials.brandId
    });
    const response = await postForm(url, body);
    const data = Array.isArray(response.data) ? response.data : [];
    return {
      data,
      lastPage: Number(response.last_page || 1),
      total: Number(response.total || data.length)
    };
  }));
  return rows.map(extractCourseOrder).filter((row): row is CourseOrderRecord => Boolean(row));
}

export async function fetchCustomers(credentials: SalesSyncCredentials, options: SalesSyncOptions) {
  const base = options.customerUrl || "https://api-yz-prd.meimeifa.com/api/z1/distribution/lite/salon/retail-store-customer/list";
  const pageSize = options.pageSize || 100;
  const { rows } = await withAuthRetry(credentials, options, () => paginate(async (page) => {
    const query = new URLSearchParams({
      search_type: "1",
      keyword: "",
      page: String(page),
      page_size: String(pageSize),
      token: credentials.token,
      session_token: credentials.sessionToken,
      salon_id: credentials.salonId,
      brand_id: credentials.brandId
    });
    const response = await getJson(`${base}?${query}`);
    const data = Array.isArray(response.data) ? response.data : [];
    return { data, lastPage: Number(response.last_page || 1), total: Number(response.total || data.length) };
  }));
  return rows.map((row) => normalizeSnapshotCustomer(row)) as CustomerRecord[];
}

export async function fetchPartners(credentials: SalesSyncCredentials, options: SalesSyncOptions) {
  const base = options.partnerUrl || "https://api-yz-prd.meimeifa.com/api/z1/distribution/lite/salon/retail-store/paginate-list";
  const pageSize = options.pageSize || 100;
  const { rows } = await withAuthRetry(credentials, options, () => paginate(async (page) => {
    const query = new URLSearchParams({
      join_time_start: "",
      join_time_end: "",
      time_type: "1",
      pact_type: "",
      level: "",
      keyword: "",
      set_type: "",
      page: String(page),
      page_size: String(pageSize),
      token: credentials.token,
      session_token: credentials.sessionToken,
      salon_id: credentials.salonId,
      brand_id: credentials.brandId
    });
    const response = await getJson(`${base}?${query}`);
    const data = Array.isArray(response.data) ? response.data : [];
    return { data, lastPage: Number(response.last_page || 1), total: Number(response.total || data.length) };
  }));
  return rows.map((row) => normalizeSnapshotPartner(row)) as PartnerRecord[];
}

export async function syncSalesAnalysis(
  store: SalesAnalysisStore,
  credentials: SalesSyncCredentials,
  options: SalesSyncOptions
) {
  const windows = monthRanges(options.orderBeginDate, options.orderEndDate);
  const chunks = windows.length
    ? windows
    : [{ beginDate: options.orderBeginDate, endDate: options.orderEndDate }];
  let upserted = 0;
  let removed = 0;
  let courseOrders = 0;
  for (const [index, chunk] of chunks.entries()) {
    options.onProgress?.({
      phase: "orders",
      current: index + 1,
      total: chunks.length,
      beginDate: chunk.beginDate,
      endDate: chunk.endDate,
      message: `正在拉取水单 ${chunk.beginDate} ~ ${chunk.endDate}（${index + 1}/${chunks.length}）`
    });
    const rows = await fetchCourseOrders(credentials, {
      ...options,
      orderBeginDate: chunk.beginDate,
      orderEndDate: chunk.endDate
    });
    const orderResult = store.replaceOrdersInRange(chunk.beginDate, chunk.endDate, rows);
    upserted += orderResult.upserted;
    removed += orderResult.removed;
    courseOrders += rows.length;
  }
  options.onProgress?.({ phase: "customers", message: "正在同步客户关系" });
  const customers = await fetchCustomers(credentials, options);
  store.replaceCustomers(customers);
  options.onProgress?.({ phase: "partners", message: "正在同步合伙人关系" });
  const partners = await fetchPartners(credentials, options);
  store.replacePartners(partners);
  options.onProgress?.({ phase: "rebuild", message: "正在重算销售归属" });
  const attributed = rebuildProcessedSales(store);
  store.setMeta("last_sync_error", "");
  store.setMeta("last_sync_at", new Date().toISOString());
  store.setMeta("orders_range", `${options.orderBeginDate}~${options.orderEndDate}`);
  if (options.markInitialDone) store.setMeta("initial_sync_done", "1");
  return {
    orders: { upserted, removed },
    courseOrders,
    customers: customers.length,
    partners: partners.length,
    attributed,
    range: { beginDate: options.orderBeginDate, endDate: options.orderEndDate }
  };
}
