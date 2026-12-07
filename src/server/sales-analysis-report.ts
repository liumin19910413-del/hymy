import type {
  CourseOrderRecord,
  CustomerRecord,
  PartnerRecord,
  PayItem,
  SalesAnalysisStore,
  StoredAttributedOrder
} from "./sales-analysis-store.js";

export type PartnerLike = {
  id: number;
  storePid: number;
  name: string;
  phone: string;
  level: number;
  levelName: string;
  parentId: number;
  parentName: string;
  parentPhone: string;
};

export type SalesAnalysisFilters = {
  beginDate: string;
  endDate: string;
  courseName?: string;
  courseNames?: string[];
  view?: string;
  keyword?: string;
  role?: string;
  shopKeyword?: string;
  cobuilderKeyword?: string;
  shopId?: number;
  shopName?: string;
  personKey?: string;
  unmatched?: boolean;
  memberHandset?: string;
};

export type AttributedOrder = CourseOrderRecord & {
  signedQty: number;
  signedAmount: number;
  payLines: PayItem[];
  shopId: number;
  shopName: string;
  shopPhone: string;
  shopLevelName: string;
  cobuilderId: number;
  cobuilderName: string;
  cobuilderPhone: string;
  cobuilderLevelName: string;
  parentId: number;
  parentName: string;
  parentPhone: string;
  parentLevelName: string;
  superiorId: number;
  superiorName: string;
  superiorPhone: string;
  superiorLevelName: string;
  grandSuperiorId: number;
  grandSuperiorName: string;
  grandSuperiorPhone: string;
  grandSuperiorLevelName: string;
  role: "shop_member" | "shop_self_buy" | "cobuilder_member" | "cobuilder_self_buy" | "unmatched";
  personKey: string;
};

export function isShopRole(level: number, levelName: string) {
  if (level === 1 || level === 3) return true;
  return /店家|店主|本地商家/.test(levelName || "");
}

export function fenToYuan(amount: number) {
  return (Number(amount || 0) / 100).toFixed(2);
}

function emptyBucket() {
  return { qty: 0, amount: 0 };
}

function courseQuery(filters: { courseName?: string; courseNames?: string[] }) {
  return {
    courseName: filters.courseName || "",
    courseNames: filters.courseNames || []
  };
}

function addBucket(target: { qty: number; amount: number }, qty: number, amount: number) {
  target.qty += qty;
  target.amount += amount;
}

export function buildPartnerIndex(partners: PartnerRecord[]) {
  const byId = new Map<number, PartnerLike>();
  const byPhone = new Map<string, PartnerLike>();
  for (const partner of partners) {
    const item: PartnerLike = {
      id: partner.id,
      storePid: partner.storePid || partner.parentId || 0,
      name: partner.nickname,
      phone: partner.inviteHandset,
      level: partner.level,
      levelName: partner.levelName,
      parentId: partner.parentId || partner.storePid || 0,
      parentName: partner.parentNickname || "",
      parentPhone: partner.parentHandset || ""
    };
    byId.set(item.id, item);
    if (item.phone && !byPhone.has(item.phone)) byPhone.set(item.phone, item);
  }
  return { byId, byPhone };
}

export function resolveShop(
  start: PartnerLike | null | undefined,
  byId: Map<number, PartnerLike>,
  fallbackPhone = "",
  byPhone?: Map<string, PartnerLike>
) {
  const seen = new Set<number>();
  const walk = (node: PartnerLike | null | undefined): PartnerLike | null => {
    let current = node || null;
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      if (isShopRole(current.level, current.levelName)) return current;
      current = current.storePid ? byId.get(current.storePid) || null : null;
    }
    return null;
  };
  const fromStart = walk(start);
  if (fromStart) return fromStart;
  if (fallbackPhone && byPhone) return walk(byPhone.get(fallbackPhone));
  return null;
}

function partnerByRef(
  byId: Map<number, PartnerLike>,
  byPhone: Map<string, PartnerLike>,
  id = 0,
  phone = ""
) {
  return (id ? byId.get(id) : undefined) || (phone ? byPhone.get(phone) : undefined) || null;
}

function shopHintFromCustomer(
  customer: CustomerRecord | undefined,
  byId: Map<number, PartnerLike>,
  byPhone: Map<string, PartnerLike>
) {
  if (!customer) return null;
  const retail = partnerByRef(byId, byPhone, customer.retailStoreId, customer.retailStoreMobile);
  const fromRetail = resolveShop(retail, byId);
  if (fromRetail) return fromRetail;
  if (isShopRole(customer.retailStoreLevel, customer.retailStoreLevelName) && (customer.retailStoreName || customer.retailStoreMobile)) {
    return (
      retail ||
      virtualPartner(
        customer.retailStoreId,
        customer.retailStoreName,
        customer.retailStoreMobile,
        customer.retailStoreLevel,
        customer.retailStoreLevelName || "店家"
      )
    );
  }
  const parent = partnerByRef(byId, byPhone, 0, customer.parentRetailStoreMobile);
  const fromParent = resolveShop(parent, byId);
  if (fromParent) return fromParent;
  if (
    isShopRole(customer.parentRetailStoreLevel, customer.parentRetailStoreLevelName) &&
    (customer.parentRetailStoreName || customer.parentRetailStoreMobile)
  ) {
    return (
      parent ||
      virtualPartner(
        0,
        customer.parentRetailStoreName,
        customer.parentRetailStoreMobile,
        customer.parentRetailStoreLevel || 3,
        customer.parentRetailStoreLevelName || "店家"
      )
    );
  }
  return null;
}

function resolveOrderShop(
  start: PartnerLike | null | undefined,
  customer: CustomerRecord | undefined,
  byId: Map<number, PartnerLike>,
  byPhone: Map<string, PartnerLike>,
  customersByPhone: Map<string, CustomerRecord>
) {
  const shop =
    resolveShop(start, byId, customer?.parentRetailStoreMobile, byPhone) ||
    resolveShop(null, byId, customer?.retailStoreMobile, byPhone) ||
    shopHintFromCustomer(customer, byId, byPhone);
  if (shop) return shop;
  if (!start?.phone) return null;
  const ownerCustomer = customersByPhone.get(start.phone);
  if (!ownerCustomer || ownerCustomer === customer) return null;
  return (
    resolveShop(null, byId, ownerCustomer.parentRetailStoreMobile, byPhone) ||
    resolveShop(null, byId, ownerCustomer.retailStoreMobile, byPhone) ||
    shopHintFromCustomer(ownerCustomer, byId, byPhone)
  );
}

export function isActiveCustomerRelation(customer: CustomerRecord) {
  return Number(customer.status) === 1;
}

export function latestCustomerByPhone(customers: CustomerRecord[]) {
  const map = new Map<string, CustomerRecord>();
  for (const customer of customers) {
    const phone = customer.handset;
    if (!phone || !isActiveCustomerRelation(customer)) continue;
    const current = map.get(phone);
    if (!current || String(customer.changeTime || customer.createdAt) > String(current.changeTime || current.createdAt)) {
      map.set(phone, customer);
    }
  }
  return map;
}

function virtualPartner(
  id: number,
  name: string,
  phone: string,
  level: number,
  levelName: string,
  storePid = 0,
  parentName = "",
  parentPhone = ""
): PartnerLike {
  return {
    id: id || -Math.abs(Number(`${phone || "0"}`.slice(-9) || 1)),
    storePid,
    name,
    phone,
    level,
    levelName,
    parentId: storePid,
    parentName,
    parentPhone
  };
}

function cobuilderPersonKey(id: number, phone: string) {
  return `cobuilder:${id || phone || "unknown"}`;
}

function unmatchedPersonKey(phone: string, orderId: number) {
  const normalized = String(phone || "").trim();
  return normalized ? `unmatched:${normalized}` : `unmatched:id:${orderId}`;
}

function resolveParent(
  start: PartnerLike | null | undefined,
  byId: Map<number, PartnerLike>,
  fallbackName = "",
  fallbackPhone = "",
  fallbackLevelName = ""
) {
  const parent = start ? byId.get(start.storePid) || byId.get(start.parentId) || null : null;
  return {
    parentId: parent?.id || start?.parentId || start?.storePid || 0,
    parentName: parent?.name || start?.parentName || fallbackName || "",
    parentPhone: parent?.phone || start?.parentPhone || fallbackPhone || "",
    parentLevelName: parent?.levelName || fallbackLevelName || ""
  };
}

function emptyUpline() {
  return {
    superiorId: 0,
    superiorName: "",
    superiorPhone: "",
    superiorLevelName: "",
    grandSuperiorId: 0,
    grandSuperiorName: "",
    grandSuperiorPhone: "",
    grandSuperiorLevelName: ""
  };
}

function findParentPartner(
  person: PartnerLike | null | undefined,
  byId: Map<number, PartnerLike>,
  fallback?: { id?: number; name?: string; phone?: string; level?: number; levelName?: string } | null
): PartnerLike | null {
  if (person) {
    const found =
      (person.storePid ? byId.get(person.storePid) : undefined) ||
      (person.parentId ? byId.get(person.parentId) : undefined) ||
      null;
    if (found && found.id !== person.id) return found;
    if (person.parentName || person.parentPhone) {
      return virtualPartner(person.parentId || person.storePid, person.parentName, person.parentPhone, 0, "");
    }
  }
  if (fallback && (fallback.name || fallback.phone)) {
    return virtualPartner(
      fallback.id || 0,
      fallback.name || "",
      fallback.phone || "",
      fallback.level || 0,
      fallback.levelName || ""
    );
  }
  return null;
}

function uplineFields(
  superior: PartnerLike | null,
  grandSuperior: PartnerLike | null
) {
  const samePerson =
    Boolean(superior && grandSuperior) &&
    ((superior?.id && grandSuperior?.id && superior.id === grandSuperior.id) ||
      ((superior?.phone || superior?.name) &&
        superior?.phone === grandSuperior?.phone &&
        superior?.name === grandSuperior?.name));
  const grand = samePerson ? null : grandSuperior;
  return {
    superiorId: superior?.id || 0,
    superiorName: superior?.name || "",
    superiorPhone: superior?.phone || "",
    superiorLevelName: superior?.levelName || "",
    grandSuperiorId: grand?.id || 0,
    grandSuperiorName: grand?.name || "",
    grandSuperiorPhone: grand?.phone || "",
    grandSuperiorLevelName: grand?.levelName || ""
  };
}

function buyerUpline(
  buyerPartner: PartnerLike | null | undefined,
  direct: PartnerLike | null | undefined,
  byId: Map<number, PartnerLike>,
  customer?: CustomerRecord
) {
  const customerParentFallback = customer
    ? {
        name: customer.parentRetailStoreName,
        phone: customer.parentRetailStoreMobile,
        level: customer.parentRetailStoreLevel,
        levelName: customer.parentRetailStoreLevelName
      }
    : null;
  if (buyerPartner) {
    const superior = findParentPartner(buyerPartner, byId);
    return uplineFields(superior, findParentPartner(superior, byId));
  }
  if (direct) {
    const superior = direct;
    return uplineFields(superior, findParentPartner(superior, byId, customerParentFallback));
  }
  return emptyUpline();
}

export function attributeOrder(
  order: CourseOrderRecord,
  customersByPhone: Map<string, CustomerRecord>,
  partnersById: Map<number, PartnerLike>,
  partnersByPhone: Map<string, PartnerLike>
): AttributedOrder {
  const signedQty = order.isRefund ? -1 : 1;
  const payLines = (order.isRefund ? order.refundPays : order.pays).map((item) => ({
    type: item.type,
    name: item.name || "未知支付",
    amount: Number(item.amount || 0) * signedQty
  }));
  const signedAmount = payLines.reduce((sum, item) => sum + Number(item.amount || 0), 0) || order.orderAmount * signedQty;
  const base = {
    ...order,
    signedQty,
    signedAmount,
    payLines,
    shopId: 0,
    shopName: "",
    shopPhone: "",
    shopLevelName: "",
    cobuilderId: 0,
    cobuilderName: "",
    cobuilderPhone: "",
    cobuilderLevelName: "",
    parentId: 0,
    parentName: "",
    parentPhone: "",
    parentLevelName: "",
    ...emptyUpline(),
    role: "unmatched" as const,
    personKey: unmatchedPersonKey(order.memberHandset, order.id)
  };

  const phone = order.memberHandset;
  const buyerPartner = phone ? partnersByPhone.get(phone) : undefined;
  const customer = phone ? customersByPhone.get(phone) : undefined;

  const applyShop = (shop: PartnerLike | null, extra: Partial<AttributedOrder>) => {
    if (!shop) return { ...base, ...extra };
    return {
      ...base,
      ...extra,
      shopId: shop.id,
      shopName: shop.name,
      shopPhone: shop.phone,
      shopLevelName: shop.levelName || (shop.level === 1 ? "本地商家" : "店家")
    };
  };

  if (buyerPartner) {
    if (isShopRole(buyerPartner.level, buyerPartner.levelName)) {
      return applyShop(buyerPartner, {
        role: "shop_self_buy",
        personKey: `shop_self_buy:${buyerPartner.id}`,
        ...buyerUpline(buyerPartner, null, partnersById, customer)
      });
    }
    const shop = resolveOrderShop(buyerPartner, customer, partnersById, partnersByPhone, customersByPhone);
    return applyShop(shop, {
      role: "cobuilder_self_buy",
      personKey: cobuilderPersonKey(buyerPartner.id, buyerPartner.phone),
      cobuilderId: buyerPartner.id,
      cobuilderName: buyerPartner.name,
      cobuilderPhone: buyerPartner.phone,
      cobuilderLevelName: buyerPartner.levelName,
      ...resolveParent(
        buyerPartner,
        partnersById,
        customer?.parentRetailStoreName,
        customer?.parentRetailStoreMobile,
        customer?.parentRetailStoreLevelName
      ),
      ...buyerUpline(buyerPartner, null, partnersById, customer)
    });
  }

  if (customer) {
    const direct =
      partnersById.get(customer.retailStoreId) ||
      partnersByPhone.get(customer.retailStoreMobile) ||
      virtualPartner(
        customer.retailStoreId,
        customer.retailStoreName,
        customer.retailStoreMobile,
        customer.retailStoreLevel,
        customer.retailStoreLevelName,
        0,
        customer.parentRetailStoreName,
        customer.parentRetailStoreMobile
      );
    if (isShopRole(direct.level, direct.levelName)) {
      return applyShop(direct, {
        role: "shop_member",
        personKey: `shop_member:${direct.id}`,
        ...buyerUpline(null, direct, partnersById, customer)
      });
    }
    const shop = resolveOrderShop(direct, customer, partnersById, partnersByPhone, customersByPhone);
    return applyShop(shop, {
      role: "cobuilder_member",
      personKey: cobuilderPersonKey(direct.id, direct.phone),
      cobuilderId: direct.id,
      cobuilderName: direct.name,
      cobuilderPhone: direct.phone,
      cobuilderLevelName: direct.levelName,
      ...resolveParent(
        direct,
        partnersById,
        customer.parentRetailStoreName,
        customer.parentRetailStoreMobile,
        customer.parentRetailStoreLevelName
      ),
      ...buyerUpline(null, direct, partnersById, customer)
    });
  }

  return base;
}

export function attributeOrders(
  orders: CourseOrderRecord[],
  customers: CustomerRecord[],
  partners: PartnerRecord[]
) {
  const { byId, byPhone } = buildPartnerIndex(partners);
  const customersByPhone = latestCustomerByPhone(customers);
  return orders.map((order) => attributeOrder(order, customersByPhone, byId, byPhone));
}

export function toStoredAttributedOrder(order: AttributedOrder): StoredAttributedOrder {
  return {
    id: order.id,
    orderDate: order.orderDate,
    orderDay: order.orderDay,
    isRefund: order.isRefund,
    memberName: order.memberName,
    memberHandset: order.memberHandset,
    courseName: order.courseName,
    signedQty: order.signedQty,
    signedAmount: order.signedAmount,
    pays: order.payLines,
    shopId: order.shopId,
    shopName: order.shopName,
    shopPhone: order.shopPhone,
    shopLevelName: order.shopLevelName,
    cobuilderId: order.cobuilderId,
    cobuilderName: order.cobuilderName,
    cobuilderPhone: order.cobuilderPhone,
    cobuilderLevelName: order.cobuilderLevelName,
    parentId: order.parentId,
    parentName: order.parentName,
    parentPhone: order.parentPhone,
    parentLevelName: order.parentLevelName,
    superiorId: order.superiorId,
    superiorName: order.superiorName,
    superiorPhone: order.superiorPhone,
    superiorLevelName: order.superiorLevelName,
    grandSuperiorId: order.grandSuperiorId,
    grandSuperiorName: order.grandSuperiorName,
    grandSuperiorPhone: order.grandSuperiorPhone,
    grandSuperiorLevelName: order.grandSuperiorLevelName,
    role: order.role,
    personKey: order.personKey
  };
}

export function rebuildProcessedSales(store: SalesAnalysisStore) {
  const attributed = attributeOrders(store.listAllOrders(), store.mappedCustomers(), store.mappedPartners());
  return store.replaceAttributedOrders(attributed.map(toStoredAttributedOrder));
}

export function ensureProcessedSales(store: SalesAnalysisStore) {
  if (store.attributedIsFresh()) return { rebuilt: false };
  return { rebuilt: true, count: rebuildProcessedSales(store) };
}

function metaValue(store: SalesAnalysisStore, key: string) {
  return store.getMeta(key)?.value || "";
}

function latestSyncAt(store: SalesAnalysisStore) {
  return [
    metaValue(store, "last_sync_at"),
    metaValue(store, "orders_synced_at"),
    metaValue(store, "orders_seeded_at"),
    metaValue(store, "customers_synced_at"),
    metaValue(store, "partners_synced_at"),
    metaValue(store, "attributed_at")
  ]
    .filter(Boolean)
    .sort()
    .at(-1) || "";
}

function syncPayload(store: SalesAnalysisStore) {
  return {
    lastSyncAt: latestSyncAt(store),
    orders: store.getMeta("orders_synced_at"),
    customers: store.getMeta("customers_synced_at"),
    partners: store.getMeta("partners_synced_at"),
    attributed: store.getMeta("attributed_at"),
    lastError: store.getMeta("last_sync_error"),
    counts: store.counts(),
    running: metaValue(store, "sync_running") === "1",
    mode: metaValue(store, "sync_mode"),
    range: metaValue(store, "sync_range"),
    message: metaValue(store, "sync_message"),
    initialDone: metaValue(store, "initial_sync_done") === "1"
  };
}

function asTotals(qty: unknown, amount: unknown) {
  return { qty: Number(qty || 0), amount: Number(amount || 0) };
}

type Totals = { qty: number; amount: number };

function matchesCobuilderKeyword(
  row: { cobuilderName: string; cobuilderPhone: string; parentName: string; parentPhone: string },
  keyword = ""
) {
  const needle = String(keyword || "").trim().toLowerCase();
  if (!needle) return true;
  return [row.cobuilderName, row.cobuilderPhone, row.parentName, row.parentPhone].some((value) =>
    String(value || "").toLowerCase().includes(needle)
  );
}

export function orderRoleLabel(role: string) {
  if (role === "shop_member") return "店家的客户";
  if (role === "shop_self_buy") return "店家自己购买";
  if (role === "cobuilder_member") return "共建的客户";
  if (role === "cobuilder_self_buy") return "共建自己购买";
  if (role === "unmatched") return "未归属";
  return role || "";
}

export function serializeAttributedOrder(order: AttributedOrder | StoredAttributedOrder) {
  return {
    id: order.id,
    orderDate: order.orderDate,
    memberName: order.memberName,
    memberHandset: order.memberHandset,
    courseName: order.courseName,
    isRefund: order.isRefund,
    amount: order.signedAmount,
    pays: "payLines" in order ? order.payLines : order.pays,
    role: order.role,
    roleLabel: orderRoleLabel(order.role),
    shopId: order.shopId,
    shopName: order.shopName,
    shopPhone: order.shopPhone,
    shopLevelName: order.shopLevelName,
    cobuilderId: order.cobuilderId,
    cobuilderName: order.cobuilderName,
    cobuilderPhone: order.cobuilderPhone,
    cobuilderLevelName: order.cobuilderLevelName,
    parentName: order.parentName,
    parentPhone: order.parentPhone,
    parentLevelName: order.parentLevelName,
    superiorName: order.superiorName,
    superiorPhone: order.superiorPhone,
    superiorLevelName: order.superiorLevelName,
    grandSuperiorName: order.grandSuperiorName,
    grandSuperiorPhone: order.grandSuperiorPhone,
    grandSuperiorLevelName: order.grandSuperiorLevelName
  };
}

export function buildCobuilderSalesReport(store: SalesAnalysisStore, filters: SalesAnalysisFilters) {
  ensureProcessedSales(store);
  const grouped = store.aggregateCobuilderRows({
    beginDate: filters.beginDate,
    endDate: filters.endDate,
    ...courseQuery(filters)
  });
  const cobuilderRows = grouped.map((row) => ({
    cobuilderId: Number(row.cobuilderId || 0),
    cobuilderName: String(row.cobuilderName || ""),
    cobuilderPhone: String(row.cobuilderPhone || ""),
    parentId: Number(row.parentId || 0),
    parentName: String(row.parentName || ""),
    parentPhone: String(row.parentPhone || ""),
    courseName: String(row.courseName || ""),
    personKey: String(row.personKey || ""),
    cobuilderLevelName: String(row.cobuilderLevelName || ""),
    sold: asTotals(row.soldQty, row.soldAmount),
    purchase: asTotals(row.purchaseQty, row.purchaseAmount),
    total: asTotals(row.totalQty, row.totalAmount)
  }));
  const personTotals = new Map<string, Totals>();
  for (const row of cobuilderRows) {
    const personKey = `${row.cobuilderId}::${row.cobuilderName}::${row.cobuilderPhone}`;
    const personTotal = personTotals.get(personKey) || emptyBucket();
    addBucket(personTotal, row.total.qty, row.total.amount);
    personTotals.set(personKey, personTotal);
  }
  const rows = cobuilderRows
    .filter((row) => matchesCobuilderKeyword(row, filters.keyword))
    .sort((left, right) => {
      const leftPerson = personTotals.get(`${left.cobuilderId}::${left.cobuilderName}::${left.cobuilderPhone}`)?.amount || 0;
      const rightPerson = personTotals.get(`${right.cobuilderId}::${right.cobuilderName}::${right.cobuilderPhone}`)?.amount || 0;
      if (rightPerson !== leftPerson) return rightPerson - leftPerson;
      if (left.cobuilderName !== right.cobuilderName) return left.cobuilderName.localeCompare(right.cobuilderName, "zh-CN");
      return right.total.amount - left.total.amount;
    });

  const metrics = {
    cobuilderCount: new Set(rows.map((row) => `${row.cobuilderId}::${row.cobuilderName}::${row.cobuilderPhone}`)).size,
    soldQty: rows.reduce((sum, row) => sum + row.sold.qty, 0),
    soldAmount: rows.reduce((sum, row) => sum + row.sold.amount, 0),
    purchaseQty: rows.reduce((sum, row) => sum + row.purchase.qty, 0),
    purchaseAmount: rows.reduce((sum, row) => sum + row.purchase.amount, 0),
    qty: rows.reduce((sum, row) => sum + row.total.qty, 0),
    amount: rows.reduce((sum, row) => sum + row.total.amount, 0),
    matchedQty: 0,
    matchedAmount: 0,
    unmatchedQty: 0,
    unmatchedAmount: 0,
    shopCount: 0
  };

  return {
    filters: { ...filters, view: "cobuilder" },
    view: "cobuilder",
    generatedAt: new Date().toISOString(),
    metrics,
    payTotals: store.aggregatePayTotals({
      beginDate: filters.beginDate,
      endDate: filters.endDate,
      ...courseQuery(filters),
      cobuilderOnly: true
    }),
    courses: store.listCourseNames(),
    rows,
    unmatchedRows: [],
    sync: syncPayload(store)
  };
}

export function buildCourseSalesReport(store: SalesAnalysisStore, filters: SalesAnalysisFilters) {
  ensureProcessedSales(store);
  const query = {
    beginDate: filters.beginDate,
    endDate: filters.endDate,
    ...courseQuery(filters)
  };
  const rows = store.aggregateCourseRows(query)
    .map((row) => ({
      courseName: String(row.courseName || ""),
      qty: Number(row.qty || 0),
      amount: Number(row.amount || 0)
    }))
    .sort((left, right) => {
      if (right.amount !== left.amount) return right.amount - left.amount;
      return left.courseName.localeCompare(right.courseName, "zh-CN");
    });
  const metrics = store.aggregateMetrics(query);
  return {
    filters: { ...filters, view: "course" },
    view: "course",
    generatedAt: new Date().toISOString(),
    metrics: {
      qty: metrics.qty,
      amount: metrics.amount,
      matchedQty: metrics.matchedQty,
      matchedAmount: metrics.matchedAmount,
      unmatchedQty: metrics.unmatchedQty,
      unmatchedAmount: metrics.unmatchedAmount,
      shopCount: metrics.shopCount,
      courseCount: rows.length
    },
    payTotals: store.aggregatePayTotals(query),
    courses: store.listCourseNames(),
    rows,
    unmatchedRows: [],
    sync: syncPayload(store)
  };
}

export function buildOrderSalesReport(store: SalesAnalysisStore, filters: SalesAnalysisFilters) {
  ensureProcessedSales(store);
  const query = {
    beginDate: filters.beginDate,
    endDate: filters.endDate,
    ...courseQuery(filters),
    keyword: filters.keyword || "",
    role: filters.role || "",
    shopKeyword: filters.shopKeyword || "",
    cobuilderKeyword: filters.cobuilderKeyword || "",
    shopId: filters.shopId || undefined,
    shopName: filters.shopName || "",
    personKey: filters.personKey || "",
    unmatched: filters.unmatched || false,
    memberHandset: filters.memberHandset || ""
  };
  const attributed = store.listAttributed(query);
  const rows = attributed.map(serializeAttributedOrder);
  const metrics = store.aggregateMetrics(query);
  return {
    filters: { ...filters, view: "orders" },
    view: "orders",
    generatedAt: new Date().toISOString(),
    metrics: {
      ...metrics,
      cobuilderCount: 0,
      soldQty: 0,
      soldAmount: 0,
      purchaseQty: 0,
      purchaseAmount: 0,
      orderCount: rows.length
    },
    payTotals: store.aggregatePayTotals(query),
    courses: store.listCourseNames(),
    rows,
    unmatchedRows: [],
    sync: syncPayload(store)
  };
}

export function buildSalesAnalysisReport(
  store: SalesAnalysisStore,
  filters: SalesAnalysisFilters
) {
  if (String(filters.view || "shop") === "cobuilder") return buildCobuilderSalesReport(store, filters);
  if (String(filters.view || "shop") === "course") return buildCourseSalesReport(store, filters);
  if (String(filters.view || "shop") === "orders") return buildOrderSalesReport(store, filters);
  ensureProcessedSales(store);
  const query = {
    beginDate: filters.beginDate,
    endDate: filters.endDate,
    ...courseQuery(filters)
  };
  const shopRows = store.aggregateShopRows(query).map((row) => ({
    shopId: Number(row.shopId || 0),
    shopName: String(row.shopName || ""),
    shopPhone: String(row.shopPhone || ""),
    shopLevelName: String(row.shopLevelName || ""),
    courseName: String(row.courseName || ""),
    self: asTotals(row.selfQty, row.selfAmount),
    team: asTotals(row.teamQty, row.teamAmount),
    purchase: asTotals(row.purchaseQty, row.purchaseAmount),
    total: asTotals(row.totalQty, row.totalAmount)
  }));
  const shopTotals = new Map<string, Totals>();
  for (const row of shopRows) {
    const shopKey = `${row.shopId}::${row.shopName}::${row.shopPhone}`;
    const shopTotal = shopTotals.get(shopKey) || emptyBucket();
    addBucket(shopTotal, row.total.qty, row.total.amount);
    shopTotals.set(shopKey, shopTotal);
  }
  const rows = shopRows.sort((left, right) => {
    const leftShop = shopTotals.get(`${left.shopId}::${left.shopName}::${left.shopPhone}`)?.amount || 0;
    const rightShop = shopTotals.get(`${right.shopId}::${right.shopName}::${right.shopPhone}`)?.amount || 0;
    if (rightShop !== leftShop) return rightShop - leftShop;
    if (left.shopName !== right.shopName) return left.shopName.localeCompare(right.shopName, "zh-CN");
    return right.total.amount - left.total.amount;
  });
  const unmatchedRows = store.aggregateUnmatchedRows(query)
    .map((row) => ({ courseName: row.courseName, qty: Number(row.qty || 0), amount: Number(row.amount || 0) }))
    .sort((left, right) => right.amount - left.amount);
  const metrics = store.aggregateMetrics(query);

  return {
    filters: { ...filters, view: "shop" },
    view: "shop",
    generatedAt: new Date().toISOString(),
    metrics: {
      qty: metrics.matchedQty,
      amount: metrics.matchedAmount,
      matchedQty: metrics.matchedQty,
      matchedAmount: metrics.matchedAmount,
      unmatchedQty: metrics.unmatchedQty,
      unmatchedAmount: metrics.unmatchedAmount,
      shopCount: metrics.shopCount
    },
    payTotals: store.aggregatePayTotals(query),
    courses: store.listCourseNames(),
    rows,
    unmatchedRows,
    sync: syncPayload(store)
  };
}

export function buildSalesPeopleDetail(
  store: SalesAnalysisStore,
  filters: {
    beginDate: string;
    endDate: string;
    courseName: string;
    shopId: number;
    shopName?: string;
    shopPhone?: string;
    unmatched?: boolean;
  }
) {
  ensureProcessedSales(store);
  const attributed = store.listAttributed(
    filters.unmatched
      ? {
          beginDate: filters.beginDate,
          endDate: filters.endDate,
          ...courseQuery(filters),
          unmatched: true,
          memberHandset: filters.shopPhone || ""
        }
      : {
          beginDate: filters.beginDate,
          endDate: filters.endDate,
          ...courseQuery(filters),
          shopId: filters.shopId || undefined,
          shopName: filters.shopId ? undefined : filters.shopName
        }
  );

  const people = new Map<string, {
    personKey: string;
    name: string;
    phone: string;
    role: string;
    member: Totals;
    purchase: Totals;
    total: Totals;
  }>();

  const ensure = (personKey: string, name: string, phone: string, role: string) => {
    const current = people.get(personKey) || {
      personKey,
      name,
      phone,
      role,
      member: emptyBucket(),
      purchase: emptyBucket(),
      total: emptyBucket()
    };
    people.set(personKey, current);
    return current;
  };

  for (const order of attributed) {
    if (order.role === "shop_member") {
      const row = ensure(`shop_member:${order.shopId}`, `${order.shopName}本人`, order.shopPhone, "shop_member");
      addBucket(row.member, order.signedQty, order.signedAmount);
      addBucket(row.total, order.signedQty, order.signedAmount);
    } else if (order.role === "shop_self_buy") {
      const row = ensure(`shop_self_buy:${order.shopId}`, `${order.shopName}自购`, order.shopPhone, "shop_self_buy");
      addBucket(row.purchase, order.signedQty, order.signedAmount);
      addBucket(row.total, order.signedQty, order.signedAmount);
    } else if (order.role === "unmatched") {
      const row = ensure(
        order.personKey || unmatchedPersonKey(order.memberHandset, order.id),
        order.memberName || "未归属",
        order.memberHandset,
        "unmatched"
      );
      addBucket(row.purchase, order.signedQty, order.signedAmount);
      addBucket(row.total, order.signedQty, order.signedAmount);
    } else if (order.cobuilderId || order.cobuilderName) {
      const row = ensure(
        order.personKey || cobuilderPersonKey(order.cobuilderId, order.cobuilderPhone),
        order.cobuilderName,
        order.cobuilderPhone,
        "cobuilder"
      );
      if (order.role === "cobuilder_self_buy") addBucket(row.purchase, order.signedQty, order.signedAmount);
      else addBucket(row.member, order.signedQty, order.signedAmount);
      addBucket(row.total, order.signedQty, order.signedAmount);
    }
  }

  const rows = [...people.values()].sort((left, right) => {
    const rank = (role: string) => (role === "shop_member" ? 0 : role === "shop_self_buy" ? 1 : 2);
    const diff = rank(left.role) - rank(right.role);
    if (diff !== 0) return diff;
    return right.total.amount - left.total.amount;
  });

  return {
    shopId: filters.shopId,
    shopName: attributed[0]?.shopName || filters.shopName || "",
    courseName: filters.courseName,
    rows
  };
}

export function listAttributedOrders(
  store: SalesAnalysisStore,
  filters: {
    beginDate: string;
    endDate: string;
    courseName?: string;
    courseNames?: string[];
    shopId?: number;
    shopName?: string;
    personKey?: string;
    unmatched?: boolean;
    memberHandset?: string;
  }
) {
  ensureProcessedSales(store);
  return store.listAttributed({
    beginDate: filters.beginDate,
    endDate: filters.endDate,
    ...courseQuery(filters),
    shopId: filters.unmatched ? undefined : filters.shopId,
    shopName: filters.unmatched ? undefined : filters.shopName,
    personKey: filters.personKey,
    unmatched: filters.unmatched,
    memberHandset: filters.memberHandset || ""
  }).map(serializeAttributedOrder);
}
