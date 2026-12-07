import {
  buildPartnerIndex,
  isShopRole,
  latestCustomerByPhone,
  resolveShop,
  type PartnerLike
} from "./sales-analysis-report.js";
import type { CustomerRecord, PartnerRecord, SalesAnalysisStore } from "./sales-analysis-store.js";

export const ORG_TREE_ROOT_NAME = "恒奕平台商城";
export const ORG_TREE_ROOT_KEY = "root";
export const ORG_TREE_UNATTACHED_KEY = "group:unattached";
export const ORG_TREE_UNATTACHED_NAME = "未挂靠店家";

export type OrgNodeKind = "root" | "shop" | "cobuilder" | "customer" | "group";

export type OrgNode = {
  key: string;
  kind: OrgNodeKind;
  name: string;
  phone: string;
  level: number;
  levelName: string;
  partnerId: number;
  customerCount: number;
  children: OrgNode[];
};

export type OrgTreeSummary = {
  shops: number;
  cobuilders: number;
  customers: number;
  unattachedCobuilders: number;
};

export type OrgTreeReport = {
  root: OrgNode;
  summary: OrgTreeSummary;
  sync: {
    lastSyncAt: string;
    customers: { value: string; updated_at: string } | null;
    partners: { value: string; updated_at: string } | null;
    lastError: { value: string; updated_at: string } | null;
    counts: { orders: number; customers: number; partners: number };
    running: boolean;
    mode: string;
    range: string;
    message: string;
    initialDone: boolean;
  };
};

type MutableNode = Omit<OrgNode, "children"> & { children: MutableNode[] };

const kindOrder: Record<OrgNodeKind, number> = {
  root: 0,
  shop: 1,
  group: 2,
  cobuilder: 3,
  customer: 4
};

function emptyRoot(): MutableNode {
  return {
    key: ORG_TREE_ROOT_KEY,
    kind: "root",
    name: ORG_TREE_ROOT_NAME,
    phone: "",
    level: 0,
    levelName: "平台",
    partnerId: 0,
    customerCount: 0,
    children: []
  };
}

function emptyUnattached(): MutableNode {
  return {
    key: ORG_TREE_UNATTACHED_KEY,
    kind: "group",
    name: ORG_TREE_UNATTACHED_NAME,
    phone: "",
    level: 0,
    levelName: "未挂靠",
    partnerId: 0,
    customerCount: 0,
    children: []
  };
}

function orgPersonKey(kind: "shop" | "cobuilder", id: number, phone: string, name: string) {
  if (id) return `${kind}:${id}`;
  if (phone) return `${kind}:phone:${phone}`;
  return `${kind}:name:${name || "unknown"}`;
}

function kindOf(partner: PartnerLike): "shop" | "cobuilder" {
  return isShopRole(partner.level, partner.levelName) ? "shop" : "cobuilder";
}

function fromPartner(partner: PartnerLike): MutableNode {
  const kind = kindOf(partner);
  return {
    key: orgPersonKey(kind, partner.id, partner.phone, partner.name),
    kind,
    name: partner.name || partner.phone || "未命名",
    phone: partner.phone || "",
    level: partner.level || 0,
    levelName: partner.levelName || (kind === "shop" ? "店家" : "商城共建"),
    partnerId: partner.id || 0,
    customerCount: 0,
    children: []
  };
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
    id,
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

function resolveStorePartner(
  customer: CustomerRecord,
  byId: Map<number, PartnerLike>,
  byPhone: Map<string, PartnerLike>
): PartnerLike {
  return (
    (customer.retailStoreId ? byId.get(customer.retailStoreId) : undefined) ||
    (customer.retailStoreMobile ? byPhone.get(customer.retailStoreMobile) : undefined) ||
    virtualPartner(
      customer.retailStoreId,
      customer.retailStoreName,
      customer.retailStoreMobile,
      customer.retailStoreLevel,
      customer.retailStoreLevelName,
      0,
      customer.parentRetailStoreName,
      customer.parentRetailStoreMobile
    )
  );
}

function resolveParentOrg(
  store: PartnerLike,
  customer: CustomerRecord,
  byId: Map<number, PartnerLike>,
  byPhone: Map<string, PartnerLike>
): PartnerLike | null {
  if (isShopRole(store.level, store.levelName)) return null;
  const fromChain = resolveShop(store, byId, customer.parentRetailStoreMobile, byPhone);
  if (fromChain && fromChain.id !== store.id) return fromChain;
  if (customer.parentRetailStoreMobile) {
    const byParentPhone = byPhone.get(customer.parentRetailStoreMobile);
    if (byParentPhone && byParentPhone.id !== store.id) {
      return resolveShop(byParentPhone, byId) || byParentPhone;
    }
  }
  if (customer.parentRetailStoreName || customer.parentRetailStoreMobile) {
    return virtualPartner(
      0,
      customer.parentRetailStoreName,
      customer.parentRetailStoreMobile,
      customer.parentRetailStoreLevel || 3,
      customer.parentRetailStoreLevelName || "店家"
    );
  }
  return null;
}

function mergeNode(target: MutableNode, incoming: MutableNode) {
  if (!target.partnerId && incoming.partnerId) target.partnerId = incoming.partnerId;
  if (!target.phone && incoming.phone) target.phone = incoming.phone;
  if ((!target.name || target.name === "未命名") && incoming.name) target.name = incoming.name;
  if (!target.level && incoming.level) target.level = incoming.level;
  if (!target.levelName && incoming.levelName) target.levelName = incoming.levelName;
}

function compareNodes(left: OrgNode, right: OrgNode) {
  const kindDiff = kindOrder[left.kind] - kindOrder[right.kind];
  if (kindDiff) return kindDiff;
  if (left.kind !== "customer" && right.customerCount !== left.customerCount) {
    return right.customerCount - left.customerCount;
  }
  const nameDiff = left.name.localeCompare(right.name, "zh-CN");
  if (nameDiff) return nameDiff;
  return left.phone.localeCompare(right.phone, "zh-CN");
}

function countKinds(node: OrgNode, summary: OrgTreeSummary) {
  if (node.kind === "shop") summary.shops += 1;
  if (node.kind === "cobuilder") summary.cobuilders += 1;
  if (node.kind === "customer") summary.customers += 1;
  if (node.key === ORG_TREE_UNATTACHED_KEY) {
    summary.unattachedCobuilders = node.children.filter((child) => child.kind === "cobuilder").length;
  }
  for (const child of node.children) countKinds(child, summary);
}

export function buildOrgRelationTree(customers: CustomerRecord[], partners: PartnerRecord[]): OrgNode {
  const { byId, byPhone } = buildPartnerIndex(partners);
  const activeCustomers = [...latestCustomerByPhone(customers).values()];
  const nodes = new Map<string, MutableNode>();
  const childKeys = new Map<string, string[]>();
  const parentOf = new Map<string, string>();

  const ensure = (node: MutableNode) => {
    const existing = nodes.get(node.key);
    if (!existing) {
      nodes.set(node.key, node);
      if (!childKeys.has(node.key)) childKeys.set(node.key, []);
      return node;
    }
    mergeNode(existing, node);
    return existing;
  };

  const attach = (parentKey: string, childKey: string) => {
    if (!parentKey || !childKey || parentKey === childKey) return;
    const current = parentOf.get(childKey);
    if (current === parentKey) return;
    const currentIsFallback = !current || current === ORG_TREE_ROOT_KEY || current === ORG_TREE_UNATTACHED_KEY;
    if (current && !currentIsFallback) return;
    if (current) {
      const siblings = childKeys.get(current);
      const index = siblings?.indexOf(childKey) ?? -1;
      if (siblings && index >= 0) siblings.splice(index, 1);
    }
    parentOf.set(childKey, parentKey);
    const siblings = childKeys.get(parentKey) || [];
    if (!siblings.includes(childKey)) siblings.push(childKey);
    childKeys.set(parentKey, siblings);
  };

  ensure(emptyRoot());

  for (const customer of activeCustomers) {
    const store = resolveStorePartner(customer, byId, byPhone);
    const storeNode = ensure(fromPartner(store));
    const customerNode = ensure({
      key: customer.handset ? `customer:phone:${customer.handset}` : `customer:${customer.id}`,
      kind: "customer",
      name: customer.nickname || customer.handset || "未命名客户",
      phone: customer.handset || "",
      level: 0,
      levelName: "客户",
      partnerId: 0,
      customerCount: 1,
      children: []
    });
    attach(storeNode.key, customerNode.key);

    if (storeNode.kind === "shop") {
      attach(ORG_TREE_ROOT_KEY, storeNode.key);
      continue;
    }

    const parent = resolveParentOrg(store, customer, byId, byPhone);
    if (parent) {
      const parentNode = ensure(fromPartner(parent));
      attach(parentNode.key, storeNode.key);
      if (parentNode.kind === "shop") attach(ORG_TREE_ROOT_KEY, parentNode.key);
      else attach(ORG_TREE_UNATTACHED_KEY, parentNode.key);
    } else {
      attach(ORG_TREE_UNATTACHED_KEY, storeNode.key);
    }
  }

  if ((childKeys.get(ORG_TREE_UNATTACHED_KEY) || []).length) {
    ensure(emptyUnattached());
    attach(ORG_TREE_ROOT_KEY, ORG_TREE_UNATTACHED_KEY);
  }

  const assemble = (key: string, visiting: Set<string>): OrgNode => {
    const node = nodes.get(key) || emptyRoot();
    if (visiting.has(key)) {
      return { ...node, children: [], customerCount: node.kind === "customer" ? 1 : 0 };
    }
    visiting.add(key);
    const children = (childKeys.get(key) || [])
      .filter((childKey) => childKey !== key && nodes.has(childKey))
      .map((childKey) => assemble(childKey, visiting));
    visiting.delete(key);
    children.sort(compareNodes);
    const customerCount =
      node.kind === "customer" ? 1 : children.reduce((sum, child) => sum + child.customerCount, 0);
    return {
      key: node.key,
      kind: node.kind,
      name: node.name,
      phone: node.phone,
      level: node.level,
      levelName: node.levelName,
      partnerId: node.partnerId,
      customerCount,
      children
    };
  };

  return assemble(ORG_TREE_ROOT_KEY, new Set());
}

export function summarizeOrgTree(root: OrgNode): OrgTreeSummary {
  const summary: OrgTreeSummary = {
    shops: 0,
    cobuilders: 0,
    customers: 0,
    unattachedCobuilders: 0
  };
  countKinds(root, summary);
  return summary;
}

export function buildOrgTreeReport(store: SalesAnalysisStore): OrgTreeReport {
  const root = buildOrgRelationTree(store.mappedCustomers(), store.mappedPartners());
  return {
    root,
    summary: summarizeOrgTree(root),
    sync: {
      lastSyncAt:
        [
          store.getMeta("customers_synced_at")?.value || "",
          store.getMeta("partners_synced_at")?.value || "",
          store.getMeta("last_sync_at")?.value || ""
        ]
          .filter(Boolean)
          .sort()
          .at(-1) || "",
      customers: store.getMeta("customers_synced_at"),
      partners: store.getMeta("partners_synced_at"),
      lastError: store.getMeta("last_sync_error"),
      counts: store.counts(),
      running: store.getMeta("sync_running")?.value === "1",
      mode: store.getMeta("sync_mode")?.value || "",
      range: store.getMeta("sync_range")?.value || "",
      message: store.getMeta("sync_message")?.value || "",
      initialDone: store.getMeta("initial_sync_done")?.value === "1"
    }
  };
}
