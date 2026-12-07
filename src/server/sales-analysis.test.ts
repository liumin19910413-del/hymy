import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { attributeOrders, buildSalesAnalysisReport, isShopRole } from "./sales-analysis-report.js";
import { createSalesAnalysisStore, type CourseOrderRecord, type CustomerRecord, type PartnerRecord } from "./sales-analysis-store.js";
import { calendarYearRange, extractCourseOrder, isSalesAuthError, monthRanges, resolveSalesSyncRange, rollingTwoMonthRange } from "./sales-analysis-sync.js";

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

function order(partial: Partial<CourseOrderRecord> & { id: number; memberHandset: string; courseName: string }): CourseOrderRecord {
  return {
    systemCode: "",
    salonCode: "",
    orderDate: "2026-09-01 10:00:00",
    orderDay: "2026-09-01",
    type: 3,
    orderType: 4,
    orderStatus: 2,
    isRefund: 0,
    orderAmount: 10000,
    receiveAmount: 10000,
    memberId: 1,
    memberName: "会员",
    courseId: 1,
    memberCourseId: 1,
    memberCourseNum: "",
    pays: [{ name: "微信", amount: 10000 }],
    refundPays: [],
    ...partial
  };
}

describe("sales analysis attribution", () => {
  it("treats 本地商家 as a shop and splits 本人 / 共建 / 自购", () => {
    const partners: PartnerRecord[] = [
      {
        id: 10,
        storePid: 0,
        memberId: 1,
        nickname: "青丝亚-王燕",
        inviteHandset: "18800000001",
        level: 1,
        levelName: "本地商家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 20,
        storePid: 10,
        memberId: 2,
        nickname: "张淑女【共建】",
        inviteHandset: "15600000002",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 10,
        parentNickname: "青丝亚-王燕",
        parentHandset: "18800000001"
      }
    ];
    const customers: CustomerRecord[] = [
      {
        id: 1,
        memberId: 11,
        handset: "13900000011",
        nickname: "店家客户",
        status: 1,
        retailStoreId: 10,
        retailStoreMemberId: 1,
        retailStoreName: "青丝亚-王燕",
        retailStoreMobile: "18800000001",
        retailStoreLevel: 1,
        retailStoreLevelName: "本地商家",
        parentRetailStoreName: "",
        parentRetailStoreMobile: "",
        parentRetailStoreLevel: 0,
        parentRetailStoreLevelName: "",
        createdAt: "",
        changeTime: ""
      },
      {
        id: 2,
        memberId: 12,
        handset: "13900000012",
        nickname: "共建客户",
        status: 1,
        retailStoreId: 20,
        retailStoreMemberId: 2,
        retailStoreName: "张淑女【共建】",
        retailStoreMobile: "15600000002",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "青丝亚-王燕",
        parentRetailStoreMobile: "18800000001",
        parentRetailStoreLevel: 1,
        parentRetailStoreLevelName: "本地商家",
        createdAt: "",
        changeTime: ""
      }
    ];
    const attributed = attributeOrders(
      [
        order({ id: 1, memberHandset: "13900000011", courseName: "套餐A", memberName: "店家客户" }),
        order({ id: 2, memberHandset: "13900000012", courseName: "套餐A", memberName: "共建客户" }),
        order({ id: 3, memberHandset: "18800000001", courseName: "套餐A", memberName: "王燕" }),
        order({ id: 4, memberHandset: "15600000002", courseName: "套餐A", memberName: "淑女" }),
        order({
          id: 5,
          memberHandset: "13900000012",
          courseName: "套餐A",
          isRefund: 1,
          pays: [],
          refundPays: [{ name: "微信", amount: 10000 }]
        }),
        order({ id: 6, memberHandset: "13000000000", courseName: "套餐A", memberName: "路人" })
      ],
      customers,
      partners
    );

    expect(isShopRole(1, "本地商家")).toBe(true);
    expect(attributed[0]?.role).toBe("shop_member");
    expect(attributed[0]?.shopName).toBe("青丝亚-王燕");
    expect(attributed[0]?.cobuilderName).toBe("");
    expect(attributed[1]?.role).toBe("cobuilder_member");
    expect(attributed[1]?.cobuilderName).toBe("张淑女【共建】");
    expect(attributed[1]?.shopName).toBe("青丝亚-王燕");
    expect(attributed[2]?.role).toBe("shop_self_buy");
    expect(attributed[2]?.shopName).toBe("青丝亚-王燕");
    expect(attributed[2]?.cobuilderName).toBe("");
    expect(attributed[3]?.role).toBe("cobuilder_self_buy");
    expect(attributed[3]?.cobuilderName).toBe("张淑女【共建】");
    expect(attributed[3]?.shopName).toBe("青丝亚-王燕");
    expect(attributed[4]?.signedQty).toBe(-1);
    expect(attributed[5]?.role).toBe("unmatched");
    expect(attributed[1]?.parentName).toBe("青丝亚-王燕");
    expect(attributed[3]?.parentPhone).toBe("18800000001");
    expect(attributed[0]?.superiorName).toBe("青丝亚-王燕");
    expect(attributed[0]?.superiorPhone).toBe("18800000001");
    expect(attributed[0]?.superiorLevelName).toBe("本地商家");
    expect(attributed[0]?.grandSuperiorName).toBe("");
    expect(attributed[1]?.superiorName).toBe("张淑女【共建】");
    expect(attributed[1]?.superiorLevelName).toBe("商城共建");
    expect(attributed[1]?.grandSuperiorName).toBe("青丝亚-王燕");
    expect(attributed[1]?.grandSuperiorPhone).toBe("18800000001");
    expect(attributed[1]?.grandSuperiorLevelName).toBe("本地商家");
    expect(attributed[2]?.superiorName).toBe("");
    expect(attributed[3]?.superiorName).toBe("青丝亚-王燕");
    expect(attributed[3]?.superiorLevelName).toBe("本地商家");
    expect(attributed[3]?.grandSuperiorName).toBe("");
  });

  it("ignores invalid customer relations so stale 卿小兰 links do not become 上级", () => {
    const partners: PartnerRecord[] = [
      {
        id: 1,
        storePid: 0,
        memberId: 1,
        nickname: "恒奕-李奇",
        inviteHandset: "18631713311",
        level: 3,
        levelName: "店家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 20,
        storePid: 1,
        memberId: 2,
        nickname: "恒奕-郭小云【共建】",
        inviteHandset: "15831704477",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 1,
        parentNickname: "恒奕-李奇",
        parentHandset: "18631713311"
      },
      {
        id: 30,
        storePid: 1,
        memberId: 3,
        nickname: "卿小兰",
        inviteHandset: "13568416637",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 1,
        parentNickname: "恒奕-李奇",
        parentHandset: "18631713311"
      }
    ];
    const customers: CustomerRecord[] = [
      {
        id: 100,
        memberId: 10,
        handset: "15832704477",
        nickname: "恒奕-郭毅飞",
        status: 1,
        retailStoreId: 20,
        retailStoreMemberId: 2,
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
      },
      {
        id: 101,
        memberId: 10,
        handset: "15832704477",
        nickname: "恒奕-郭毅飞",
        status: 0,
        retailStoreId: 30,
        retailStoreMemberId: 3,
        retailStoreName: "卿小兰",
        retailStoreMobile: "13568416637",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "恒奕-李奇",
        parentRetailStoreMobile: "18631713311",
        parentRetailStoreLevel: 3,
        parentRetailStoreLevelName: "店家",
        createdAt: "2026-08-22 23:10:56",
        changeTime: "2026-08-23 10:00:00"
      },
      {
        id: 102,
        memberId: 11,
        handset: "13582677567",
        nickname: "芒果妈妈",
        status: 0,
        retailStoreId: 30,
        retailStoreMemberId: 3,
        retailStoreName: "卿小兰",
        retailStoreMobile: "13568416637",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "恒奕-李奇",
        parentRetailStoreMobile: "18631713311",
        parentRetailStoreLevel: 3,
        parentRetailStoreLevelName: "店家",
        createdAt: "2026-07-04 10:47:15",
        changeTime: "2026-07-06 18:34:57"
      }
    ];
    const attributed = attributeOrders(
      [
        order({ id: 1, memberHandset: "15832704477", courseName: "套餐A", memberName: "恒奕-郭毅飞" }),
        order({ id: 2, memberHandset: "13582677567", courseName: "套餐A", memberName: "芒果妈妈" })
      ],
      customers,
      partners
    );
    expect(attributed[0]?.role).toBe("cobuilder_member");
    expect(attributed[0]?.cobuilderName).toBe("恒奕-郭小云【共建】");
    expect(attributed[0]?.superiorName).toBe("恒奕-郭小云【共建】");
    expect(attributed[0]?.grandSuperiorName).toBe("恒奕-李奇");
    expect(attributed[0]?.cobuilderName).not.toBe("卿小兰");
    expect(attributed[0]?.superiorName).not.toBe("卿小兰");
    expect(attributed[1]?.role).toBe("unmatched");
    expect(attributed[1]?.cobuilderName).toBe("");
    expect(attributed[1]?.superiorName).toBe("");
  });

  it("puts cobuilder sales onto the parent shop and hides orders with no shop in shop view", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "hengyi-sales-shop-fallback-"));
    directories.push(directory);
    const store = createSalesAnalysisStore(path.join(directory, "sales.sqlite"));
    store.replacePartners([
      {
        id: 1,
        storePid: 0,
        memberId: 1,
        nickname: "恒奕美源授权1店",
        inviteHandset: "13231782757",
        level: 3,
        levelName: "店家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 2,
        storePid: 0,
        memberId: 2,
        nickname: "植顺堂-伏洪雷【店主】",
        inviteHandset: "18703172822",
        level: 3,
        levelName: "店家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 3,
        storePid: 0,
        memberId: 3,
        nickname: "恒奕-李奇",
        inviteHandset: "18631713311",
        level: 3,
        levelName: "店家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 10,
        storePid: 0,
        memberId: 10,
        nickname: "恒奕-罗先会【共建】",
        inviteHandset: "13832731453",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 11,
        storePid: 0,
        memberId: 11,
        nickname: "植顺堂-翟海芳【共建】",
        inviteHandset: "18232866166",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 12,
        storePid: 0,
        memberId: 12,
        nickname: "恒奕-王艳梅【共建】",
        inviteHandset: "18631757803",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 13,
        storePid: 0,
        memberId: 13,
        nickname: "恒奕-谢玲【共建】",
        inviteHandset: "15076789486",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      }
    ]);
    store.replaceCustomers([
      {
        id: 100,
        memberId: 10,
        handset: "13832731453",
        nickname: "恒奕-罗先会【共建】",
        status: 1,
        retailStoreId: 99,
        retailStoreMemberId: 99,
        retailStoreName: "恒奕-邸红艳【共建】",
        retailStoreMobile: "13930740423",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "恒奕美源授权1店",
        parentRetailStoreMobile: "13231782757",
        parentRetailStoreLevel: 3,
        parentRetailStoreLevelName: "店家",
        createdAt: "",
        changeTime: ""
      },
      {
        id: 101,
        memberId: 11,
        handset: "18232866166",
        nickname: "植顺堂-翟海芳【共建】",
        status: 1,
        retailStoreId: 2,
        retailStoreMemberId: 2,
        retailStoreName: "植顺堂-伏洪雷【店主】",
        retailStoreMobile: "18703172822",
        retailStoreLevel: 3,
        retailStoreLevelName: "店家",
        parentRetailStoreName: "",
        parentRetailStoreMobile: "",
        parentRetailStoreLevel: 0,
        parentRetailStoreLevelName: "",
        createdAt: "",
        changeTime: ""
      },
      {
        id: 102,
        memberId: 12,
        handset: "18631757803",
        nickname: "恒奕-王艳梅【共建】",
        status: 1,
        retailStoreId: 88,
        retailStoreMemberId: 88,
        retailStoreName: "恒奕-宋月菊【共建】",
        retailStoreMobile: "15031761933",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "恒奕-李奇",
        parentRetailStoreMobile: "18631713311",
        parentRetailStoreLevel: 0,
        parentRetailStoreLevelName: "",
        createdAt: "",
        changeTime: ""
      },
      {
        id: 103,
        memberId: 20,
        handset: "19833198080",
        nickname: "王艳梅",
        status: 1,
        retailStoreId: 12,
        retailStoreMemberId: 12,
        retailStoreName: "恒奕-王艳梅【共建】",
        retailStoreMobile: "18631757803",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "",
        parentRetailStoreMobile: "",
        parentRetailStoreLevel: 0,
        parentRetailStoreLevelName: "",
        createdAt: "",
        changeTime: ""
      }
    ]);
    store.upsertOrdersKeepHistory([
      order({ id: 1, memberHandset: "13832731453", courseName: "套餐A", memberName: "恒奕-罗先会【共建】" }),
      order({ id: 2, memberHandset: "18232866166", courseName: "套餐A", memberName: "植顺堂-翟海芳【共建】" }),
      order({ id: 3, memberHandset: "19833198080", courseName: "套餐A", memberName: "王艳梅" }),
      order({ id: 4, memberHandset: "15076789486", courseName: "套餐A", memberName: "恒奕-谢玲【共建】" }),
      order({ id: 5, memberHandset: "15833865201", courseName: "套餐A", memberName: "今天" })
    ]);

    const report = buildSalesAnalysisReport(store, { beginDate: "2026-09-01", endDate: "2026-09-01", view: "shop" });
    const attributed = store.listAttributed({ beginDate: "2026-09-01", endDate: "2026-09-01" });
    expect(attributed.find((row) => row.memberHandset === "13832731453")).toMatchObject({
      role: "cobuilder_self_buy",
      shopName: "恒奕美源授权1店",
      shopPhone: "13231782757"
    });
    expect(attributed.find((row) => row.memberHandset === "18232866166")).toMatchObject({
      role: "cobuilder_self_buy",
      shopName: "植顺堂-伏洪雷【店主】",
      shopPhone: "18703172822"
    });
    expect(attributed.find((row) => row.memberHandset === "19833198080")).toMatchObject({
      role: "cobuilder_member",
      shopName: "恒奕-李奇",
      shopPhone: "18631713311",
      cobuilderName: "恒奕-王艳梅【共建】"
    });
    expect(attributed.find((row) => row.memberHandset === "15076789486")).toMatchObject({
      role: "cobuilder_self_buy",
      shopName: ""
    });
    expect(attributed.find((row) => row.memberHandset === "15833865201")?.role).toBe("unmatched");

    expect(report.rows.every((row) => Boolean(row.shopName))).toBe(true);
    expect(report.rows.some((row) => !row.shopName || row.shopName === "今天" || row.shopName === "恒奕-谢玲【共建】")).toBe(false);
    expect(report.rows.find((row) => row.shopName === "恒奕美源授权1店")?.team.qty).toBe(1);
    expect(report.rows.find((row) => row.shopName === "植顺堂-伏洪雷【店主】")?.team.qty).toBe(1);
    expect(report.rows.find((row) => row.shopName === "恒奕-李奇")?.team.qty).toBe(1);
    expect(report.metrics.qty).toBe(3);
    expect(report.metrics.unmatchedQty).toBe(2);
    store.close();
  });

  it("walks 共建 -> 共建 -> 店家 and keeps history outside the rolling window", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "hengyi-sales-"));
    directories.push(directory);
    const store = createSalesAnalysisStore(path.join(directory, "sales.sqlite"));
    store.replacePartners([
      {
        id: 1,
        storePid: 0,
        memberId: 1,
        nickname: "授权2店",
        inviteHandset: "17600000001",
        level: 3,
        levelName: "店家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 2,
        storePid: 1,
        memberId: 2,
        nickname: "李锦【共建】",
        inviteHandset: "18600000002",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 1,
        parentNickname: "授权2店",
        parentHandset: "17600000001"
      },
      {
        id: 3,
        storePid: 2,
        memberId: 3,
        nickname: "李西元【共建】",
        inviteHandset: "15000000003",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 2,
        parentNickname: "李锦【共建】",
        parentHandset: "18600000002"
      }
    ]);
    store.replaceCustomers([
      {
        id: 9,
        memberId: 99,
        handset: "13700000009",
        nickname: "客户",
        status: 1,
        retailStoreId: 3,
        retailStoreMemberId: 3,
        retailStoreName: "李西元【共建】",
        retailStoreMobile: "15000000003",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "李锦【共建】",
        parentRetailStoreMobile: "18600000002",
        parentRetailStoreLevel: 2,
        parentRetailStoreLevelName: "商城共建",
        createdAt: "",
        changeTime: ""
      }
    ]);
    store.upsertOrdersKeepHistory([
      order({ id: 100, memberHandset: "13700000009", courseName: "套餐B", orderDay: "2026-01-02", orderDate: "2026-01-02 12:00:00" }),
      order({ id: 101, memberHandset: "13700000009", courseName: "套餐B", orderDay: "2026-08-02", orderDate: "2026-08-02 12:00:00" })
    ]);
    store.replaceOrdersInRange("2026-08-01", "2026-09-15", [
      order({ id: 101, memberHandset: "13700000009", courseName: "套餐B", orderDay: "2026-08-02", orderDate: "2026-08-02 12:00:00", orderAmount: 20000, pays: [{ name: "微信", amount: 20000 }] })
    ]);

    const oldKept = store.listOrders("2026-01-01", "2026-01-31");
    expect(oldKept).toHaveLength(1);
    const report = buildSalesAnalysisReport(store, { beginDate: "2026-08-01", endDate: "2026-09-15" });
    expect(report.sync.lastSyncAt).toBeTruthy();
    expect(report.rows[0]?.shopName).toBe("授权2店");
    expect(report.rows[0]?.team.qty).toBe(1);
    expect(report.rows[0]?.team.amount).toBe(20000);
    expect(store.attributedIsFresh()).toBe(true);
    expect(store.listAllOrders()).toHaveLength(2);
    const cached = buildSalesAnalysisReport(store, { beginDate: "2026-08-01", endDate: "2026-09-15" });
    expect(cached.rows[0]?.team.amount).toBe(20000);
    expect(buildSalesAnalysisReport(store, { beginDate: "2026-01-01", endDate: "2026-01-31" }).rows[0]?.courseName).toBe("套餐B");
    store.close();
  });

  it("extracts course purchase and refund from water-bill payloads", () => {
    const purchase = extractCourseOrder({
      id: 1,
      order_date: "2026-09-01 10:00:00",
      type: 3,
      order_type: 4,
      order_amount: 3680,
      receive_amount: 3680,
      member: { id: 8, name: "秀秀", handset: "17600001111" },
      order_pay: [{ type: 5, name: "微信", amount: 3680 }],
      order_course_item: {
        id: 9,
        course_id: 222,
        member_course_id: 88,
        member_course: { name: "水瀑布", member_course_num: "abc", course_id: 222 }
      }
    });
    const refund = extractCourseOrder({
      id: 2,
      order_date: "2026-09-02 10:00:00",
      type: 13,
      order_type: 11,
      order_amount: 9900,
      member: { id: 8, name: "秀秀", handset: "17600001111" },
      order_refund_pay: [{ type: 5, name: "微信", amount: 9900 }],
      order_refund_course_item: { course_id: 246, member_course_id: 77, member_course_name: "骨相" }
    });
    expect(purchase?.courseName).toBe("水瀑布");
    expect(purchase?.isRefund).toBe(0);
    expect(refund?.isRefund).toBe(1);
    expect(refund?.courseName).toBe("骨相");
    expect(rollingTwoMonthRange(new Date("2026-09-15")).beginDate).toBe("2026-07-15");
    expect(calendarYearRange(new Date("2026-09-17"))).toEqual({ beginDate: "2026-01-01", endDate: "2026-09-17" });
    expect(monthRanges("2026-01-15", "2026-03-02")).toEqual([
      { beginDate: "2026-01-15", endDate: "2026-01-31" },
      { beginDate: "2026-02-01", endDate: "2026-02-28" },
      { beginDate: "2026-03-01", endDate: "2026-03-02" }
    ]);
    expect(resolveSalesSyncRange({ getMeta: () => null }, new Date("2026-09-17"))).toEqual({
      beginDate: "2026-01-01",
      endDate: "2026-09-17",
      mode: "initial"
    });
    expect(
      resolveSalesSyncRange(
        { getMeta: (key: string) => (key === "initial_sync_done" ? { value: "1", updated_at: "" } : null) },
        new Date("2026-09-17")
      )
    ).toEqual({
      beginDate: "2026-07-17",
      endDate: "2026-09-17",
      mode: "incremental"
    });
    expect(
      resolveSalesSyncRange({ getMeta: () => null }, new Date("2026-09-17"), "2025-06-01").beginDate
    ).toBe("2025-06-01");
    expect(isSalesAuthError(new Error("水单接口失败：登录状态校验失败。"))).toBe(true);
    expect(isSalesAuthError(new Error("网络超时"))).toBe(false);
  });

  it("summarizes cobuilder view by person and course and searches parent or cobuilder", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "hengyi-sales-cobuilder-"));
    directories.push(directory);
    const store = createSalesAnalysisStore(path.join(directory, "sales.sqlite"));
    store.replacePartners([
      {
        id: 10,
        storePid: 0,
        memberId: 1,
        nickname: "青丝亚-王燕",
        inviteHandset: "18800000001",
        level: 1,
        levelName: "本地商家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      },
      {
        id: 20,
        storePid: 10,
        memberId: 2,
        nickname: "张淑女【共建】",
        inviteHandset: "15600000002",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 10,
        parentNickname: "青丝亚-王燕",
        parentHandset: "18800000001"
      },
      {
        id: 30,
        storePid: 20,
        memberId: 3,
        nickname: "李西元【共建】",
        inviteHandset: "15000000003",
        level: 2,
        levelName: "商城共建",
        joinTime: "",
        parentId: 20,
        parentNickname: "张淑女【共建】",
        parentHandset: "15600000002"
      }
    ]);
    store.replaceCustomers([
      {
        id: 2,
        memberId: 12,
        handset: "13900000012",
        nickname: "共建客户",
        status: 1,
        retailStoreId: 20,
        retailStoreMemberId: 2,
        retailStoreName: "张淑女【共建】",
        retailStoreMobile: "15600000002",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "青丝亚-王燕",
        parentRetailStoreMobile: "18800000001",
        parentRetailStoreLevel: 1,
        parentRetailStoreLevelName: "本地商家",
        createdAt: "",
        changeTime: ""
      },
      {
        id: 3,
        memberId: 13,
        handset: "13700000009",
        nickname: "下线客户",
        status: 1,
        retailStoreId: 30,
        retailStoreMemberId: 3,
        retailStoreName: "李西元【共建】",
        retailStoreMobile: "15000000003",
        retailStoreLevel: 2,
        retailStoreLevelName: "商城共建",
        parentRetailStoreName: "张淑女【共建】",
        parentRetailStoreMobile: "15600000002",
        parentRetailStoreLevel: 2,
        parentRetailStoreLevelName: "商城共建",
        createdAt: "",
        changeTime: ""
      }
    ]);
    store.upsertOrdersKeepHistory([
      order({ id: 1, memberHandset: "13900000011", courseName: "套餐A", memberName: "店家客户" }),
      order({ id: 2, memberHandset: "13900000012", courseName: "套餐A", memberName: "共建客户" }),
      order({ id: 3, memberHandset: "18800000001", courseName: "套餐A", memberName: "王燕" }),
      order({ id: 4, memberHandset: "15600000002", courseName: "套餐A", memberName: "淑女" }),
      order({ id: 5, memberHandset: "13700000009", courseName: "套餐A", memberName: "下线客户" })
    ]);

    const report = buildSalesAnalysisReport(store, { beginDate: "2026-09-01", endDate: "2026-09-01", view: "cobuilder" });
    expect(report.view).toBe("cobuilder");
    expect(report.rows).toHaveLength(3);
    const lady = report.rows.find((row) => row.cobuilderName === "张淑女【共建】");
    const nested = report.rows.find((row) => row.cobuilderName === "李西元【共建】");
    const unmatchedCobuilder = report.rows.find((row) => row.cobuilderPhone === "13900000011");
    expect(lady?.parentName).toBe("青丝亚-王燕");
    expect(lady?.sold.qty).toBe(1);
    expect(lady?.purchase.qty).toBe(1);
    expect(lady?.total.qty).toBe(2);
    expect(nested?.parentName).toBe("张淑女【共建】");
    expect(nested?.sold.qty).toBe(1);
    expect(nested?.purchase.qty).toBe(0);
    expect(unmatchedCobuilder?.cobuilderName).toBe("店家客户");
    expect(unmatchedCobuilder?.cobuilderLevelName).toBe("未归属");
    expect(unmatchedCobuilder?.parentName).toBe("");
    expect(unmatchedCobuilder?.sold.qty).toBe(0);
    expect(unmatchedCobuilder?.purchase.qty).toBe(1);
    expect(report.metrics.cobuilderCount).toBe(3);
    expect(report.metrics.soldQty).toBe(2);
    expect(report.metrics.purchaseQty).toBe(2);

    const shopReport = buildSalesAnalysisReport(store, { beginDate: "2026-09-01", endDate: "2026-09-01", view: "shop" });
    expect(shopReport.rows.every((row) => row.shopName && row.shopName !== "未归属")).toBe(true);
    expect(shopReport.rows.some((row) => row.shopPhone === "13900000011" || row.shopName === "店家客户")).toBe(false);
    expect(shopReport.rows).toHaveLength(1);
    expect(shopReport.rows[0]?.shopName).toBe("青丝亚-王燕");

    const byParent = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "cobuilder",
      keyword: "张淑女"
    });
    expect(byParent.rows.map((row) => row.cobuilderName).sort()).toEqual(["张淑女【共建】", "李西元【共建】"]);

    const byPhone = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "cobuilder",
      keyword: "15000000003"
    });
    expect(byPhone.rows).toHaveLength(1);
    expect(byPhone.rows[0]?.cobuilderName).toBe("李西元【共建】");

    const orderReport = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders"
    });
    expect(orderReport.view).toBe("orders");
    expect(orderReport.rows).toHaveLength(5);
    const unmatchedOrder = orderReport.rows.find((row) => row.role === "unmatched");
    expect(unmatchedOrder?.memberHandset).toBe("13900000011");
    expect(unmatchedOrder?.shopName).toBe("");
    expect(unmatchedOrder?.cobuilderName).toBe("");
    expect(unmatchedOrder?.superiorName).toBe("");
    expect(unmatchedOrder?.grandSuperiorName).toBe("");
    const nestedOrder = orderReport.rows.find((row) => row.memberHandset === "13700000009");
    expect(nestedOrder?.superiorName).toBe("李西元【共建】");
    expect(nestedOrder?.superiorPhone).toBe("15000000003");
    expect(nestedOrder?.superiorLevelName).toBe("商城共建");
    expect(nestedOrder?.grandSuperiorName).toBe("张淑女【共建】");
    expect(nestedOrder?.grandSuperiorPhone).toBe("15600000002");
    expect(nestedOrder?.grandSuperiorLevelName).toBe("商城共建");
    expect(nestedOrder?.shopName).toBe("青丝亚-王燕");

    const searched = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      keyword: "李西元"
    });
    expect(searched.rows.map((row) => row.memberName)).toEqual(["下线客户"]);

    const unmatched = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "unmatched"
    });
    expect(unmatched.rows.map((row) => row.memberHandset)).toEqual(["13900000011"]);
    expect(unmatched.rows.every((row) => row.role === "unmatched")).toBe(true);
    expect(unmatched.rows[0]?.shopName).toBe("");
    expect(unmatched.rows[0]?.cobuilderName).toBe("");
    expect(unmatched.rows[0]?.superiorName).toBe("");
    expect(unmatched.rows[0]?.grandSuperiorName).toBe("");

    const cobuilderMembers = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "cobuilder_member"
    });
    expect(cobuilderMembers.rows.every((row) => row.role === "cobuilder_member")).toBe(true);
    expect(cobuilderMembers.rows.map((row) => row.memberName).sort()).toEqual(["下线客户", "共建客户"]);

    const cobuilderSelfBuy = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "cobuilder_self_buy"
    });
    expect(cobuilderSelfBuy.rows.map((row) => row.memberName)).toEqual(["淑女"]);
    expect(cobuilderSelfBuy.rows.every((row) => row.role === "cobuilder_self_buy")).toBe(true);

    const shopSelfBuy = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "shop_self_buy"
    });
    expect(shopSelfBuy.rows.map((row) => row.memberName)).toEqual(["王燕"]);

    const mixedShopSearch = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "cobuilder_member",
      shopKeyword: "店家客户"
    });
    expect(mixedShopSearch.rows).toHaveLength(0);

    const unmatchedByName = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      role: "unmatched",
      cobuilderKeyword: "店家客户"
    });
    expect(unmatchedByName.rows.map((row) => row.memberName)).toEqual(["店家客户"]);

    const shopOrders = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      courseName: "套餐A",
      shopId: 10
    });
    expect(shopOrders.rows).toHaveLength(4);
    expect(shopOrders.rows.every((row) => row.shopName === "青丝亚-王燕")).toBe(true);

    const cobuilderOrders = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      courseName: "套餐A",
      personKey: "cobuilder:20"
    });
    expect(cobuilderOrders.rows.map((row) => row.memberName).sort()).toEqual(["共建客户", "淑女"]);

    store.upsertOrdersKeepHistory([
      order({ id: 6, memberHandset: "13900000012", courseName: "套餐B", memberName: "共建客户" })
    ]);
    const bothCourses = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      courseNames: ["套餐A", "套餐B"]
    });
    expect(bothCourses.rows.some((row) => row.courseName === "套餐A")).toBe(true);
    expect(bothCourses.rows.some((row) => row.courseName === "套餐B")).toBe(true);
    expect(bothCourses.rows.every((row) => row.courseName === "套餐A" || row.courseName === "套餐B")).toBe(true);
    const onlyB = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "orders",
      courseNames: ["套餐B"]
    });
    expect(onlyB.rows.map((row) => row.courseName)).toEqual(["套餐B"]);
    store.close();
  });

  it("summarizes course view by package name and supports multi-select", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "hengyi-sales-course-"));
    directories.push(directory);
    const store = createSalesAnalysisStore(path.join(directory, "sales.sqlite"));
    store.replacePartners([
      {
        id: 10,
        storePid: 0,
        memberId: 1,
        nickname: "青丝亚-王燕",
        inviteHandset: "18800000001",
        level: 1,
        levelName: "本地商家",
        joinTime: "",
        parentId: 0,
        parentNickname: "",
        parentHandset: ""
      }
    ]);
    store.replaceCustomers([
      {
        id: 1,
        memberId: 11,
        handset: "13900000011",
        nickname: "店家客户",
        status: 1,
        retailStoreId: 10,
        retailStoreMemberId: 1,
        retailStoreName: "青丝亚-王燕",
        retailStoreMobile: "18800000001",
        retailStoreLevel: 1,
        retailStoreLevelName: "本地商家",
        parentRetailStoreName: "",
        parentRetailStoreMobile: "",
        parentRetailStoreLevel: 0,
        parentRetailStoreLevelName: "",
        createdAt: "",
        changeTime: ""
      }
    ]);
    store.upsertOrdersKeepHistory([
      order({ id: 1, memberHandset: "13900000011", courseName: "套餐A" }),
      order({ id: 2, memberHandset: "13900000011", courseName: "套餐A" }),
      order({
        id: 3,
        memberHandset: "13900000011",
        courseName: "套餐A",
        isRefund: 1,
        pays: [],
        refundPays: [{ name: "微信", amount: 10000 }]
      }),
      order({
        id: 4,
        memberHandset: "18800000001",
        courseName: "套餐B",
        memberName: "王燕",
        orderAmount: 20000,
        receiveAmount: 20000,
        pays: [{ name: "微信", amount: 20000 }]
      }),
      order({ id: 5, memberHandset: "13000000000", courseName: "套餐C", memberName: "路人" })
    ]);

    const report = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "course"
    });
    expect(report.view).toBe("course");
    expect(report.rows.map((row) => row.courseName)).toEqual(["套餐B", "套餐A", "套餐C"]);
    expect(report.rows.find((row) => row.courseName === "套餐A")).toMatchObject({ qty: 1, amount: 10000 });
    expect(report.rows.find((row) => row.courseName === "套餐B")).toMatchObject({ qty: 1, amount: 20000 });
    expect(report.rows.find((row) => row.courseName === "套餐C")).toMatchObject({ qty: 1, amount: 10000 });
    expect(report.metrics.qty).toBe(3);
    expect(report.metrics.amount).toBe(40000);
    expect(report.metrics.courseCount).toBe(3);

    const selected = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "course",
      courseNames: ["套餐A", "套餐C"]
    });
    expect(selected.rows.map((row) => row.courseName)).toEqual(["套餐A", "套餐C"]);
    expect(selected.rows.find((row) => row.courseName === "套餐A")).toMatchObject({ qty: 1, amount: 10000 });
    expect(selected.metrics.qty).toBe(2);
    expect(selected.metrics.amount).toBe(20000);

    const onlyB = buildSalesAnalysisReport(store, {
      beginDate: "2026-09-01",
      endDate: "2026-09-01",
      view: "course",
      courseNames: ["套餐B"]
    });
    expect(onlyB.rows).toEqual([{ courseName: "套餐B", qty: 1, amount: 20000 }]);
    store.close();
  });
});
