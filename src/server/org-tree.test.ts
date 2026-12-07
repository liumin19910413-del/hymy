import { describe, expect, it } from "vitest";

import {
  ORG_TREE_ROOT_NAME,
  ORG_TREE_UNATTACHED_NAME,
  buildOrgRelationTree,
  summarizeOrgTree,
  type OrgNode
} from "./org-tree.js";
import type { CustomerRecord, PartnerRecord } from "./sales-analysis-store.js";

function partner(partial: Partial<PartnerRecord> & { id: number; nickname: string; inviteHandset: string }): PartnerRecord {
  return {
    storePid: 0,
    memberId: partial.id,
    level: 3,
    levelName: "店家",
    joinTime: "",
    parentId: 0,
    parentNickname: "",
    parentHandset: "",
    ...partial
  };
}

function customer(
  partial: Partial<CustomerRecord> & {
    id: number;
    handset: string;
    nickname: string;
    retailStoreId: number;
    retailStoreName: string;
    retailStoreMobile: string;
  }
): CustomerRecord {
  return {
    memberId: partial.id,
    status: 1,
    retailStoreMemberId: 0,
    retailStoreLevel: 3,
    retailStoreLevelName: "店家",
    parentRetailStoreName: "",
    parentRetailStoreMobile: "",
    parentRetailStoreLevel: 0,
    parentRetailStoreLevelName: "",
    createdAt: "",
    changeTime: "",
    ...partial
  };
}

function findNode(root: OrgNode, name: string): OrgNode | undefined {
  if (root.name === name) return root;
  for (const child of root.children) {
    const found = findNode(child, name);
    if (found) return found;
  }
  return undefined;
}

describe("org relation tree", () => {
  it("uses 恒奕平台商城 as root and hangs shop customers under the shop", () => {
    const tree = buildOrgRelationTree(
      [
        customer({
          id: 1,
          handset: "13900000011",
          nickname: "店家客户",
          retailStoreId: 10,
          retailStoreName: "青丝亚-王燕",
          retailStoreMobile: "18800000001",
          retailStoreLevel: 1,
          retailStoreLevelName: "本地商家"
        })
      ],
      [
        partner({
          id: 10,
          nickname: "青丝亚-王燕",
          inviteHandset: "18800000001",
          level: 1,
          levelName: "本地商家"
        })
      ]
    );

    expect(tree.name).toBe(ORG_TREE_ROOT_NAME);
    expect(tree.kind).toBe("root");
    expect(tree.children.map((node) => node.name)).toEqual(["青丝亚-王燕"]);
    expect(tree.children[0]?.kind).toBe("shop");
    expect(tree.children[0]?.children.map((node) => node.name)).toEqual(["店家客户"]);
    expect(tree.customerCount).toBe(1);
  });

  it("places cobuilder customers under cobuilder then shop", () => {
    const tree = buildOrgRelationTree(
      [
        customer({
          id: 2,
          handset: "13900000012",
          nickname: "共建客户",
          retailStoreId: 20,
          retailStoreName: "张淑女【共建】",
          retailStoreMobile: "15600000002",
          retailStoreLevel: 2,
          retailStoreLevelName: "商城共建",
          parentRetailStoreName: "青丝亚-王燕",
          parentRetailStoreMobile: "18800000001",
          parentRetailStoreLevel: 1,
          parentRetailStoreLevelName: "本地商家"
        })
      ],
      [
        partner({
          id: 10,
          nickname: "青丝亚-王燕",
          inviteHandset: "18800000001",
          level: 1,
          levelName: "本地商家"
        }),
        partner({
          id: 20,
          storePid: 10,
          nickname: "张淑女【共建】",
          inviteHandset: "15600000002",
          level: 2,
          levelName: "商城共建",
          parentId: 10,
          parentNickname: "青丝亚-王燕",
          parentHandset: "18800000001"
        })
      ]
    );

    const shop = findNode(tree, "青丝亚-王燕");
    const cobuilder = findNode(tree, "张淑女【共建】");
    expect(shop?.kind).toBe("shop");
    expect(cobuilder?.kind).toBe("cobuilder");
    expect(shop?.children.map((node) => node.name)).toEqual(["张淑女【共建】"]);
    expect(cobuilder?.children.map((node) => node.name)).toEqual(["共建客户"]);
  });

  it("ignores invalid customer relations so stale 卿小兰 links do not appear", () => {
    const tree = buildOrgRelationTree(
      [
        customer({
          id: 100,
          handset: "15832704477",
          nickname: "恒奕-郭毅飞",
          retailStoreId: 20,
          retailStoreName: "恒奕-郭小云【共建】",
          retailStoreMobile: "15831704477",
          retailStoreLevel: 2,
          retailStoreLevelName: "商城共建",
          parentRetailStoreName: "恒奕-李奇",
          parentRetailStoreMobile: "18631713311",
          parentRetailStoreLevel: 3,
          parentRetailStoreLevelName: "店家",
          createdAt: "2026-08-22 23:10:56",
          changeTime: "2026-08-22 23:10:56"
        }),
        customer({
          id: 101,
          handset: "15832704477",
          nickname: "恒奕-郭毅飞",
          status: 0,
          retailStoreId: 30,
          retailStoreName: "卿小兰",
          retailStoreMobile: "13568416637",
          retailStoreLevel: 2,
          retailStoreLevelName: "商城共建",
          parentRetailStoreName: "恒奕-李奇",
          parentRetailStoreMobile: "18631713311",
          parentRetailStoreLevel: 3,
          parentRetailStoreLevelName: "店家",
          createdAt: "2026-07-01 10:00:00",
          changeTime: "2026-07-01 10:00:00"
        })
      ],
      [
        partner({
          id: 1,
          nickname: "恒奕-李奇",
          inviteHandset: "18631713311",
          level: 3,
          levelName: "店家"
        }),
        partner({
          id: 20,
          storePid: 1,
          nickname: "恒奕-郭小云【共建】",
          inviteHandset: "15831704477",
          level: 2,
          levelName: "商城共建",
          parentId: 1,
          parentNickname: "恒奕-李奇",
          parentHandset: "18631713311"
        }),
        partner({
          id: 30,
          storePid: 1,
          nickname: "卿小兰",
          inviteHandset: "13568416637",
          level: 2,
          levelName: "商城共建",
          parentId: 1,
          parentNickname: "恒奕-李奇",
          parentHandset: "18631713311"
        })
      ]
    );

    expect(findNode(tree, "卿小兰")).toBeUndefined();
    expect(findNode(tree, "恒奕-郭小云【共建】")?.children.map((node) => node.name)).toEqual(["恒奕-郭毅飞"]);
    expect(findNode(tree, "恒奕-李奇")?.children.map((node) => node.name)).toEqual(["恒奕-郭小云【共建】"]);
  });

  it("puts cobuilders without a shop parent under 未挂靠店家", () => {
    const tree = buildOrgRelationTree(
      [
        customer({
          id: 3,
          handset: "13700000009",
          nickname: "下线客户",
          retailStoreId: 40,
          retailStoreName: "恒奕-罗先会【共建】",
          retailStoreMobile: "13832731453",
          retailStoreLevel: 2,
          retailStoreLevelName: "商城共建"
        })
      ],
      [
        partner({
          id: 40,
          nickname: "恒奕-罗先会【共建】",
          inviteHandset: "13832731453",
          level: 2,
          levelName: "商城共建"
        })
      ]
    );

    const group = findNode(tree, ORG_TREE_UNATTACHED_NAME);
    expect(group?.kind).toBe("group");
    expect(group?.children.map((node) => node.name)).toEqual(["恒奕-罗先会【共建】"]);
    expect(summarizeOrgTree(tree)).toMatchObject({
      shops: 0,
      cobuilders: 1,
      customers: 1,
      unattachedCobuilders: 1
    });
  });
});
