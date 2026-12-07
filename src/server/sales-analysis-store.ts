import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

export type PayItem = {
  type?: number;
  name: string;
  amount: number;
};

export type CourseOrderRecord = {
  id: number;
  systemCode: string;
  salonCode: string;
  orderDate: string;
  orderDay: string;
  type: number;
  orderType: number;
  orderStatus: number;
  isRefund: number;
  orderAmount: number;
  receiveAmount: number;
  memberId: number;
  memberName: string;
  memberHandset: string;
  courseId: number;
  courseName: string;
  memberCourseId: number;
  memberCourseNum: string;
  pays: PayItem[];
  refundPays: PayItem[];
};

export type CustomerRecord = {
  id: number;
  memberId: number;
  handset: string;
  nickname: string;
  status: number;
  retailStoreId: number;
  retailStoreMemberId: number;
  retailStoreName: string;
  retailStoreMobile: string;
  retailStoreLevel: number;
  retailStoreLevelName: string;
  parentRetailStoreName: string;
  parentRetailStoreMobile: string;
  parentRetailStoreLevel: number;
  parentRetailStoreLevelName: string;
  createdAt: string;
  changeTime: string;
};

export type PartnerRecord = {
  id: number;
  storePid: number;
  memberId: number;
  nickname: string;
  inviteHandset: string;
  level: number;
  levelName: string;
  joinTime: string;
  parentId: number;
  parentNickname: string;
  parentHandset: string;
};

export type StoredAttributedOrder = {
  id: number;
  orderDate: string;
  orderDay: string;
  isRefund: number;
  memberName: string;
  memberHandset: string;
  courseName: string;
  signedQty: number;
  signedAmount: number;
  pays: PayItem[];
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
  role: string;
  personKey: string;
};

export type AttributedQuery = {
  beginDate: string;
  endDate: string;
  courseName?: string;
  courseNames?: string[];
  keyword?: string;
  shopKeyword?: string;
  cobuilderKeyword?: string;
  role?: string;
  shopId?: number;
  shopName?: string;
  personKey?: string;
  unmatched?: boolean;
  roles?: string[];
  memberHandset?: string;
};

const unmatchedSql = "role = 'unmatched'";

export function courseNamesFromFilters(filters: { courseName?: string; courseNames?: string[] }) {
  const names = [...(Array.isArray(filters.courseNames) ? filters.courseNames : []), filters.courseName || ""]
    .map((name) => String(name || "").trim())
    .filter(Boolean);
  return [...new Set(names)];
}

function applyCourseNameFilter(clauses: string[], params: Array<string | number>, filters: { courseName?: string; courseNames?: string[] }) {
  const names = courseNamesFromFilters(filters);
  if (!names.length) return;
  const firstName = names[0];
  if (names.length === 1 && firstName) {
    clauses.push("course_name = ?");
    params.push(firstName);
    return;
  }
  clauses.push(`course_name IN (${names.map(() => "?").join(", ")})`);
  params.push(...names);
}

function nowIso() {
  return new Date().toISOString();
}

function asNumber(value: unknown, fallback = 0) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : fallback;
}

function asText(value: unknown) {
  return String(value || "").trim();
}

export function createSalesAnalysisStore(databasePath: string) {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  database.pragma("journal_mode = WAL");
  database.pragma("busy_timeout = 8000");
  database.exec(`
    CREATE TABLE IF NOT EXISTS sales_course_orders (
      id INTEGER PRIMARY KEY,
      system_code TEXT NOT NULL DEFAULT '',
      salon_code TEXT NOT NULL DEFAULT '',
      order_date TEXT NOT NULL,
      order_day TEXT NOT NULL,
      type INTEGER NOT NULL DEFAULT 0,
      order_type INTEGER NOT NULL DEFAULT 0,
      order_status INTEGER NOT NULL DEFAULT 0,
      is_refund INTEGER NOT NULL DEFAULT 0,
      order_amount INTEGER NOT NULL DEFAULT 0,
      receive_amount INTEGER NOT NULL DEFAULT 0,
      member_id INTEGER NOT NULL DEFAULT 0,
      member_name TEXT NOT NULL DEFAULT '',
      member_handset TEXT NOT NULL DEFAULT '',
      course_id INTEGER NOT NULL DEFAULT 0,
      course_name TEXT NOT NULL DEFAULT '',
      member_course_id INTEGER NOT NULL DEFAULT 0,
      member_course_num TEXT NOT NULL DEFAULT '',
      pays_json TEXT NOT NULL DEFAULT '[]',
      refund_pays_json TEXT NOT NULL DEFAULT '[]',
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sales_course_orders_day_idx ON sales_course_orders(order_day);
    CREATE INDEX IF NOT EXISTS sales_course_orders_handset_idx ON sales_course_orders(member_handset);
    CREATE INDEX IF NOT EXISTS sales_course_orders_course_idx ON sales_course_orders(course_name);

    CREATE TABLE IF NOT EXISTS sales_customers (
      id INTEGER PRIMARY KEY,
      member_id INTEGER NOT NULL DEFAULT 0,
      handset TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL DEFAULT '',
      status INTEGER NOT NULL DEFAULT 0,
      retail_store_id INTEGER NOT NULL DEFAULT 0,
      retail_store_member_id INTEGER NOT NULL DEFAULT 0,
      retail_store_name TEXT NOT NULL DEFAULT '',
      retail_store_mobile TEXT NOT NULL DEFAULT '',
      retail_store_level INTEGER NOT NULL DEFAULT 0,
      retail_store_level_name TEXT NOT NULL DEFAULT '',
      parent_retail_store_name TEXT NOT NULL DEFAULT '',
      parent_retail_store_mobile TEXT NOT NULL DEFAULT '',
      parent_retail_store_level INTEGER NOT NULL DEFAULT 0,
      parent_retail_store_level_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      change_time TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sales_customers_handset_idx ON sales_customers(handset);

    CREATE TABLE IF NOT EXISTS sales_partners (
      id INTEGER PRIMARY KEY,
      store_pid INTEGER NOT NULL DEFAULT 0,
      member_id INTEGER NOT NULL DEFAULT 0,
      nickname TEXT NOT NULL DEFAULT '',
      invite_handset TEXT NOT NULL DEFAULT '',
      level INTEGER NOT NULL DEFAULT 0,
      level_name TEXT NOT NULL DEFAULT '',
      join_time TEXT NOT NULL DEFAULT '',
      parent_id INTEGER NOT NULL DEFAULT 0,
      parent_nickname TEXT NOT NULL DEFAULT '',
      parent_handset TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sales_partners_handset_idx ON sales_partners(invite_handset);
    CREATE INDEX IF NOT EXISTS sales_partners_pid_idx ON sales_partners(store_pid);

    CREATE TABLE IF NOT EXISTS sales_sync_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sales_attributed_orders (
      id INTEGER PRIMARY KEY,
      order_date TEXT NOT NULL DEFAULT '',
      order_day TEXT NOT NULL,
      is_refund INTEGER NOT NULL DEFAULT 0,
      member_name TEXT NOT NULL DEFAULT '',
      member_handset TEXT NOT NULL DEFAULT '',
      course_name TEXT NOT NULL DEFAULT '',
      signed_qty INTEGER NOT NULL DEFAULT 0,
      signed_amount INTEGER NOT NULL DEFAULT 0,
      pays_json TEXT NOT NULL DEFAULT '[]',
      shop_id INTEGER NOT NULL DEFAULT 0,
      shop_name TEXT NOT NULL DEFAULT '',
      shop_phone TEXT NOT NULL DEFAULT '',
      shop_level_name TEXT NOT NULL DEFAULT '',
      cobuilder_id INTEGER NOT NULL DEFAULT 0,
      cobuilder_name TEXT NOT NULL DEFAULT '',
      cobuilder_phone TEXT NOT NULL DEFAULT '',
      cobuilder_level_name TEXT NOT NULL DEFAULT '',
      parent_id INTEGER NOT NULL DEFAULT 0,
      parent_name TEXT NOT NULL DEFAULT '',
      parent_phone TEXT NOT NULL DEFAULT '',
      parent_level_name TEXT NOT NULL DEFAULT '',
      superior_id INTEGER NOT NULL DEFAULT 0,
      superior_name TEXT NOT NULL DEFAULT '',
      superior_phone TEXT NOT NULL DEFAULT '',
      superior_level_name TEXT NOT NULL DEFAULT '',
      grand_superior_id INTEGER NOT NULL DEFAULT 0,
      grand_superior_name TEXT NOT NULL DEFAULT '',
      grand_superior_phone TEXT NOT NULL DEFAULT '',
      grand_superior_level_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'unmatched',
      person_key TEXT NOT NULL DEFAULT '',
      attributed_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sales_attributed_orders_day_idx ON sales_attributed_orders(order_day);
    CREATE INDEX IF NOT EXISTS sales_attributed_orders_course_idx ON sales_attributed_orders(course_name);
    CREATE INDEX IF NOT EXISTS sales_attributed_orders_shop_idx ON sales_attributed_orders(shop_id, shop_name);
    CREATE INDEX IF NOT EXISTS sales_attributed_orders_role_idx ON sales_attributed_orders(role);
    CREATE INDEX IF NOT EXISTS sales_attributed_orders_person_idx ON sales_attributed_orders(person_key);

    CREATE TABLE IF NOT EXISTS sales_attributed_pays (
      order_id INTEGER NOT NULL,
      order_day TEXT NOT NULL,
      course_name TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      amount INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS sales_attributed_pays_day_idx ON sales_attributed_pays(order_day);
    CREATE INDEX IF NOT EXISTS sales_attributed_pays_order_idx ON sales_attributed_pays(order_id);
  `);

  const upsertOrder = database.prepare(`
    INSERT INTO sales_course_orders (
      id, system_code, salon_code, order_date, order_day, type, order_type, order_status,
      is_refund, order_amount, receive_amount, member_id, member_name, member_handset,
      course_id, course_name, member_course_id, member_course_num, pays_json, refund_pays_json, synced_at
    ) VALUES (
      @id, @systemCode, @salonCode, @orderDate, @orderDay, @type, @orderType, @orderStatus,
      @isRefund, @orderAmount, @receiveAmount, @memberId, @memberName, @memberHandset,
      @courseId, @courseName, @memberCourseId, @memberCourseNum, @paysJson, @refundPaysJson, @syncedAt
    )
    ON CONFLICT(id) DO UPDATE SET
      system_code = excluded.system_code,
      salon_code = excluded.salon_code,
      order_date = excluded.order_date,
      order_day = excluded.order_day,
      type = excluded.type,
      order_type = excluded.order_type,
      order_status = excluded.order_status,
      is_refund = excluded.is_refund,
      order_amount = excluded.order_amount,
      receive_amount = excluded.receive_amount,
      member_id = excluded.member_id,
      member_name = excluded.member_name,
      member_handset = excluded.member_handset,
      course_id = excluded.course_id,
      course_name = excluded.course_name,
      member_course_id = excluded.member_course_id,
      member_course_num = excluded.member_course_num,
      pays_json = excluded.pays_json,
      refund_pays_json = excluded.refund_pays_json,
      synced_at = excluded.synced_at
  `);

  const insertCustomer = database.prepare(`
    INSERT INTO sales_customers (
      id, member_id, handset, nickname, status, retail_store_id, retail_store_member_id,
      retail_store_name, retail_store_mobile, retail_store_level, retail_store_level_name,
      parent_retail_store_name, parent_retail_store_mobile, parent_retail_store_level,
      parent_retail_store_level_name, created_at, change_time, synced_at
    ) VALUES (
      @id, @memberId, @handset, @nickname, @status, @retailStoreId, @retailStoreMemberId,
      @retailStoreName, @retailStoreMobile, @retailStoreLevel, @retailStoreLevelName,
      @parentRetailStoreName, @parentRetailStoreMobile, @parentRetailStoreLevel,
      @parentRetailStoreLevelName, @createdAt, @changeTime, @syncedAt
    )
  `);

  const insertPartner = database.prepare(`
    INSERT INTO sales_partners (
      id, store_pid, member_id, nickname, invite_handset, level, level_name, join_time,
      parent_id, parent_nickname, parent_handset, synced_at
    ) VALUES (
      @id, @storePid, @memberId, @nickname, @inviteHandset, @level, @levelName, @joinTime,
      @parentId, @parentNickname, @parentHandset, @syncedAt
    )
  `);

  function setMeta(key: string, value: string) {
    database.prepare(`
      INSERT INTO sales_sync_meta (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).run(key, value, nowIso());
  }

  function getMeta(key: string) {
    const row = database.prepare("SELECT value, updated_at FROM sales_sync_meta WHERE key = ?").get(key) as
      | { value: string; updated_at: string }
      | undefined;
    return row || null;
  }

  function parsePays(value: string): PayItem[] {
    try {
      const parsed = JSON.parse(value || "[]") as PayItem[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function mapOrder(row: Record<string, unknown>): CourseOrderRecord {
    return {
      id: asNumber(row.id),
      systemCode: asText(row.system_code),
      salonCode: asText(row.salon_code),
      orderDate: asText(row.order_date),
      orderDay: asText(row.order_day),
      type: asNumber(row.type),
      orderType: asNumber(row.order_type),
      orderStatus: asNumber(row.order_status),
      isRefund: asNumber(row.is_refund),
      orderAmount: asNumber(row.order_amount),
      receiveAmount: asNumber(row.receive_amount),
      memberId: asNumber(row.member_id),
      memberName: asText(row.member_name),
      memberHandset: asText(row.member_handset),
      courseId: asNumber(row.course_id),
      courseName: asText(row.course_name),
      memberCourseId: asNumber(row.member_course_id),
      memberCourseNum: asText(row.member_course_num),
      pays: parsePays(String(row.pays_json || "[]")),
      refundPays: parsePays(String(row.refund_pays_json || "[]"))
    };
  }

  const replaceOrdersInRange = database.transaction((beginDay: string, endDay: string, orders: CourseOrderRecord[]) => {
    const syncedAt = nowIso();
    const keepIds = new Set(orders.map((order) => order.id));
    const existing = database.prepare(
      "SELECT id FROM sales_course_orders WHERE order_day >= ? AND order_day <= ?"
    ).all(beginDay, endDay) as Array<{ id: number }>;
    const remove = database.prepare("DELETE FROM sales_course_orders WHERE id = ?");
    for (const row of existing) {
      if (!keepIds.has(row.id)) remove.run(row.id);
    }
    for (const order of orders) {
      upsertOrder.run({
        id: order.id,
        systemCode: order.systemCode,
        salonCode: order.salonCode,
        orderDate: order.orderDate,
        orderDay: order.orderDay,
        type: order.type,
        orderType: order.orderType,
        orderStatus: order.orderStatus,
        isRefund: order.isRefund,
        orderAmount: order.orderAmount,
        receiveAmount: order.receiveAmount,
        memberId: order.memberId,
        memberName: order.memberName,
        memberHandset: order.memberHandset,
        courseId: order.courseId,
        courseName: order.courseName,
        memberCourseId: order.memberCourseId,
        memberCourseNum: order.memberCourseNum,
        paysJson: JSON.stringify(order.pays || []),
        refundPaysJson: JSON.stringify(order.refundPays || []),
        syncedAt
      });
    }
    setMeta("orders_synced_at", syncedAt);
    setMeta("orders_range", `${beginDay}~${endDay}`);
    return { upserted: orders.length, removed: existing.filter((row) => !keepIds.has(row.id)).length };
  });

  const upsertOrdersKeepHistory = database.transaction((orders: CourseOrderRecord[]) => {
    const syncedAt = nowIso();
    for (const order of orders) {
      upsertOrder.run({
        id: order.id,
        systemCode: order.systemCode,
        salonCode: order.salonCode,
        orderDate: order.orderDate,
        orderDay: order.orderDay,
        type: order.type,
        orderType: order.orderType,
        orderStatus: order.orderStatus,
        isRefund: order.isRefund,
        orderAmount: order.orderAmount,
        receiveAmount: order.receiveAmount,
        memberId: order.memberId,
        memberName: order.memberName,
        memberHandset: order.memberHandset,
        courseId: order.courseId,
        courseName: order.courseName,
        memberCourseId: order.memberCourseId,
        memberCourseNum: order.memberCourseNum,
        paysJson: JSON.stringify(order.pays || []),
        refundPaysJson: JSON.stringify(order.refundPays || []),
        syncedAt
      });
    }
    return orders.length;
  });

  const replaceCustomers = database.transaction((rows: CustomerRecord[]) => {
    const syncedAt = nowIso();
    database.exec("DELETE FROM sales_customers");
    for (const row of rows) {
      insertCustomer.run({
        id: row.id,
        memberId: row.memberId,
        handset: row.handset,
        nickname: row.nickname,
        status: row.status,
        retailStoreId: row.retailStoreId,
        retailStoreMemberId: row.retailStoreMemberId,
        retailStoreName: row.retailStoreName,
        retailStoreMobile: row.retailStoreMobile,
        retailStoreLevel: row.retailStoreLevel,
        retailStoreLevelName: row.retailStoreLevelName,
        parentRetailStoreName: row.parentRetailStoreName,
        parentRetailStoreMobile: row.parentRetailStoreMobile,
        parentRetailStoreLevel: row.parentRetailStoreLevel,
        parentRetailStoreLevelName: row.parentRetailStoreLevelName,
        createdAt: row.createdAt,
        changeTime: row.changeTime,
        syncedAt
      });
    }
    setMeta("customers_synced_at", syncedAt);
    setMeta("customers_count", String(rows.length));
    return rows.length;
  });

  const replacePartners = database.transaction((rows: PartnerRecord[]) => {
    const syncedAt = nowIso();
    database.exec("DELETE FROM sales_partners");
    for (const row of rows) {
      insertPartner.run({
        id: row.id,
        storePid: row.storePid,
        memberId: row.memberId,
        nickname: row.nickname,
        inviteHandset: row.inviteHandset,
        level: row.level,
        levelName: row.levelName,
        joinTime: row.joinTime,
        parentId: row.parentId,
        parentNickname: row.parentNickname,
        parentHandset: row.parentHandset,
        syncedAt
      });
    }
    setMeta("partners_synced_at", syncedAt);
    setMeta("partners_count", String(rows.length));
    return rows.length;
  });

  function listOrders(beginDay: string, endDay: string, courseName = "") {
    const rows = courseName
      ? database.prepare(
          `SELECT * FROM sales_course_orders
           WHERE order_day >= ? AND order_day <= ? AND course_name = ?
           ORDER BY order_date DESC, id DESC`
        ).all(beginDay, endDay, courseName)
      : database.prepare(
          `SELECT * FROM sales_course_orders
           WHERE order_day >= ? AND order_day <= ?
           ORDER BY order_date DESC, id DESC`
        ).all(beginDay, endDay);
    return (rows as Array<Record<string, unknown>>).map(mapOrder);
  }

  function listCourseNames() {
    return (
      database.prepare(
        `SELECT course_name AS name, COUNT(*) AS count
         FROM sales_course_orders
         WHERE course_name != ''
         GROUP BY course_name
         ORDER BY count DESC, course_name ASC`
      ).all() as Array<{ name: string; count: number }>
    );
  }

  function listCustomers() {
    return database.prepare("SELECT * FROM sales_customers").all() as Array<Record<string, unknown>>;
  }

  function listPartners() {
    return database.prepare("SELECT * FROM sales_partners").all() as Array<Record<string, unknown>>;
  }

  function mappedCustomers(): CustomerRecord[] {
    return listCustomers().map((row) => ({
      id: asNumber(row.id),
      memberId: asNumber(row.member_id),
      handset: asText(row.handset),
      nickname: asText(row.nickname),
      status: asNumber(row.status),
      retailStoreId: asNumber(row.retail_store_id),
      retailStoreMemberId: asNumber(row.retail_store_member_id),
      retailStoreName: asText(row.retail_store_name),
      retailStoreMobile: asText(row.retail_store_mobile),
      retailStoreLevel: asNumber(row.retail_store_level),
      retailStoreLevelName: asText(row.retail_store_level_name),
      parentRetailStoreName: asText(row.parent_retail_store_name),
      parentRetailStoreMobile: asText(row.parent_retail_store_mobile),
      parentRetailStoreLevel: asNumber(row.parent_retail_store_level),
      parentRetailStoreLevelName: asText(row.parent_retail_store_level_name),
      createdAt: asText(row.created_at),
      changeTime: asText(row.change_time)
    }));
  }

  function mappedPartners(): PartnerRecord[] {
    return listPartners().map((row) => ({
      id: asNumber(row.id),
      storePid: asNumber(row.store_pid),
      memberId: asNumber(row.member_id),
      nickname: asText(row.nickname),
      inviteHandset: asText(row.invite_handset),
      level: asNumber(row.level),
      levelName: asText(row.level_name),
      joinTime: asText(row.join_time),
      parentId: asNumber(row.parent_id),
      parentNickname: asText(row.parent_nickname),
      parentHandset: asText(row.parent_handset)
    }));
  }

  function counts() {
    const orders = database.prepare("SELECT COUNT(*) AS count FROM sales_course_orders").get() as { count: number };
    const customers = database.prepare("SELECT COUNT(*) AS count FROM sales_customers").get() as { count: number };
    const partners = database.prepare("SELECT COUNT(*) AS count FROM sales_partners").get() as { count: number };
    return {
      orders: Number(orders.count || 0),
      customers: Number(customers.count || 0),
      partners: Number(partners.count || 0)
    };
  }

  function seedFromDirectory(directory: string) {
    if (!existsSync(directory)) return { seeded: false, reason: "missing-directory" };
    const current = counts();
    let importedOrders = 0;
    let importedCustomers = 0;
    let importedPartners = 0;
    if (current.orders === 0) {
      const files = readdirSync(directory).filter((name) => name.startsWith("course-orders-") && name.endsWith(".json"));
      const orders: CourseOrderRecord[] = [];
      for (const file of files) {
        const payload = JSON.parse(readFileSync(path.join(directory, file), "utf8")) as unknown[];
        for (const item of payload) orders.push(normalizeSnapshotOrder(item));
      }
      if (orders.length) {
        importedOrders = upsertOrdersKeepHistory(orders);
        setMeta("orders_seeded_at", nowIso());
      }
    }
    if (current.customers === 0 && existsSync(path.join(directory, "customers.json"))) {
      const payload = JSON.parse(readFileSync(path.join(directory, "customers.json"), "utf8")) as unknown[];
      importedCustomers = replaceCustomers(payload.map(normalizeSnapshotCustomer));
    }
    if (current.partners === 0 && existsSync(path.join(directory, "partners.json"))) {
      const payload = JSON.parse(readFileSync(path.join(directory, "partners.json"), "utf8")) as unknown[];
      importedPartners = replacePartners(payload.map(normalizeSnapshotPartner));
    }
    return { seeded: true, importedOrders, importedCustomers, importedPartners };
  }

  function sourceFingerprint() {
    const current = counts();
    return [
      current.orders,
      current.customers,
      current.partners,
      getMeta("orders_synced_at")?.value || getMeta("orders_seeded_at")?.value || "",
      getMeta("customers_synced_at")?.value || "",
      getMeta("partners_synced_at")?.value || "",
      "identity-chain-v5"
    ].join("|");
  }

  function attributedCount() {
    const row = database.prepare("SELECT COUNT(*) AS count FROM sales_attributed_orders").get() as { count: number };
    return Number(row.count || 0);
  }

  function attributedIsFresh() {
    if (attributedCount() !== counts().orders) return false;
    return getMeta("attributed_fingerprint")?.value === sourceFingerprint();
  }

  const upsertAttributed = database.prepare(`
    INSERT INTO sales_attributed_orders (
      id, order_date, order_day, is_refund, member_name, member_handset, course_name,
      signed_qty, signed_amount, pays_json, shop_id, shop_name, shop_phone, shop_level_name,
      cobuilder_id, cobuilder_name, cobuilder_phone, cobuilder_level_name,
      parent_id, parent_name, parent_phone, parent_level_name,
      superior_id, superior_name, superior_phone, superior_level_name,
      grand_superior_id, grand_superior_name, grand_superior_phone, grand_superior_level_name,
      role, person_key, attributed_at
    ) VALUES (
      @id, @orderDate, @orderDay, @isRefund, @memberName, @memberHandset, @courseName,
      @signedQty, @signedAmount, @paysJson, @shopId, @shopName, @shopPhone, @shopLevelName,
      @cobuilderId, @cobuilderName, @cobuilderPhone, @cobuilderLevelName,
      @parentId, @parentName, @parentPhone, @parentLevelName,
      @superiorId, @superiorName, @superiorPhone, @superiorLevelName,
      @grandSuperiorId, @grandSuperiorName, @grandSuperiorPhone, @grandSuperiorLevelName,
      @role, @personKey, @attributedAt
    )
    ON CONFLICT(id) DO UPDATE SET
      order_date = excluded.order_date,
      order_day = excluded.order_day,
      is_refund = excluded.is_refund,
      member_name = excluded.member_name,
      member_handset = excluded.member_handset,
      course_name = excluded.course_name,
      signed_qty = excluded.signed_qty,
      signed_amount = excluded.signed_amount,
      pays_json = excluded.pays_json,
      shop_id = excluded.shop_id,
      shop_name = excluded.shop_name,
      shop_phone = excluded.shop_phone,
      shop_level_name = excluded.shop_level_name,
      cobuilder_id = excluded.cobuilder_id,
      cobuilder_name = excluded.cobuilder_name,
      cobuilder_phone = excluded.cobuilder_phone,
      cobuilder_level_name = excluded.cobuilder_level_name,
      parent_id = excluded.parent_id,
      parent_name = excluded.parent_name,
      parent_phone = excluded.parent_phone,
      parent_level_name = excluded.parent_level_name,
      superior_id = excluded.superior_id,
      superior_name = excluded.superior_name,
      superior_phone = excluded.superior_phone,
      superior_level_name = excluded.superior_level_name,
      grand_superior_id = excluded.grand_superior_id,
      grand_superior_name = excluded.grand_superior_name,
      grand_superior_phone = excluded.grand_superior_phone,
      grand_superior_level_name = excluded.grand_superior_level_name,
      role = excluded.role,
      person_key = excluded.person_key,
      attributed_at = excluded.attributed_at
  `);

  const insertAttributedPay = database.prepare(`
    INSERT INTO sales_attributed_pays (order_id, order_day, course_name, role, name, amount)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const replaceAttributedOrders = database.transaction((rows: StoredAttributedOrder[]) => {
    const attributedAt = nowIso();
    database.exec("DELETE FROM sales_attributed_pays");
    database.exec("DELETE FROM sales_attributed_orders");
    for (const row of rows) {
      upsertAttributed.run({
        id: row.id,
        orderDate: row.orderDate,
        orderDay: row.orderDay,
        isRefund: row.isRefund,
        memberName: row.memberName,
        memberHandset: row.memberHandset,
        courseName: row.courseName,
        signedQty: row.signedQty,
        signedAmount: row.signedAmount,
        paysJson: JSON.stringify(row.pays || []),
        shopId: row.shopId,
        shopName: row.shopName,
        shopPhone: row.shopPhone,
        shopLevelName: row.shopLevelName,
        cobuilderId: row.cobuilderId,
        cobuilderName: row.cobuilderName,
        cobuilderPhone: row.cobuilderPhone,
        cobuilderLevelName: row.cobuilderLevelName,
        parentId: row.parentId,
        parentName: row.parentName,
        parentPhone: row.parentPhone,
        parentLevelName: row.parentLevelName,
        superiorId: row.superiorId,
        superiorName: row.superiorName,
        superiorPhone: row.superiorPhone,
        superiorLevelName: row.superiorLevelName,
        grandSuperiorId: row.grandSuperiorId,
        grandSuperiorName: row.grandSuperiorName,
        grandSuperiorPhone: row.grandSuperiorPhone,
        grandSuperiorLevelName: row.grandSuperiorLevelName,
        role: row.role,
        personKey: row.personKey,
        attributedAt
      });
      for (const pay of row.pays || []) {
        insertAttributedPay.run(row.id, row.orderDay, row.courseName, row.role, pay.name, Number(pay.amount || 0));
      }
    }
    setMeta("attributed_fingerprint", sourceFingerprint());
    setMeta("attributed_at", attributedAt);
    return rows.length;
  });

  function mapAttributed(row: Record<string, unknown>): StoredAttributedOrder {
    return {
      id: asNumber(row.id),
      orderDate: asText(row.order_date),
      orderDay: asText(row.order_day),
      isRefund: asNumber(row.is_refund),
      memberName: asText(row.member_name),
      memberHandset: asText(row.member_handset),
      courseName: asText(row.course_name),
      signedQty: asNumber(row.signed_qty),
      signedAmount: asNumber(row.signed_amount),
      pays: parsePays(String(row.pays_json || "[]")),
      shopId: asNumber(row.shop_id),
      shopName: asText(row.shop_name),
      shopPhone: asText(row.shop_phone),
      shopLevelName: asText(row.shop_level_name),
      cobuilderId: asNumber(row.cobuilder_id),
      cobuilderName: asText(row.cobuilder_name),
      cobuilderPhone: asText(row.cobuilder_phone),
      cobuilderLevelName: asText(row.cobuilder_level_name),
      parentId: asNumber(row.parent_id),
      parentName: asText(row.parent_name),
      parentPhone: asText(row.parent_phone),
      parentLevelName: asText(row.parent_level_name),
      superiorId: asNumber(row.superior_id),
      superiorName: asText(row.superior_name),
      superiorPhone: asText(row.superior_phone),
      superiorLevelName: asText(row.superior_level_name),
      grandSuperiorId: asNumber(row.grand_superior_id),
      grandSuperiorName: asText(row.grand_superior_name),
      grandSuperiorPhone: asText(row.grand_superior_phone),
      grandSuperiorLevelName: asText(row.grand_superior_level_name),
      role: asText(row.role),
      personKey: asText(row.person_key)
    };
  }

  function likeNeedle(keyword: string) {
    return `%${String(keyword || "").trim().replace(/[\\%_]/g, "\\$&")}%`;
  }

  function attributedWhere(filters: AttributedQuery) {
    const clauses = ["order_day >= ?", "order_day <= ?"];
    const params: Array<string | number> = [filters.beginDate, filters.endDate];
    applyCourseNameFilter(clauses, params, filters);
    if (filters.roles?.length) {
      clauses.push(`role IN (${filters.roles.map(() => "?").join(", ")})`);
      params.push(...filters.roles);
    } else if (filters.role) {
      clauses.push(filters.role === "unmatched" ? unmatchedSql : "role = ?");
      if (filters.role !== "unmatched") params.push(filters.role);
    }
    const searchUnmatchedPerson = filters.role === "unmatched" || filters.unmatched;
    if (filters.shopKeyword) {
      const needle = likeNeedle(filters.shopKeyword);
      if (searchUnmatchedPerson) {
        clauses.push("(member_name LIKE ? ESCAPE '\\' OR member_handset LIKE ? ESCAPE '\\')");
        params.push(needle, needle);
      } else {
        clauses.push("(shop_name LIKE ? ESCAPE '\\' OR shop_phone LIKE ? ESCAPE '\\')");
        params.push(needle, needle);
      }
    }
    if (filters.cobuilderKeyword) {
      const needle = likeNeedle(filters.cobuilderKeyword);
      if (searchUnmatchedPerson) {
        clauses.push("(member_name LIKE ? ESCAPE '\\' OR member_handset LIKE ? ESCAPE '\\')");
        params.push(needle, needle);
      } else {
        clauses.push("(cobuilder_name LIKE ? ESCAPE '\\' OR cobuilder_phone LIKE ? ESCAPE '\\')");
        params.push(needle, needle);
      }
    }
    if (filters.unmatched) {
      clauses.push(unmatchedSql);
    } else if (filters.shopId) {
      clauses.push("shop_id = ?");
      params.push(filters.shopId);
    } else if (filters.shopName) {
      clauses.push("shop_name = ?");
      params.push(filters.shopName);
    }
    if (filters.personKey) {
      clauses.push("person_key = ?");
      params.push(filters.personKey);
    }
    if (filters.memberHandset) {
      clauses.push("member_handset = ?");
      params.push(filters.memberHandset);
    }
    if (filters.keyword) {
      const needle = likeNeedle(filters.keyword);
      clauses.push(`(
        CAST(id AS TEXT) LIKE ? ESCAPE '\\'
        OR member_name LIKE ? ESCAPE '\\'
        OR member_handset LIKE ? ESCAPE '\\'
        OR course_name LIKE ? ESCAPE '\\'
        OR shop_name LIKE ? ESCAPE '\\'
        OR shop_phone LIKE ? ESCAPE '\\'
        OR shop_level_name LIKE ? ESCAPE '\\'
        OR cobuilder_name LIKE ? ESCAPE '\\'
        OR cobuilder_phone LIKE ? ESCAPE '\\'
        OR cobuilder_level_name LIKE ? ESCAPE '\\'
        OR parent_name LIKE ? ESCAPE '\\'
        OR parent_phone LIKE ? ESCAPE '\\'
        OR parent_level_name LIKE ? ESCAPE '\\'
        OR superior_name LIKE ? ESCAPE '\\'
        OR superior_phone LIKE ? ESCAPE '\\'
        OR superior_level_name LIKE ? ESCAPE '\\'
        OR grand_superior_name LIKE ? ESCAPE '\\'
        OR grand_superior_phone LIKE ? ESCAPE '\\'
        OR grand_superior_level_name LIKE ? ESCAPE '\\'
        OR role LIKE ? ESCAPE '\\'
        OR CASE role
          WHEN 'shop_member' THEN '店家的客户'
          WHEN 'shop_self_buy' THEN '店家自己购买'
          WHEN 'cobuilder_member' THEN '共建的客户'
          WHEN 'cobuilder_self_buy' THEN '共建自己购买'
          WHEN 'unmatched' THEN '未归属'
          ELSE role
        END LIKE ? ESCAPE '\\'
      )`);
      params.push(...Array.from({ length: 21 }, () => needle));
    }
    return { sql: clauses.join(" AND "), params };
  }

  function listAllOrders() {
    const rows = database.prepare("SELECT * FROM sales_course_orders ORDER BY order_date DESC, id DESC").all();
    return (rows as Array<Record<string, unknown>>).map(mapOrder);
  }

  function listAttributed(filters: AttributedQuery) {
    const where = attributedWhere(filters);
    const rows = database.prepare(
      `SELECT * FROM sales_attributed_orders WHERE ${where.sql} ORDER BY order_date DESC, id DESC`
    ).all(...where.params);
    return (rows as Array<Record<string, unknown>>).map(mapAttributed);
  }

  function aggregateShopRows(filters: AttributedQuery) {
    const where = attributedWhere({
      ...filters,
      unmatched: false,
      shopId: undefined,
      shopName: undefined,
      personKey: undefined,
      memberHandset: undefined,
      keyword: "",
      roles: undefined
    });
    return database.prepare(
      `SELECT
         shop_id AS shopId,
         shop_name AS shopName,
         shop_phone AS shopPhone,
         shop_level_name AS shopLevelName,
         course_name AS courseName,
         SUM(CASE WHEN role = 'shop_member' THEN signed_qty ELSE 0 END) AS selfQty,
         SUM(CASE WHEN role = 'shop_member' THEN signed_amount ELSE 0 END) AS selfAmount,
         SUM(CASE WHEN role IN ('cobuilder_member', 'cobuilder_self_buy') THEN signed_qty ELSE 0 END) AS teamQty,
         SUM(CASE WHEN role IN ('cobuilder_member', 'cobuilder_self_buy') THEN signed_amount ELSE 0 END) AS teamAmount,
         SUM(CASE WHEN role = 'shop_self_buy' THEN signed_qty ELSE 0 END) AS purchaseQty,
         SUM(CASE WHEN role = 'shop_self_buy' THEN signed_amount ELSE 0 END) AS purchaseAmount,
         SUM(signed_qty) AS totalQty,
         SUM(signed_amount) AS totalAmount
       FROM sales_attributed_orders
       WHERE ${where.sql}
         AND role != 'unmatched'
         AND shop_name != ''
       GROUP BY shop_id, shop_name, shop_phone, shop_level_name, course_name`
    ).all(...where.params) as Array<Record<string, unknown>>;
  }

  function aggregateUnmatchedRows(filters: AttributedQuery) {
    const where = attributedWhere({ ...filters, keyword: "", personKey: undefined, shopId: undefined, shopName: undefined });
    return database.prepare(
      `SELECT course_name AS courseName, SUM(signed_qty) AS qty, SUM(signed_amount) AS amount
       FROM sales_attributed_orders
       WHERE ${where.sql}
         AND ${unmatchedSql}
       GROUP BY course_name`
    ).all(...where.params) as Array<{ courseName: string; qty: number; amount: number }>;
  }

  function aggregateCobuilderRows(filters: AttributedQuery) {
    const where = attributedWhere({
      ...filters,
      unmatched: false,
      shopId: undefined,
      shopName: undefined,
      personKey: undefined,
      memberHandset: undefined,
      keyword: "",
      roles: undefined
    });
    const unmatchedPersonKeySql = `CASE WHEN member_handset != '' THEN 'unmatched:' || member_handset ELSE 'unmatched:id:' || CAST(id AS TEXT) END`;
    return database.prepare(
      `SELECT
         CASE WHEN role = 'unmatched' THEN 0 ELSE cobuilder_id END AS cobuilderId,
         CASE WHEN role = 'unmatched' THEN CASE WHEN member_name != '' THEN member_name ELSE '未归属' END ELSE cobuilder_name END AS cobuilderName,
         CASE WHEN role = 'unmatched' THEN member_handset ELSE cobuilder_phone END AS cobuilderPhone,
         CASE WHEN role = 'unmatched' THEN 0 ELSE parent_id END AS parentId,
         CASE WHEN role = 'unmatched' THEN '' ELSE parent_name END AS parentName,
         CASE WHEN role = 'unmatched' THEN '' ELSE parent_phone END AS parentPhone,
         course_name AS courseName,
         CASE WHEN role = 'unmatched' THEN ${unmatchedPersonKeySql} ELSE person_key END AS personKey,
         CASE WHEN role = 'unmatched' THEN '未归属' ELSE cobuilder_level_name END AS cobuilderLevelName,
         SUM(CASE WHEN role IN ('cobuilder_self_buy', 'unmatched') THEN signed_qty ELSE 0 END) AS purchaseQty,
         SUM(CASE WHEN role IN ('cobuilder_self_buy', 'unmatched') THEN signed_amount ELSE 0 END) AS purchaseAmount,
         SUM(CASE WHEN role = 'cobuilder_member' THEN signed_qty ELSE 0 END) AS soldQty,
         SUM(CASE WHEN role = 'cobuilder_member' THEN signed_amount ELSE 0 END) AS soldAmount,
         SUM(signed_qty) AS totalQty,
         SUM(signed_amount) AS totalAmount
       FROM sales_attributed_orders
       WHERE ${where.sql}
         AND role IN ('cobuilder_member', 'cobuilder_self_buy', 'unmatched')
       GROUP BY
         CASE WHEN role = 'unmatched' THEN 0 ELSE cobuilder_id END,
         CASE WHEN role = 'unmatched' THEN CASE WHEN member_name != '' THEN member_name ELSE '未归属' END ELSE cobuilder_name END,
         CASE WHEN role = 'unmatched' THEN member_handset ELSE cobuilder_phone END,
         CASE WHEN role = 'unmatched' THEN 0 ELSE parent_id END,
         CASE WHEN role = 'unmatched' THEN '' ELSE parent_name END,
         CASE WHEN role = 'unmatched' THEN '' ELSE parent_phone END,
         course_name,
         CASE WHEN role = 'unmatched' THEN ${unmatchedPersonKeySql} ELSE person_key END,
         CASE WHEN role = 'unmatched' THEN '未归属' ELSE cobuilder_level_name END`
    ).all(...where.params) as Array<Record<string, unknown>>;
  }

  function aggregateCourseRows(filters: AttributedQuery) {
    const where = attributedWhere({
      ...filters,
      unmatched: false,
      shopId: undefined,
      shopName: undefined,
      personKey: undefined,
      memberHandset: undefined,
      keyword: "",
      roles: undefined
    });
    return database.prepare(
      `SELECT
         course_name AS courseName,
         SUM(signed_qty) AS qty,
         SUM(signed_amount) AS amount
       FROM sales_attributed_orders
       WHERE ${where.sql}
       GROUP BY course_name`
    ).all(...where.params) as Array<{ courseName: string; qty: number; amount: number }>;
  }

  function aggregatePayTotals(filters: AttributedQuery & { cobuilderOnly?: boolean }) {
    if (filters.keyword) {
      const where = attributedWhere(filters);
      return database.prepare(
        `SELECT p.name AS name, SUM(p.amount) AS amount
         FROM sales_attributed_pays p
         WHERE p.order_id IN (SELECT id FROM sales_attributed_orders WHERE ${where.sql})
         GROUP BY p.name
         HAVING SUM(p.amount) != 0
         ORDER BY amount DESC`
      ).all(...where.params) as Array<{ name: string; amount: number }>;
    }
    const clauses = ["order_day >= ?", "order_day <= ?"];
    const params: Array<string | number> = [filters.beginDate, filters.endDate];
    applyCourseNameFilter(clauses, params, filters);
    if (filters.cobuilderOnly) {
      clauses.push("role IN ('cobuilder_member', 'cobuilder_self_buy', 'unmatched')");
    }
    return database.prepare(
      `SELECT name, SUM(amount) AS amount
       FROM sales_attributed_pays
       WHERE ${clauses.join(" AND ")}
       GROUP BY name
       HAVING SUM(amount) != 0
       ORDER BY amount DESC`
    ).all(...params) as Array<{ name: string; amount: number }>;
  }

  function aggregateMetrics(filters: AttributedQuery) {
    const where = attributedWhere({ ...filters, keyword: filters.keyword || "", unmatched: false, shopId: undefined, shopName: undefined, personKey: undefined, roles: undefined });
    const row = database.prepare(
      `SELECT
         COUNT(*) AS orderCount,
         SUM(signed_qty) AS qty,
         SUM(signed_amount) AS amount,
         SUM(CASE WHEN role != 'unmatched' AND (shop_id != 0 OR shop_name != '') THEN signed_qty ELSE 0 END) AS matchedQty,
         SUM(CASE WHEN role != 'unmatched' AND (shop_id != 0 OR shop_name != '') THEN signed_amount ELSE 0 END) AS matchedAmount,
         SUM(CASE WHEN role = 'unmatched' OR (shop_id = 0 AND shop_name = '') THEN signed_qty ELSE 0 END) AS unmatchedQty,
         SUM(CASE WHEN role = 'unmatched' OR (shop_id = 0 AND shop_name = '') THEN signed_amount ELSE 0 END) AS unmatchedAmount,
         COUNT(DISTINCT CASE WHEN shop_id != 0 OR shop_name != '' THEN shop_id || '::' || shop_name END) AS shopCount
       FROM sales_attributed_orders
       WHERE ${where.sql}`
    ).get(...where.params) as Record<string, number>;
    return {
      orderCount: Number(row.orderCount || 0),
      qty: Number(row.qty || 0),
      amount: Number(row.amount || 0),
      matchedQty: Number(row.matchedQty || 0),
      matchedAmount: Number(row.matchedAmount || 0),
      unmatchedQty: Number(row.unmatchedQty || 0),
      unmatchedAmount: Number(row.unmatchedAmount || 0),
      shopCount: Number(row.shopCount || 0)
    };
  }

  return {
    replaceOrdersInRange,
    upsertOrdersKeepHistory,
    replaceCustomers,
    replacePartners,
    listOrders,
    listAllOrders,
    listCourseNames,
    mappedCustomers,
    mappedPartners,
    counts,
    getMeta,
    setMeta,
    seedFromDirectory,
    attributedIsFresh,
    replaceAttributedOrders,
    listAttributed,
    aggregateShopRows,
    aggregateUnmatchedRows,
    aggregateCobuilderRows,
    aggregateCourseRows,
    aggregatePayTotals,
    aggregateMetrics,
    close() {
      database.close();
    }
  };
}

export type SalesAnalysisStore = ReturnType<typeof createSalesAnalysisStore>;

function snapshotObject(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

export function normalizeSnapshotOrder(input: unknown): CourseOrderRecord {
  const row = snapshotObject(input);
  const member = snapshotObject(row.member);
  const course = snapshotObject(row.course);
  const orderDate = asText(row.order_date || row.orderDate);
  return {
    id: asNumber(row.id),
    systemCode: asText(row.system_code || row.systemCode),
    salonCode: asText(row.salon_code || row.salonCode),
    orderDate,
    orderDay: asText(row.order_day || row.orderDay || orderDate.slice(0, 10)),
    type: asNumber(row.type),
    orderType: asNumber(row.order_type || row.orderType),
    orderStatus: asNumber(row.order_status || row.orderStatus),
    isRefund: asText(row.kind) === "refund" || asNumber(row.is_refund || row.isRefund) === 1 ? 1 : 0,
    orderAmount: asNumber(row.order_amount || row.orderAmount),
    receiveAmount: asNumber(row.receive_amount || row.receiveAmount),
    memberId: asNumber(member.id || row.member_id || row.memberId),
    memberName: asText(member.name || row.member_name || row.memberName),
    memberHandset: asText(member.handset || row.member_handset || row.memberHandset),
    courseId: asNumber(course.course_id || course.courseId || row.course_id || row.courseId),
    courseName: asText(course.name || row.course_name || row.courseName),
    memberCourseId: asNumber(course.member_course_id || row.member_course_id || row.memberCourseId),
    memberCourseNum: asText(course.member_course_num || row.member_course_num || row.memberCourseNum),
    pays: Array.isArray(row.pays) ? (row.pays as PayItem[]) : [],
    refundPays: Array.isArray(row.refund_pays)
      ? (row.refund_pays as PayItem[])
      : Array.isArray(row.refundPays)
        ? (row.refundPays as PayItem[])
        : []
  };
}

export function normalizeSnapshotCustomer(input: unknown): CustomerRecord {
  const row = snapshotObject(input);
  return {
    id: asNumber(row.id),
    memberId: asNumber(row.member_id || row.memberId),
    handset: asText(row.handset),
    nickname: asText(row.nickname),
    status: asNumber(row.status),
    retailStoreId: asNumber(row.retail_store_id || row.retailStoreId),
    retailStoreMemberId: asNumber(row.retail_store_member_id || row.retailStoreMemberId),
    retailStoreName: asText(row.retail_store_name || row.retailStoreName),
    retailStoreMobile: asText(row.retail_store_mobile || row.retailStoreMobile),
    retailStoreLevel: asNumber(row.retail_store_level || row.retailStoreLevel),
    retailStoreLevelName: asText(row.retail_store_level_name || row.retailStoreLevelName),
    parentRetailStoreName: asText(row.parent_retail_store_name || row.parentRetailStoreName),
    parentRetailStoreMobile: asText(row.parent_retail_store_mobile || row.parentRetailStoreMobile),
    parentRetailStoreLevel: asNumber(row.parent_retail_store_level || row.parentRetailStoreLevel),
    parentRetailStoreLevelName: asText(row.parent_retail_store_level_name || row.parentRetailStoreLevelName),
    createdAt: asText(row.created_at || row.createdAt),
    changeTime: asText(row.change_time || row.changeTime)
  };
}

export function normalizeSnapshotPartner(input: unknown): PartnerRecord {
  const row = snapshotObject(input);
  const parent = snapshotObject(row.parent);
  return {
    id: asNumber(row.id),
    storePid: asNumber(row.store_pid || row.storePid || parent.id),
    memberId: asNumber(row.member_id || row.memberId),
    nickname: asText(row.nickname),
    inviteHandset: asText(row.invite_handset || row.inviteHandset),
    level: asNumber(row.level),
    levelName: asText(row.level_name || row.levelName),
    joinTime: asText(row.join_time || row.joinTime),
    parentId: asNumber(parent.id || row.parent_id || row.parentId || row.store_pid),
    parentNickname: asText(parent.nickname || row.parent_nickname || row.parentNickname),
    parentHandset: asText(parent.invite_handset || parent.inviteHandset || row.parent_handset || row.parentHandset)
  };
}
