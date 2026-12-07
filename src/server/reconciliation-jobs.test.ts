import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import ExcelJS from "exceljs";
import { afterEach, describe, expect, it } from "vitest";

import { importReconciliationWorkbook } from "./reconciliation-jobs.js";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("reconciliation import worker", () => {
  it("imports an Excel workbook outside the web server thread", async () => {
    const projectRoot = mkdtempSync(path.join(os.tmpdir(), "hengyi-worker-"));
    temporaryDirectories.push(projectRoot);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("数据");
    sheet.addRow(["水单号", "开单时间", "客户", "疗程卡号"]);
    sheet.addRow(["XS-WORKER-1", new Date("2026-08-10T10:00:00+08:00"), "Worker 客户", "CARD-W1"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const result = (await importReconciliationWorkbook({
      projectRoot,
      dataRoot: path.join(projectRoot, "data"),
      sourceType: "sales",
      filename: "worker-sales.xlsx",
      buffer
    })) as { batch: { insertedCount: number } };

    expect(result.batch.insertedCount).toBe(1);
  });
});
