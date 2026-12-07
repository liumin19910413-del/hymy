#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import ExcelJS from "exceljs";

import { createReconciliationStore } from "./reconciliation-store.mjs";

const testRoot = await mkdtemp(path.join(os.tmpdir(), "hengyi-reconciliation-check-"));

async function createWorkbook(filename, headers, rows) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("数据");
  sheet.addRow(headers);
  for (const row of rows) sheet.addRow(row);
  const filePath = path.join(testRoot, filename);
  await workbook.xlsx.writeFile(filePath);
  return { filename, buffer: await readFile(filePath) };
}

const sales = await createWorkbook(
  "sales.xlsx",
  ["水单号", "开单时间", "客户", "套餐名称", "套餐卡号", "套餐售价", "微信支付", "积分支付"],
  [
    ["XS0001", new Date("2026-08-01T10:00:00+08:00"), "客户甲", "980十次卡", "CARD980", 980, 500, 480],
    ["XS0002", new Date("2026-08-02T11:30:00+08:00"), "客户乙", "399两次套餐", "CARD399", 399, 300, 99],
    ["XS0003", new Date("2026-08-02T12:30:00+08:00"), "客户丙", "单次套餐", "CARD199", 199, 100, 99]
  ]
);
const redemption = await createWorkbook(
  "redemption.xlsx",
  ["水单号", "购买门店", "商城订单号", "核销时间", "套餐信息", "核销项目", "抵扣金额", "销售员工"],
  [
    ["HX0001", "恒奕美源商城平台", "ORDER-001", new Date("2026-08-03T09:00:00+08:00"), "980十次卡\nCARD980", "团购项目甲", 100, "员工甲"],
    ["HX0002", "恒奕美源商城平台", "ORDER-002", new Date("2026-08-04T15:00:00+08:00"), "CARD399|399两次套餐", "团购项目乙", 200, "员工乙"],
    ["HX0003", "恒奕美源商城平台", "ORDER-003", new Date("2026-08-04T16:00:00+08:00"), "CARD199|单次套餐", "团购项目丙", 199, "员工丙"],
    ["HX0004", "恒奕美源商城平台", "ORDER-004", new Date("2026-08-04T17:00:00+08:00"), "CARD-PENDING|待补销售", "待补项目", 80, "员工丁"],
    ["HX0100", "恒奕美源商城平台", "ORDER-100-A", new Date("2026-08-04T18:00:00+08:00"), "MULTI-A|单次卡甲", "项目甲", 100, "员工戊"],
    ["HX0100", "恒奕美源商城平台", "ORDER-100-B", new Date("2026-08-04T18:00:00+08:00"), "MULTI-B|单次卡乙", "项目乙", 200, "员工己"],
    ["HX0100", "恒奕美源商城平台", "ORDER-100-C", new Date("2026-08-04T18:00:00+08:00"), "MULTI-A|单次卡甲", "项目甲", 100, "员工戊"]
  ]
);
const supplementalSales = await createWorkbook(
  "sales-incremental.xlsx",
  ["水单号", "开单时间", "客户", "套餐名称", "套餐卡号", "套餐售价", "微信支付", "积分支付"],
  [
    ["XS0004", new Date("2026-08-05T10:00:00+08:00"), "客户丁", "单次套餐", "CARD-PENDING", 80, 60, 20]
  ]
);
const duplicateBills = await createWorkbook(
  "duplicate.xlsx",
  ["水单号", "开单时间", "疗程卡号"],
  [
    ["XS0003", new Date("2026-08-05T10:00:00+08:00"), "SAME-CARD"],
    ["XS0003", new Date("2026-08-05T11:00:00+08:00"), "SAME-CARD"]
  ]
);
const identicalBills = await createWorkbook(
  "identical-duplicates.xlsx",
  ["水单号", "开单时间", "客户", "备注"],
  [
    ["XS0099", new Date("2026-08-06T09:00:00+08:00"), "重复客户", "完全相同"],
    ["XS0099", new Date("2026-08-06T09:00:00+08:00"), "重复客户", "完全相同"]
  ]
);
const multiCardSales = await createWorkbook(
  "same-bill-different-cards.xlsx",
  ["水单号", "开单时间", "疗程卡名称", "疗程卡号", "实际售价", "微信", "积分抵扣金额"],
  [
    ["XS0200", new Date("2026-08-07T09:00:00+08:00"), "单次卡甲", "MULTI-A", 100, 80, 20],
    ["XS0200", new Date("2026-08-07T09:00:00+08:00"), "单次卡乙", "MULTI-B", 200, 150, 50]
  ]
);

const store = createReconciliationStore({ projectRoot: testRoot });
try {
  const salesResult = await store.importWorkbook({ sourceType: "sales", ...sales });
  assert.equal(salesResult.batch.insertedCount, 3);
  assert.equal(salesResult.batch.batchType, "full");

  const repeated = await store.importWorkbook({ sourceType: "sales", ...sales });
  assert.equal(repeated.duplicateFile, true);

  const identicalResult = await store.importWorkbook({ sourceType: "sales", ...identicalBills });
  assert.equal(identicalResult.batch.rowCount, 2);
  assert.equal(identicalResult.batch.insertedCount, 1);
  assert.equal(identicalResult.batch.duplicateCount, 1);
  assert.match(identicalResult.message, /自动合并 1 条/);

  const multiCardResult = await store.importWorkbook({ sourceType: "sales", ...multiCardSales });
  assert.equal(multiCardResult.batch.rowCount, 2);
  assert.equal(multiCardResult.batch.insertedCount, 2);
  assert.equal(multiCardResult.batch.duplicateCount, 0);

  const repeatedBillDifferentTimeResult = await store.importWorkbook({ sourceType: "sales", ...duplicateBills });
  assert.equal(repeatedBillDifferentTimeResult.batch.insertedCount, 2);
  assert.equal(repeatedBillDifferentTimeResult.batch.conflictCount, 0);

  const redemptionResult = await store.importWorkbook({ sourceType: "redemption", ...redemption });
  assert.equal(redemptionResult.batch.rowCount, 7);
  assert.equal(redemptionResult.batch.insertedCount, 7);
  assert.equal(redemptionResult.batch.duplicateCount, 0);

  const repeatedRedemption = await store.importWorkbook({ sourceType: "redemption", ...redemption });
  assert.equal(repeatedRedemption.duplicateFile, true);

  let processed = store.listProcessedRecords({ page: 1, pageSize: 20 });
  assert.equal(processed.total, 7);
  assert.equal(processed.rows.filter((row) => row.processStatus === "success").length, 6);
  assert.equal(processed.rows.filter((row) => row.processStatus === "pending").length, 1);
  const tenUse = processed.rows.find((row) => row.billNo === "HX0001");
  assert.equal(tenUse.data["真实抵扣金额"], 98);
  assert.equal(tenUse.data["微信付"], 50);
  assert.equal(tenUse.data["积分付"], 48);
  assert.equal(tenUse.data["套餐名称"], "980十次卡");
  assert.equal(tenUse.data["套餐卡号"], "CARD980");
  assert.equal("套餐信息" in tenUse.data, false);
  const processedPackageIndex = processed.headers.indexOf("套餐名称");
  assert.deepEqual(processed.headers.slice(processedPackageIndex, processedPackageIndex + 2), ["套餐名称", "套餐卡号"]);
  const projectIndex = processed.headers.indexOf("核销项目");
  assert.deepEqual(processed.headers.slice(projectIndex, projectIndex + 2), ["核销项目", "次数"]);
  assert.equal(tenUse.data["核销项目"], "团购项目甲");
  assert.equal(tenUse.data["次数"], 1);
  const salesEmployeeIndex = processed.headers.indexOf("销售员工");
  assert.deepEqual(
    processed.headers.slice(salesEmployeeIndex - 3, salesEmployeeIndex),
    ["真实抵扣金额", "微信付", "积分付"]
  );
  assert.deepEqual(processed.headers.slice(-4), ["异常", "水单号", "购买门店", "商城订单号"]);
  const repeatedRows = processed.rows.filter((row) => row.data["套餐卡号"] === "MULTI-A");
  assert.equal(repeatedRows.length, 2);
  assert.ok(repeatedRows.every((row) => row.data["套餐名称"] === "单次卡甲"));
  assert.ok(repeatedRows.every((row) => row.processStatus === "success"));
  assert.ok(repeatedRows.every((row) => row.data["异常"] === ""));

  const anomalyRows = store.listProcessedRecords({ page: 1, pageSize: 20, status: "anomaly" });
  assert.equal(anomalyRows.total, 1);
  assert.ok(anomalyRows.rows.every((row) => row.processStatus !== "success" || row.data["异常"]));
  assert.equal(anomalyRows.filters.status, "anomaly");

  const normalRows = store.listProcessedRecords({ page: 1, pageSize: 20, status: "normal" });
  assert.equal(normalRows.total, 6);
  assert.ok(normalRows.rows.every((row) => row.processStatus === "success" && !row.data["异常"]));

  const augustThird = store.listProcessedRecords({
    page: 1,
    pageSize: 20,
    beginDate: "2026-08-03",
    endDate: "2026-08-03"
  });
  assert.equal(augustThird.total, 1);
  assert.equal(augustThird.rows[0].billNo, "HX0001");
  assert.deepEqual(augustThird.filters, {
    beginDate: "2026-08-03",
    endDate: "2026-08-03",
    billNo: "",
    cardNo: "",
    status: "all"
  });

  const byBillAndCard = store.listProcessedRecords({
    page: 1,
    pageSize: 20,
    billNo: "HX0100",
    cardNo: "MULTI-A"
  });
  assert.equal(byBillAndCard.total, 2);
  assert.ok(byBillAndCard.rows.every((row) => row.billNo === "HX0100"));
  assert.ok(byBillAndCard.rows.every((row) => row.cardNo === "MULTI-A"));
  assert.deepEqual(byBillAndCard.filters, {
    beginDate: "",
    endDate: "",
    billNo: "HX0100",
    cardNo: "MULTI-A",
    status: "all"
  });

  const combinedFilter = store.listProcessedRecords({
    page: 1,
    pageSize: 20,
    beginDate: "2026-08-03",
    endDate: "2026-08-03",
    cardNo: "MULTI-A"
  });
  assert.equal(combinedFilter.total, 0);

  const reversedRange = store.listProcessedRecords({
    page: 1,
    pageSize: 20,
    beginDate: "2026-08-04",
    endDate: "2026-08-03"
  });
  assert.equal(reversedRange.total, 7);
  assert.deepEqual(reversedRange.filters, {
    beginDate: "2026-08-03",
    endDate: "2026-08-04",
    billNo: "",
    cardNo: "",
    status: "all"
  });

  const firstProcessedAt = tenUse.processedAt;
  const supplementalResult = await store.importWorkbook({ sourceType: "sales", ...supplementalSales });
  assert.equal(supplementalResult.batch.batchType, "incremental");
  assert.equal(supplementalResult.processing.successCount, 1);
  processed = store.listProcessedRecords({ page: 1, pageSize: 20 });
  assert.equal(processed.rows.filter((row) => row.processStatus === "success").length, 7);
  assert.equal(processed.rows.find((row) => row.billNo === "HX0001").processedAt, firstProcessedAt);

  const exported = await store.exportProcessedWorkbook();
  const exportedWorkbook = new ExcelJS.Workbook();
  await exportedWorkbook.xlsx.load(exported.buffer);
  const exportedHeaders = exportedWorkbook.worksheets[0].getRow(1).values.slice(1);
  const exportedPackageIndex = exportedHeaders.indexOf("套餐名称");
  assert.deepEqual(exportedHeaders.slice(exportedPackageIndex, exportedPackageIndex + 2), ["套餐名称", "套餐卡号"]);
  const exportedProjectIndex = exportedHeaders.indexOf("核销项目");
  assert.deepEqual(exportedHeaders.slice(exportedProjectIndex, exportedProjectIndex + 2), ["核销项目", "次数"]);
  const exportedSalesEmployeeIndex = exportedHeaders.indexOf("销售员工");
  assert.deepEqual(
    exportedHeaders.slice(exportedSalesEmployeeIndex - 3, exportedSalesEmployeeIndex),
    ["真实抵扣金额", "微信付", "积分付"]
  );
  assert.deepEqual(exportedHeaders.slice(-4), ["异常", "水单号", "购买门店", "商城订单号"]);

  const filteredExport = await store.exportProcessedWorkbook({
    beginDate: "2026-08-04",
    endDate: "2026-08-04",
    billNo: "HX0100",
    cardNo: "MULTI-A"
  });
  assert.equal(filteredExport.rowCount, 2);
  assert.deepEqual(filteredExport.filters, {
    beginDate: "2026-08-04",
    endDate: "2026-08-04",
    billNo: "HX0100",
    cardNo: "MULTI-A",
    status: "all"
  });
  const filteredWorkbook = new ExcelJS.Workbook();
  await filteredWorkbook.xlsx.load(filteredExport.buffer);
  const filteredSheet = filteredWorkbook.worksheets[0];
  assert.equal(filteredSheet.rowCount, 3);
  const filteredHeaders = filteredSheet.getRow(1).values.slice(1);
  const billColumn = filteredHeaders.indexOf("水单号") + 1;
  const cardColumn = filteredHeaders.indexOf("套餐卡号") + 1;
  for (let rowIndex = 2; rowIndex <= filteredSheet.rowCount; rowIndex += 1) {
    assert.equal(filteredSheet.getRow(rowIndex).getCell(billColumn).value, "HX0100");
    assert.equal(filteredSheet.getRow(rowIndex).getCell(cardColumn).value, "MULTI-A");
  }

  const status = store.status();
  assert.equal(status.initialized, true);
  assert.equal(status.automationReady, true);
  assert.equal(status.sales.count, 9);
  assert.equal(status.redemption.count, 7);
  assert.equal(status.processed.successCount, 7);
  assert.equal(status.processed.anomalyCount, 0);
  assert.equal(status.sales.cursorDate, "2026-08-07");
  assert.equal(status.redemption.cursorDate, "2026-08-04");
  assert.equal(status.sales.latestRecordAt, "2026-08-07 09:00:00");
  assert.equal(status.redemption.latestRecordAt, "2026-08-04 18:00:00");
  assert.equal(status.processed.latestRecordAt, "2026-08-04 18:00:00");

  const salesRows = store.listRecords({ sourceType: "sales", page: 1, pageSize: 20 });
  assert.equal(salesRows.total, 9);
  assert.equal(salesRows.rows[0].data["开单时间"], "2026-08-07 09:00:00");
  assert.ok(salesRows.headers.includes("套餐名称"));
  assert.ok(salesRows.headers.includes("套餐卡号"));
  assert.ok(!salesRows.headers.includes("疗程卡名称"));
  assert.ok(!salesRows.headers.includes("疗程卡号"));
  const multiCardSalesRow = salesRows.rows.find((row) => row.data["套餐卡号"] === "MULTI-A");
  assert.equal(multiCardSalesRow.data["套餐名称"], "单次卡甲");
  assert.equal("疗程卡名称" in multiCardSalesRow.data, false);
  assert.equal("疗程卡号" in multiCardSalesRow.data, false);

  const salesAugustSecond = store.listRecords({
    sourceType: "sales",
    page: 1,
    pageSize: 20,
    beginDate: "2026-08-02",
    endDate: "2026-08-02"
  });
  assert.equal(salesAugustSecond.total, 2);
  assert.deepEqual(salesAugustSecond.filters, {
    beginDate: "2026-08-02",
    endDate: "2026-08-02",
    billNo: "",
    cardNo: ""
  });

  const redemptionRows = store.listRecords({ sourceType: "redemption", page: 1, pageSize: 20 });
  const firstRedemption = redemptionRows.rows.find((row) => row.billNo === "HX0001");
  const redemptionPackageIndex = redemptionRows.headers.indexOf("套餐名称");
  assert.deepEqual(redemptionRows.headers.slice(redemptionPackageIndex, redemptionPackageIndex + 2), ["套餐名称", "套餐卡号"]);
  assert.equal(firstRedemption.data["套餐名称"], "980十次卡");
  assert.equal(firstRedemption.data["套餐卡号"], "CARD980");
  assert.equal("套餐信息" in firstRedemption.data, false);

  const redemptionAugustThird = store.listRecords({
    sourceType: "redemption",
    page: 1,
    pageSize: 20,
    beginDate: "2026-08-03",
    endDate: "2026-08-03"
  });
  assert.equal(redemptionAugustThird.total, 1);
  assert.equal(redemptionAugustThird.rows[0].billNo, "HX0001");

  const multiUseSales = await createWorkbook(
    "multi-use-sales.xlsx",
    ["水单号", "开单时间", "客户", "套餐名称", "套餐卡号", "套餐售价", "微信支付", "积分支付"],
    [
      ["XS0005", new Date("2026-08-08T10:00:00+08:00"), "客户戊", "399两次套餐", "CARD399X", 399, 399, 0],
      ["XS0006", new Date("2026-08-08T11:00:00+08:00"), "客户己", "980十次卡", "CARD980X", 980, 500, 480],
      ["XS0007", new Date("2026-08-08T11:30:00+08:00"), "客户庚", "980十次卡", "CARD980Y", 980, 980, 0]
    ]
  );
  const multiUseRedemption = await createWorkbook(
    "multi-use-redemption.xlsx",
    ["水单号", "购买门店", "商城订单号", "核销时间", "套餐信息", "核销项目", "抵扣金额", "销售员工"],
    [
      ["HX0005", "恒奕美源商城平台", "ORDER-005", new Date("2026-08-08T12:00:00+08:00"), "CARD399X|399两次套餐", "益生元低聚果糖 20条*2", 399, "员工庚"],
      ["HX0006", "恒奕美源商城平台", "ORDER-006", new Date("2026-08-08T13:00:00+08:00"), "CARD980X|980十次卡", "980会员项目卡单次*10", 980, "员工辛"],
      ["HX0008", "恒奕美源商城平台", "ORDER-008", new Date("2026-08-08T14:00:00+08:00"), "CARD980Y|980十次卡", "980会员项目卡单次*2", 196, "员工壬"]
    ]
  );
  await store.importWorkbook({ sourceType: "sales", ...multiUseSales });
  await store.importWorkbook({ sourceType: "redemption", ...multiUseRedemption });
  processed = store.listProcessedRecords({ page: 1, pageSize: 50 });
  const twoAtOnce = processed.rows.find((row) => row.billNo === "HX0005");
  assert.equal(twoAtOnce.processStatus, "success");
  assert.equal(twoAtOnce.data["核销项目"], "益生元低聚果糖 20条");
  assert.equal(twoAtOnce.data["次数"], 2);
  assert.equal(twoAtOnce.data["真实抵扣金额"], 399);
  assert.equal(twoAtOnce.data["微信付"], 399);
  assert.equal(twoAtOnce.data["积分付"], 0);
  assert.equal(processed.rows.filter((row) => row.billNo === "HX0005").length, 1);
  const tenAtOnce = processed.rows.find((row) => row.billNo === "HX0006");
  assert.equal(tenAtOnce.processStatus, "success");
  assert.equal(tenAtOnce.data["核销项目"], "980会员项目卡单次");
  assert.equal(tenAtOnce.data["次数"], 10);
  assert.equal(tenAtOnce.data["真实抵扣金额"], 980);
  assert.equal(tenAtOnce.data["微信付"], 500);
  assert.equal(tenAtOnce.data["积分付"], 480);
  const twoOfTen = processed.rows.find((row) => row.billNo === "HX0008");
  assert.equal(twoOfTen.processStatus, "success");
  assert.equal(twoOfTen.data["次数"], 2);
  assert.equal(twoOfTen.data["真实抵扣金额"], 196);
  assert.equal(twoOfTen.data["微信付"], 196);
  assert.equal(twoOfTen.data["积分付"], 0);

  console.log("团购核销检查通过：销售单按水单号、消费时间和卡号区分；同单多次核销逐条保留且不判异常；一次性核销多次按次数合计金额。");
} finally {
  store.close();
  await rm(testRoot, { recursive: true, force: true });
}
