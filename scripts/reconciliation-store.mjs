import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import Database from "better-sqlite3";
import ExcelJS from "exceljs";

const SOURCE_TYPES = new Set(["sales", "redemption"]);
const BILL_NUMBER_HEADERS = ["水单号", "水单编号", "水单单号"];
const DATE_HEADERS = {
  sales: ["消费时间", "开单时间", "水单时间", "水单日期", "结账时间", "创建时间", "销售日期", "业务日期", "日期"],
  redemption: ["核销时间", "核销日期", "创建时间", "业务日期", "日期"]
};
const PROCESSED_AMOUNT_HEADERS = ["真实抵扣金额", "微信付", "积分付"];
const PROCESSED_EXTRA_HEADERS = [...PROCESSED_AMOUNT_HEADERS, "异常"];
const PROCESSED_POST_ANOMALY_HEADERS = ["水单号", "购买门店", "商城订单号"];
const PROCESSED_PACKAGE_NAME_HEADER = "套餐名称";
const PROCESSED_CARD_NUMBER_HEADER = "套餐卡号";
const PROCESSED_REDEMPTION_COUNT_HEADER = "次数";
const FIELD_HEADERS = {
  cardNumber: ["疗程卡号", "套餐卡号", "套餐卡编号", "次卡卡号", "卡项卡号", "项目卡号", "卡号"],
  packageName: ["疗程卡名称", "套餐名称", "套餐名", "卡项名称", "卡项", "商品名称", "项目名称", "套餐"],
  packagePrice: ["实际售价", "套餐售价", "套餐销售价", "套餐价格", "销售价格", "售价", "销售价"],
  wechatPaid: ["微信支付金额", "微信付款金额", "微信支付", "微信收款", "微信付", "微信"],
  pointsPaid: ["积分支付金额", "积分付款金额", "积分抵扣金额", "积分支付", "积分抵扣", "积分付", "积分"]
};
const PACKAGE_INFO_HEADERS = ["套餐信息", "疗程卡信息", "卡项信息"];
const REDEMPTION_PROJECT_HEADERS = ["核销项目", "核销内容", "核销项"];
const PAYMENT_FORMULA_VERSION = "2";

export function createReconciliationStore({ projectRoot, dataRoot = path.join(projectRoot, "data") }) {
  const databasePath = path.join(dataRoot, "reconciliation.sqlite");
  const uploadRoot = path.join(dataRoot, "reconciliation-uploads");
  mkdirSync(path.dirname(databasePath), { recursive: true });
  mkdirSync(uploadRoot, { recursive: true });
  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS reconciliation_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reconciliation_batches (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL CHECK (source_type IN ('sales', 'redemption')),
      batch_type TEXT NOT NULL CHECK (batch_type IN ('full', 'incremental')),
      original_filename TEXT NOT NULL,
      stored_filename TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      sheet_name TEXT,
      headers_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL,
      row_count INTEGER NOT NULL DEFAULT 0,
      inserted_count INTEGER NOT NULL DEFAULT 0,
      duplicate_count INTEGER NOT NULL DEFAULT 0,
      conflict_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      min_business_date TEXT,
      max_business_date TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS reconciliation_batches_source_created_idx
      ON reconciliation_batches(source_type, created_at DESC);
    CREATE INDEX IF NOT EXISTS reconciliation_batches_hash_idx
      ON reconciliation_batches(source_type, file_hash, status);

    CREATE TABLE IF NOT EXISTS reconciliation_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_type TEXT NOT NULL CHECK (source_type IN ('sales', 'redemption')),
      bill_no TEXT NOT NULL,
      business_key TEXT NOT NULL,
      business_date TEXT,
      data_json TEXT NOT NULL,
      row_hash TEXT NOT NULL,
      batch_id TEXT NOT NULL REFERENCES reconciliation_batches(id),
      source_row INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(source_type, business_key)
    );

    CREATE INDEX IF NOT EXISTS reconciliation_records_source_date_idx
      ON reconciliation_records(source_type, business_date DESC, id DESC);
    CREATE INDEX IF NOT EXISTS reconciliation_records_source_bill_idx
      ON reconciliation_records(source_type, bill_no);

    CREATE TABLE IF NOT EXISTS reconciliation_conflicts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_type TEXT NOT NULL,
      bill_no TEXT NOT NULL,
      existing_record_id INTEGER,
      batch_id TEXT NOT NULL REFERENCES reconciliation_batches(id),
      incoming_data_json TEXT NOT NULL,
      incoming_row_hash TEXT NOT NULL,
      source_row INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reconciliation_processed_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      redemption_record_id INTEGER NOT NULL UNIQUE REFERENCES reconciliation_records(id),
      bill_no TEXT NOT NULL,
      card_no TEXT,
      sales_record_id INTEGER REFERENCES reconciliation_records(id),
      sales_batch_id TEXT,
      redemption_batch_id TEXT NOT NULL,
      usage_count INTEGER,
      real_deduction_amount REAL,
      wechat_paid REAL,
      points_paid REAL,
      processed_data_json TEXT NOT NULL,
      match_status TEXT NOT NULL,
      process_status TEXT NOT NULL,
      error_reason TEXT,
      processed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS reconciliation_processed_status_idx
      ON reconciliation_processed_records(process_status, updated_at DESC);
    CREATE INDEX IF NOT EXISTS reconciliation_processed_card_idx
      ON reconciliation_processed_records(card_no);
  `);

  ensureRecordBusinessKeySchema(db);
  normalizeStoredBusinessKeys(db);

  const statements = {
    getSetting: db.prepare("SELECT value FROM reconciliation_settings WHERE key = ?"),
    setSetting: db.prepare(`
      INSERT INTO reconciliation_settings (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `),
    duplicateFile: db.prepare(`
      SELECT * FROM reconciliation_batches
      WHERE source_type = ? AND file_hash = ? AND status IN ('success', 'partial_conflict')
      ORDER BY created_at DESC LIMIT 1
    `),
    insertBatch: db.prepare(`
      INSERT INTO reconciliation_batches (
        id, source_type, batch_type, original_filename, stored_filename, file_hash,
        sheet_name, headers_json, status, created_at
      ) VALUES (
        @id, @source_type, @batch_type, @original_filename, @stored_filename, @file_hash,
        @sheet_name, @headers_json, @status, @created_at
      )
    `),
    finishBatch: db.prepare(`
      UPDATE reconciliation_batches SET
        status = @status,
        row_count = @row_count,
        inserted_count = @inserted_count,
        duplicate_count = @duplicate_count,
        conflict_count = @conflict_count,
        failed_count = @failed_count,
        min_business_date = @min_business_date,
        max_business_date = @max_business_date,
        error_message = @error_message,
        completed_at = @completed_at
      WHERE id = @id
    `),
    existingRecord: db.prepare(`
      SELECT id, row_hash FROM reconciliation_records WHERE source_type = ? AND business_key = ?
    `),
    insertRecord: db.prepare(`
      INSERT INTO reconciliation_records (
        source_type, bill_no, business_key, business_date, data_json, row_hash,
        batch_id, source_row, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `),
    insertConflict: db.prepare(`
      INSERT INTO reconciliation_conflicts (
        source_type, bill_no, existing_record_id, batch_id,
        incoming_data_json, incoming_row_hash, source_row, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `),
    countRecords: db.prepare(`
      SELECT COUNT(*) AS count, MIN(business_date) AS min_date, MAX(business_date) AS max_date
      FROM reconciliation_records WHERE source_type = ?
    `),
    latestDateRecords: db.prepare(`
      SELECT business_date, data_json
      FROM reconciliation_records
      WHERE source_type = ?
        AND business_date = (
          SELECT MAX(business_date)
          FROM reconciliation_records
          WHERE source_type = ?
        )
      ORDER BY id DESC
    `),
    allHeaders: db.prepare(`
      SELECT headers_json FROM reconciliation_batches
      WHERE source_type = ? AND status IN ('success', 'partial_conflict')
      ORDER BY created_at ASC
    `),
    recentBatches: db.prepare(`
      SELECT id, source_type, batch_type, original_filename, status, row_count,
        inserted_count, duplicate_count, conflict_count, failed_count,
        min_business_date, max_business_date, error_message, created_at, completed_at
      FROM reconciliation_batches WHERE source_type = ?
      ORDER BY created_at DESC LIMIT ?
    `),
    allSalesRecords: db.prepare(`
      SELECT id, batch_id, data_json
      FROM reconciliation_records
      WHERE source_type = 'sales'
      ORDER BY id ASC
    `),
    pendingRedemptionRecords: db.prepare(`
      SELECT r.id, r.bill_no, r.batch_id, r.data_json,
        p.process_status AS existing_process_status,
        p.real_deduction_amount AS existing_real_deduction_amount,
        p.wechat_paid AS existing_wechat_paid,
        p.points_paid AS existing_points_paid,
        p.processed_at AS existing_processed_at,
        p.created_at AS existing_created_at
      FROM reconciliation_records r
      LEFT JOIN reconciliation_processed_records p ON p.redemption_record_id = r.id
      WHERE r.source_type = 'redemption'
        AND (p.id IS NULL OR p.process_status != 'success')
      ORDER BY r.id ASC
    `),
    allRedemptionRecordsForProcessing: db.prepare(`
      SELECT r.id, r.bill_no, r.batch_id, r.data_json,
        p.process_status AS existing_process_status,
        p.real_deduction_amount AS existing_real_deduction_amount,
        p.wechat_paid AS existing_wechat_paid,
        p.points_paid AS existing_points_paid,
        p.processed_at AS existing_processed_at,
        p.created_at AS existing_created_at
      FROM reconciliation_records r
      LEFT JOIN reconciliation_processed_records p ON p.redemption_record_id = r.id
      WHERE r.source_type = 'redemption'
      ORDER BY r.id ASC
    `),
    upsertProcessedRecord: db.prepare(`
      INSERT INTO reconciliation_processed_records (
        redemption_record_id, bill_no, card_no, sales_record_id, sales_batch_id,
        redemption_batch_id, usage_count, real_deduction_amount, wechat_paid,
        points_paid, processed_data_json, match_status, process_status,
        error_reason, processed_at, created_at, updated_at
      ) VALUES (
        @redemption_record_id, @bill_no, @card_no, @sales_record_id, @sales_batch_id,
        @redemption_batch_id, @usage_count, @real_deduction_amount, @wechat_paid,
        @points_paid, @processed_data_json, @match_status, @process_status,
        @error_reason, @processed_at, @created_at, @updated_at
      )
      ON CONFLICT(redemption_record_id) DO UPDATE SET
        bill_no = excluded.bill_no,
        card_no = excluded.card_no,
        sales_record_id = excluded.sales_record_id,
        sales_batch_id = excluded.sales_batch_id,
        redemption_batch_id = excluded.redemption_batch_id,
        usage_count = excluded.usage_count,
        real_deduction_amount = excluded.real_deduction_amount,
        wechat_paid = excluded.wechat_paid,
        points_paid = excluded.points_paid,
        processed_data_json = excluded.processed_data_json,
        match_status = excluded.match_status,
        process_status = excluded.process_status,
        error_reason = excluded.error_reason,
        processed_at = excluded.processed_at,
        updated_at = excluded.updated_at
    `),
    processedCounts: db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN process_status = 'success' THEN 1 ELSE 0 END) AS success_count,
        SUM(CASE WHEN process_status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
        SUM(CASE WHEN process_status = 'failed' THEN 1 ELSE 0 END) AS failed_count,
        MAX(processed_at) AS last_processed_at
      FROM reconciliation_processed_records
    `),
    processedAnomalyCount: db.prepare(`
      SELECT COUNT(*) AS count
      FROM reconciliation_processed_records p
      WHERE p.process_status != 'success'
    `)
  };

  function getSetting(key, fallback = "") {
    return statements.getSetting.get(key)?.value ?? fallback;
  }

  function setSetting(key, value, timestamp = new Date().toISOString()) {
    statements.setSetting.run(key, String(value), timestamp);
  }

  function sourceSummary(sourceType) {
    assertSourceType(sourceType);
    const counts = statements.countRecords.get(sourceType);
    const latestRecordAt = statements.latestDateRecords
      .all(sourceType, sourceType)
      .map((row) => extractBusinessTime(safeJson(row.data_json, {}), sourceType) || row.business_date || "")
      .filter(Boolean)
      .sort()
      .at(-1) || "";
    return {
      sourceType,
      initialized: getSetting(`${sourceType}_initialized`) === "1",
      count: Number(counts?.count || 0),
      minDate: counts?.min_date || "",
      maxDate: counts?.max_date || "",
      cursorDate: getSetting(`${sourceType}_latest_date`, counts?.max_date || ""),
      latestRecordAt,
      headers: sourceHeaders(sourceType),
      batches: statements.recentBatches.all(sourceType, 10).map(normalizeBatch)
    };
  }

  function sourceHeaders(sourceType) {
    const headers = [];
    const seen = new Set();
    for (const row of statements.allHeaders.all(sourceType)) {
      for (const header of safeJson(row.headers_json, [])) {
        if (seen.has(header)) continue;
        seen.add(header);
        headers.push(header);
      }
    }
    return headers;
  }

  function processedSummary(latestRecordAt = "") {
    const counts = statements.processedCounts.get() || {};
    const redemptionCount = Number(statements.countRecords.get("redemption")?.count || 0);
    const successCount = Number(counts.success_count || 0);
    const pendingCount = Number(counts.pending_count || 0);
    const failedCount = Number(counts.failed_count || 0);
    const anomalyCount = Number(statements.processedAnomalyCount.get()?.count || 0);
    return {
      total: Number(counts.total || 0),
      redemptionCount,
      successCount,
      pendingCount,
      failedCount,
      anomalyCount,
      unprocessedCount: Math.max(0, redemptionCount - successCount),
      lastProcessedAt: counts.last_processed_at || "",
      latestRecordAt,
      headers: processedHeaders(sourceHeaders("redemption"))
    };
  }

  function status() {
    const sales = sourceSummary("sales");
    const redemption = sourceSummary("redemption");
    const initialized = sales.initialized && redemption.initialized;
    return {
      initialized,
      automationReady: initialized && Boolean(sales.cursorDate) && Boolean(redemption.cursorDate),
      initializationCompletedAt: getSetting("initialization_completed_at"),
      sales,
      redemption,
      processed: processedSummary(redemption.latestRecordAt),
      generatedAt: new Date().toISOString()
    };
  }

  async function importWorkbook({ sourceType, filename, buffer }) {
    assertSourceType(sourceType);
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw importError("没有收到可导入的 Excel 文件。", 400);
    }
    const extension = path.extname(filename || "").toLowerCase();
    if (![".xlsx", ".xlsm"].includes(extension)) {
      throw importError("当前支持 .xlsx 或 .xlsm 文件；请在源系统中导出为 Excel 工作簿。", 400);
    }

    const fileHash = sha256(buffer);
    const previousBatch = statements.duplicateFile.get(sourceType, fileHash);
    const occurrenceRuleKey = `redemption_occurrence_file_${fileHash}`;
    const occurrenceAwareFile = sourceType !== "redemption" || getSetting(occurrenceRuleKey) === "1";
    if (previousBatch && occurrenceAwareFile) {
      processPendingRecords();
      return {
        duplicateFile: true,
        message: "该原始文件已经成功导入，本次未重复写入。",
        batch: normalizeBatch(previousBatch),
        status: status()
      };
    }

    const parsed = await parseExcelWorkbook(buffer, sourceType);
    const timestamp = new Date().toISOString();
    const batchId = randomUUID();
    const initialized = getSetting(`${sourceType}_initialized`) === "1";
    const batchType = initialized ? "incremental" : "full";
    const safeName = sanitizeFilename(filename || `${sourceType}.xlsx`);
    const storedAbsolute = path.join(
      uploadRoot,
      sourceType,
      `${timestamp.slice(0, 10)}-${batchId}-${safeName}`
    );
    const storedRelative = path.relative(projectRoot, storedAbsolute);
    await mkdir(path.dirname(storedAbsolute), { recursive: true });
    await writeFile(storedAbsolute, buffer);

    statements.insertBatch.run({
      id: batchId,
      source_type: sourceType,
      batch_type: batchType,
      original_filename: safeName,
      stored_filename: storedRelative,
      file_hash: fileHash,
      sheet_name: parsed.sheetName,
      headers_json: JSON.stringify(parsed.headers),
      status: "importing",
      created_at: timestamp
    });

    if (parsed.duplicateBills.length > 0) {
      const details = { duplicateBills: parsed.duplicateBills.slice(0, 50) };
      statements.finishBatch.run({
        id: batchId,
        status: "validation_failed",
        row_count: parsed.rawRowCount,
        inserted_count: 0,
        duplicate_count: parsed.conflictingDuplicateCount,
        conflict_count: 0,
        failed_count: parsed.conflictingDuplicateCount,
        min_business_date: parsed.minDate,
        max_business_date: parsed.maxDate,
        error_message: `文件内同一业务记录存在不同内容：${parsed.duplicateBills.slice(0, 10).map((item) => item.cardNo ? `${item.billNo}/${item.cardNo}` : item.billNo).join("、")}`,
        completed_at: new Date().toISOString()
      });
      throw importError("文件内同一水单业务记录存在内容不一致，整批未导入。", 400, details);
    }

    const result = db.transaction(() => {
      let insertedCount = 0;
      let duplicateCount = parsed.identicalDuplicateCount;
      let conflictCount = 0;
      const importTime = new Date().toISOString();

      for (const row of parsed.rows) {
        const existing = statements.existingRecord.get(sourceType, row.businessKey);
        if (!existing) {
          statements.insertRecord.run(
            sourceType,
            row.billNo,
            row.businessKey,
            row.businessDate || null,
            row.dataJson,
            row.rowHash,
            batchId,
            row.sourceRow,
            importTime,
            importTime
          );
          insertedCount += 1;
          continue;
        }
        if (existing.row_hash === row.rowHash) {
          duplicateCount += 1;
          continue;
        }
        statements.insertConflict.run(
          sourceType,
          row.billNo,
          existing.id,
          batchId,
          row.dataJson,
          row.rowHash,
          row.sourceRow,
          importTime
        );
        conflictCount += 1;
      }

      const completedAt = new Date().toISOString();
      const batchStatus = conflictCount > 0 ? "partial_conflict" : "success";
      statements.finishBatch.run({
        id: batchId,
        status: batchStatus,
        row_count: parsed.rawRowCount,
        inserted_count: insertedCount,
        duplicate_count: duplicateCount,
        conflict_count: conflictCount,
        failed_count: 0,
        min_business_date: parsed.minDate,
        max_business_date: parsed.maxDate,
        error_message: conflictCount > 0 ? `${conflictCount} 条水单号与历史内容不一致，已进入冲突记录。` : null,
        completed_at: completedAt
      });

      if (!initialized && conflictCount === 0) {
        setSetting(`${sourceType}_initialized`, "1", completedAt);
      }
      const summaryAfter = statements.countRecords.get(sourceType);
      if (summaryAfter?.max_date) {
        setSetting(`${sourceType}_latest_date`, summaryAfter.max_date, completedAt);
      }
      if (
        getSetting("sales_initialized") === "1" &&
        getSetting("redemption_initialized") === "1" &&
        !getSetting("initialization_completed_at")
      ) {
        setSetting("initialization_completed_at", completedAt, completedAt);
      }
      if (sourceType === "redemption") {
        setSetting(occurrenceRuleKey, "1", completedAt);
      }

      return {
        duplicateFile: false,
        batch: normalizeBatch({
          id: batchId,
          source_type: sourceType,
          batch_type: batchType,
          original_filename: safeName,
          status: batchStatus,
          row_count: parsed.rawRowCount,
          inserted_count: insertedCount,
          duplicate_count: duplicateCount,
          conflict_count: conflictCount,
          failed_count: 0,
          min_business_date: parsed.minDate,
          max_business_date: parsed.maxDate,
          created_at: timestamp,
          completed_at: completedAt
        })
      };
    })();

    const processing = processPendingRecords();
    return {
      ...result,
      message: result.batch.conflictCount
        ? "文件已导入，部分水单号与历史数据冲突，未自动覆盖。"
        : sourceType === "redemption" && parsed.repeatedRowCount > 0
          ? `文件导入成功，${parsed.repeatedRowCount} 条同单多次核销明细已逐条保留并按正常业务处理。`
        : parsed.identicalDuplicateCount > 0
          ? `文件导入成功，已自动合并 ${parsed.identicalDuplicateCount} 条内容完全相同的重复水单。`
          : "文件导入成功。",
      processing,
      status: status()
    };
  }

  function processPendingRecords({ reprocessSuccess = false } = {}) {
    const salesByCard = new Map();
    for (const row of statements.allSalesRecords.all()) {
      const data = safeJson(row.data_json, {});
      const cardNo = extractCardNumber(data);
      if (!cardNo) continue;
      const matches = salesByCard.get(cardNo) || [];
      matches.push({ id: row.id, batchId: row.batch_id, data });
      salesByCard.set(cardNo, matches);
    }

    const pendingRows = reprocessSuccess
      ? statements.allRedemptionRecordsForProcessing.all()
      : statements.pendingRedemptionRecords.all();
    const now = new Date().toISOString();
    let successCount = 0;
    let pendingCount = 0;
    let failedCount = 0;
    let correctedCount = 0;

    const run = db.transaction(() => {
      for (const redemption of pendingRows) {
        const redemptionData = safeJson(redemption.data_json, {});
        const cardNo = extractCardNumber(redemptionData);
        const existingSuccess = redemption.existing_process_status === "success";
        const base = {
          redemption_record_id: redemption.id,
          bill_no: redemption.bill_no,
          card_no: cardNo || null,
          sales_record_id: null,
          sales_batch_id: null,
          redemption_batch_id: redemption.batch_id,
          usage_count: null,
          real_deduction_amount: null,
          wechat_paid: null,
          points_paid: null,
          processed_data_json: JSON.stringify(buildProcessedData(redemptionData, {})),
          match_status: "unmatched",
          process_status: "pending",
          error_reason: null,
          processed_at: null,
          created_at: redemption.existing_created_at || now,
          updated_at: now
        };

        if (!cardNo) {
          if (existingSuccess) continue;
          statements.upsertProcessedRecord.run({
            ...base,
            process_status: "failed",
            error_reason: "核销原表没有识别到套餐卡号。"
          });
          failedCount += 1;
          continue;
        }

        const salesMatches = salesByCard.get(cardNo) || [];
        if (salesMatches.length === 0) {
          if (existingSuccess) continue;
          statements.upsertProcessedRecord.run({
            ...base,
            error_reason: "暂未找到相同套餐卡号的销售订单。"
          });
          pendingCount += 1;
          continue;
        }
        if (salesMatches.length > 1) {
          if (existingSuccess) continue;
          statements.upsertProcessedRecord.run({
            ...base,
            match_status: "ambiguous",
            process_status: "failed",
            error_reason: `套餐卡号匹配到 ${salesMatches.length} 条销售订单，未自动选取。`
          });
          failedCount += 1;
          continue;
        }

        const sale = salesMatches[0];
        const payment = calculatePerRedemptionPayment(sale.data, redemptionData);
        if (!payment.ok) {
          if (existingSuccess) continue;
          statements.upsertProcessedRecord.run({
            ...base,
            sales_record_id: sale.id,
            sales_batch_id: sale.batchId,
            match_status: "matched",
            process_status: "failed",
            error_reason: payment.error
          });
          failedCount += 1;
          continue;
        }

        if (
          existingSuccess
          && sameMoney(redemption.existing_real_deduction_amount, payment.realDeductionAmount)
          && sameMoney(redemption.existing_wechat_paid, payment.wechatPaid)
          && sameMoney(redemption.existing_points_paid, payment.pointsPaid)
        ) {
          continue;
        }

        const processedData = buildProcessedData(redemptionData, {
          "真实抵扣金额": payment.realDeductionAmount,
          "微信付": payment.wechatPaid,
          "积分付": payment.pointsPaid
        });
        statements.upsertProcessedRecord.run({
          ...base,
          sales_record_id: sale.id,
          sales_batch_id: sale.batchId,
          usage_count: payment.usageCount,
          real_deduction_amount: payment.realDeductionAmount,
          wechat_paid: payment.wechatPaid,
          points_paid: payment.pointsPaid,
          processed_data_json: JSON.stringify(processedData),
          match_status: "matched",
          process_status: "success",
          error_reason: null,
          processed_at: existingSuccess ? redemption.existing_processed_at || now : now
        });
        if (existingSuccess) correctedCount += 1;
        else successCount += 1;
      }
    });
    run();
    refreshProcessedAnomalies();
    return {
      attemptedCount: pendingRows.length,
      successCount,
      pendingCount,
      failedCount,
      correctedCount
    };
  }

  function refreshProcessedAnomalies() {
    const rows = db.prepare(`
      SELECT p.id, p.process_status, p.error_reason, p.real_deduction_amount,
        p.wechat_paid, p.points_paid, r.data_json
      FROM reconciliation_processed_records p
      JOIN reconciliation_records r ON r.id = p.redemption_record_id
    `).all();
    const update = db.prepare(`
      UPDATE reconciliation_processed_records
      SET processed_data_json = ?, updated_at = ?
      WHERE id = ?
    `);
    const updatedAt = new Date().toISOString();
    const run = db.transaction(() => {
      for (const row of rows) {
        const reasons = [];
        if (row.process_status !== "success") {
          reasons.push(row.error_reason || "处理异常");
        }
        const data = buildProcessedData(safeJson(row.data_json, {}), {
          "真实抵扣金额": row.real_deduction_amount ?? "",
          "微信付": row.wechat_paid ?? "",
          "积分付": row.points_paid ?? "",
          "异常": reasons.join("；")
        });
        update.run(JSON.stringify(data), updatedAt, row.id);
      }
    });
    run();
  }

  function listRecords({
    sourceType,
    page = 1,
    pageSize = 20,
    query = "",
    billNo = "",
    cardNo = "",
    beginDate = "",
    endDate = ""
  }) {
    assertSourceType(sourceType);
    const safePageSize = Math.max(1, Math.min(Number(pageSize) || 20, 100));
    const safePage = Math.max(1, Number(page) || 1);
    const keyword = String(query || "").trim();
    const billNumber = String(billNo || "").trim();
    const cardNumber = String(cardNo || "").trim();
    const dateRange = normalizeFilterDateRange(beginDate, endDate);
    const filters = [];
    if (keyword) filters.push("(bill_no LIKE @keyword OR data_json LIKE @keyword)");
    if (billNumber) filters.push("bill_no LIKE @billNo");
    if (cardNumber) filters.push("data_json LIKE @cardNo");
    if (dateRange.beginDate) filters.push("business_date >= @beginDate");
    if (dateRange.endDate) filters.push("business_date <= @endDate");
    const where = filters.length ? `AND ${filters.join(" AND ")}` : "";
    const params = {
      sourceType,
      keyword: `%${keyword}%`,
      billNo: `%${billNumber}%`,
      cardNo: `%${cardNumber}%`,
      beginDate: dateRange.beginDate,
      endDate: dateRange.endDate,
      limit: safePageSize,
      offset: (safePage - 1) * safePageSize
    };
    const total = db.prepare(`
      SELECT COUNT(*) AS count FROM reconciliation_records
      WHERE source_type = @sourceType ${where}
    `).get(params).count;
    const rows = db.prepare(`
      SELECT id, bill_no, business_date, data_json, batch_id, source_row, created_at
      FROM reconciliation_records
      WHERE source_type = @sourceType ${where}
      ORDER BY COALESCE(business_date, '') DESC, id DESC
      LIMIT @limit OFFSET @offset
    `).all(params).map((row) => {
      const sourceData = safeJson(row.data_json, {});
      return {
        id: row.id,
        billNo: row.bill_no,
        businessDate: row.business_date || "",
        data: buildPackageDisplayData(sourceData),
        batchId: row.batch_id,
        sourceRow: row.source_row,
        importedAt: row.created_at
      };
    });
    const sourceHeaderList = sourceSummary(sourceType).headers;
    const headers = packageDisplayHeaders(sourceHeaderList);
    return {
      sourceType,
      page: safePage,
      pageSize: safePageSize,
      total: Number(total || 0),
      totalPages: Math.max(1, Math.ceil(Number(total || 0) / safePageSize)),
      query: keyword,
      filters: { ...dateRange, billNo: billNumber, cardNo: cardNumber },
      headers,
      rows
    };
  }

  function processedRecordFilter({
    query = "",
    billNo = "",
    cardNo = "",
    beginDate = "",
    endDate = "",
    status: requestedStatus = "all"
  } = {}) {
    const keyword = String(query || "").trim();
    const billNumber = String(billNo || "").trim();
    const cardNumber = String(cardNo || "").trim();
    const dateRange = normalizeFilterDateRange(beginDate, endDate);
    const recordStatus = ["anomaly", "normal"].includes(requestedStatus) ? requestedStatus : "all";
    const anomalyCondition = "COALESCE(p.process_status, 'pending') != 'success'";
    const filters = [];
    if (keyword) {
      filters.push("(r.bill_no LIKE @keyword OR r.data_json LIKE @keyword OR COALESCE(p.card_no, '') LIKE @keyword OR COALESCE(p.error_reason, '') LIKE @keyword)");
    }
    if (billNumber) filters.push("r.bill_no LIKE @billNo");
    if (cardNumber) filters.push("COALESCE(p.card_no, '') LIKE @cardNo");
    if (dateRange.beginDate) filters.push("r.business_date >= @beginDate");
    if (dateRange.endDate) filters.push("r.business_date <= @endDate");
    if (recordStatus === "anomaly") filters.push(anomalyCondition);
    if (recordStatus === "normal") filters.push(`NOT ${anomalyCondition}`);
    return {
      where: filters.length ? `AND ${filters.join(" AND ")}` : "",
      params: {
        keyword: `%${keyword}%`,
        billNo: `%${billNumber}%`,
        cardNo: `%${cardNumber}%`,
        beginDate: dateRange.beginDate,
        endDate: dateRange.endDate
      },
      query: keyword,
      filters: { ...dateRange, billNo: billNumber, cardNo: cardNumber, status: recordStatus }
    };
  }

  function listProcessedRecords({
    page = 1,
    pageSize = 20,
    query = "",
    billNo = "",
    cardNo = "",
    beginDate = "",
    endDate = "",
    status: requestedStatus = "all"
  } = {}) {
    const safePageSize = Math.max(1, Math.min(Number(pageSize) || 20, 100));
    const safePage = Math.max(1, Number(page) || 1);
    const selection = processedRecordFilter({
      query,
      billNo,
      cardNo,
      beginDate,
      endDate,
      status: requestedStatus
    });
    const params = {
      ...selection.params,
      limit: safePageSize,
      offset: (safePage - 1) * safePageSize
    };
    const total = db.prepare(`
      SELECT COUNT(*) AS count
      FROM reconciliation_records r
      LEFT JOIN reconciliation_processed_records p ON p.redemption_record_id = r.id
      WHERE r.source_type = 'redemption' ${selection.where}
    `).get(params).count;
    const rows = db.prepare(`
      SELECT r.id, r.bill_no, r.business_date, r.data_json, r.batch_id,
        p.processed_data_json, p.card_no, p.usage_count, p.match_status,
        p.process_status, p.error_reason, p.processed_at
      FROM reconciliation_records r
      LEFT JOIN reconciliation_processed_records p ON p.redemption_record_id = r.id
      WHERE r.source_type = 'redemption' ${selection.where}
      ORDER BY COALESCE(r.business_date, '') DESC, r.id DESC
      LIMIT @limit OFFSET @offset
    `).all(params).map((row) => ({
      id: row.id,
      billNo: row.bill_no,
      businessDate: row.business_date || "",
      data: row.processed_data_json
        ? safeJson(row.processed_data_json, {})
        : buildProcessedData(safeJson(row.data_json, {}), {}),
      cardNo: row.card_no || "",
      usageCount: row.usage_count || null,
      matchStatus: row.match_status || "unmatched",
      processStatus: row.process_status || "pending",
      errorReason: row.error_reason || "等待处理",
      processedAt: row.processed_at || "",
      batchId: row.batch_id
    }));
    return {
      sourceType: "processed",
      page: safePage,
      pageSize: safePageSize,
      total: Number(total || 0),
      totalPages: Math.max(1, Math.ceil(Number(total || 0) / safePageSize)),
      query: selection.query,
      filters: selection.filters,
      headers: processedHeaders(sourceHeaders("redemption")),
      rows
    };
  }

  async function exportProcessedWorkbook(options = {}) {
    const selection = processedRecordFilter(options);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "恒奕美源团购核销";
    workbook.created = new Date();
    const worksheet = workbook.addWorksheet("处理后的核销表", {
      views: [{ state: "frozen", ySplit: 1 }]
    });
    const headers = processedHeaders(sourceHeaders("redemption"));
    worksheet.addRow(headers);
    const rows = db.prepare(`
      SELECT r.data_json, p.processed_data_json
      FROM reconciliation_records r
      LEFT JOIN reconciliation_processed_records p ON p.redemption_record_id = r.id
      WHERE r.source_type = 'redemption' ${selection.where}
      ORDER BY COALESCE(r.business_date, '') DESC, r.id DESC
    `).all(selection.params);
    for (const row of rows) {
      const data = row.processed_data_json
        ? safeJson(row.processed_data_json, {})
        : buildProcessedData(safeJson(row.data_json, {}), {});
      worksheet.addRow(headers.map((header) => data[header] ?? ""));
    }
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF126B56" } };
    worksheet.getRow(1).alignment = { vertical: "middle", horizontal: "center" };
    worksheet.getRow(1).height = 24;
    for (let index = 1; index <= headers.length; index += 1) {
      const header = headers[index - 1];
      const column = worksheet.getColumn(index);
      column.width = Math.min(32, Math.max(12, String(header).length * 2 + 4));
      if (PROCESSED_AMOUNT_HEADERS.includes(header)) column.numFmt = "0.00";
    }
    worksheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(1, headers.length) } };
    const buffer = await workbook.xlsx.writeBuffer();
    const date = new Date().toISOString().slice(0, 10);
    return {
      buffer: Buffer.from(buffer),
      filename: `处理后的核销表-查询结果-${date}.xlsx`,
      rowCount: rows.length,
      filters: selection.filters
    };
  }

  const currentFormulaVersion = getSetting("processed_payment_formula_version");
  processPendingRecords({
    reprocessSuccess: currentFormulaVersion !== PAYMENT_FORMULA_VERSION
  });
  if (currentFormulaVersion !== PAYMENT_FORMULA_VERSION) {
    setSetting("processed_payment_formula_version", PAYMENT_FORMULA_VERSION);
  }

  return {
    close: () => db.close(),
    databasePath,
    importWorkbook,
    listRecords,
    listProcessedRecords,
    exportProcessedWorkbook,
    processPendingRecords,
    status
  };
}

function ensureRecordBusinessKeySchema(db) {
  const columns = db.prepare("PRAGMA table_info(reconciliation_records)").all();
  if (columns.some((column) => column.name === "business_key")) return;

  db.pragma("foreign_keys = OFF");
  try {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE reconciliation_records_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT NOT NULL CHECK (source_type IN ('sales', 'redemption')),
        bill_no TEXT NOT NULL,
        business_key TEXT NOT NULL,
        business_date TEXT,
        data_json TEXT NOT NULL,
        row_hash TEXT NOT NULL,
        batch_id TEXT NOT NULL REFERENCES reconciliation_batches(id),
        source_row INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(source_type, business_key)
      );
    `);
    const existingRows = db.prepare(`
      SELECT id, source_type, bill_no, business_date, data_json, row_hash,
        batch_id, source_row, created_at, updated_at
      FROM reconciliation_records
      ORDER BY id ASC
    `).all();
    const insert = db.prepare(`
      INSERT INTO reconciliation_records_new (
        id, source_type, bill_no, business_key, business_date, data_json,
        row_hash, batch_id, source_row, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const row of existingRows) {
      const data = safeJson(row.data_json, {});
      const cardNo = extractCardNumber(data);
      insert.run(
        row.id,
        row.source_type,
        row.bill_no,
        recordBusinessKey(row.source_type, row.bill_no, cardNo, row.row_hash),
        row.business_date,
        row.data_json,
        row.row_hash,
        row.batch_id,
        row.source_row,
        row.created_at,
        row.updated_at
      );
    }
    db.exec(`
      DROP TABLE reconciliation_records;
      ALTER TABLE reconciliation_records_new RENAME TO reconciliation_records;
      CREATE INDEX reconciliation_records_source_date_idx
        ON reconciliation_records(source_type, business_date DESC, id DESC);
      CREATE INDEX reconciliation_records_source_bill_idx
        ON reconciliation_records(source_type, bill_no);
      COMMIT;
    `);
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // The transaction may already have been rolled back by SQLite.
    }
    throw error;
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

function recordBusinessKey(sourceType, billNo, cardNo, rowHash, occurrence = 1, businessTime = "") {
  if (sourceType === "redemption") return `${billNo}\u001FROW:${rowHash}\u001FOCC:${occurrence}`;
  const normalizedBusinessTime = cleanCellText(businessTime);
  return cardNo
    ? `${billNo}\u001FTIME:${normalizedBusinessTime || "MISSING"}\u001F${cardNo}`
    : `${billNo}\u001FROW:${rowHash}`;
}

function normalizeStoredBusinessKeys(db) {
  const rows = db.prepare(`
    SELECT id, source_type, bill_no, data_json, row_hash, business_key
    FROM reconciliation_records
    ORDER BY id ASC
  `).all();
  const update = db.prepare("UPDATE reconciliation_records SET business_key = ? WHERE id = ?");
  const redemptionOccurrences = new Map();
  const run = db.transaction(() => {
    for (const row of rows) {
      const data = safeJson(row.data_json, {});
      const fingerprint = `${row.bill_no}\u001F${row.row_hash}`;
      const occurrence = row.source_type === "redemption"
        ? (redemptionOccurrences.get(fingerprint) || 0) + 1
        : 1;
      if (row.source_type === "redemption") {
        redemptionOccurrences.set(fingerprint, occurrence);
      }
      const desired = recordBusinessKey(
        row.source_type,
        row.bill_no,
        extractCardNumber(data),
        row.row_hash,
        occurrence,
        extractBusinessTime(data, row.source_type)
      );
      if (desired !== row.business_key) update.run(desired, row.id);
    }
  });
  run();
}

function processedHeaders(baseHeaders) {
  const headers = packageDisplayHeaders(baseHeaders)
    .filter((header) => !PROCESSED_EXTRA_HEADERS.includes(header));
  const postAnomalyHeaders = PROCESSED_POST_ANOMALY_HEADERS
    .map((expectedHeader) => headers.find(
      (header) => normalizeHeader(header) === normalizeHeader(expectedHeader)
    ))
    .filter(Boolean);
  const mainHeaders = headers.filter((header) => !postAnomalyHeaders.includes(header));
  const projectIndex = mainHeaders.findIndex(isRedemptionProjectHeader);
  if (projectIndex >= 0 && !mainHeaders.includes(PROCESSED_REDEMPTION_COUNT_HEADER)) {
    mainHeaders.splice(projectIndex + 1, 0, PROCESSED_REDEMPTION_COUNT_HEADER);
  }
  const salesEmployeeIndex = mainHeaders.findIndex(
    (header) => normalizeHeader(header) === normalizeHeader("销售员工")
  );
  const deductionIndex = mainHeaders.findIndex((header) => normalizeHeader(header).includes(normalizeHeader("抵扣金额")));
  const insertAt = salesEmployeeIndex >= 0
    ? salesEmployeeIndex
    : deductionIndex >= 0 ? deductionIndex + 1 : mainHeaders.length;
  return [
    ...mainHeaders.slice(0, insertAt),
    ...PROCESSED_AMOUNT_HEADERS,
    ...mainHeaders.slice(insertAt),
    "异常",
    ...postAnomalyHeaders
  ];
}

function packageDisplayHeaders(baseHeaders) {
  const sourceHeaders = baseHeaders || [];
  const packageIndex = sourceHeaders.findIndex(isProcessedPackageSourceHeader);
  const headers = sourceHeaders.filter((header) => !isProcessedPackageSourceHeader(header));
  if (packageIndex >= 0) {
    const insertAt = sourceHeaders
      .slice(0, packageIndex)
      .filter((header) => !isProcessedPackageSourceHeader(header)).length;
    headers.splice(
      insertAt,
      0,
      PROCESSED_PACKAGE_NAME_HEADER,
      PROCESSED_CARD_NUMBER_HEADER
    );
  }
  return headers;
}

function buildPackageDisplayData(sourceData) {
  const source = sourceData && typeof sourceData === "object" ? sourceData : {};
  const result = {};
  const packageName = extractPackageName(source);
  const cardNo = extractCardNumber(source);
  let packageInserted = false;
  for (const [header, value] of Object.entries(source)) {
    if (isProcessedPackageSourceHeader(header)) {
      if (!packageInserted) {
        result[PROCESSED_PACKAGE_NAME_HEADER] = packageName;
        result[PROCESSED_CARD_NUMBER_HEADER] = cardNo;
        packageInserted = true;
      }
      continue;
    }
    result[header] = value;
  }
  if (!packageInserted && (packageName || cardNo)) {
    result[PROCESSED_PACKAGE_NAME_HEADER] = packageName;
    result[PROCESSED_CARD_NUMBER_HEADER] = cardNo;
  }
  return result;
}

function buildProcessedData(redemptionData, computed) {
  const source = buildPackageDisplayData(redemptionData);
  const result = {};
  let amountInserted = false;
  for (const [header, value] of Object.entries(source)) {
    if (PROCESSED_EXTRA_HEADERS.includes(header)) continue;
    if (isRedemptionProjectHeader(header)) {
      const project = splitRedemptionProject(value);
      result[header] = project.name;
      result[PROCESSED_REDEMPTION_COUNT_HEADER] = project.count;
    } else {
      result[header] = value;
    }
    if (!amountInserted && normalizeHeader(header).includes(normalizeHeader("抵扣金额"))) {
      for (const extraHeader of PROCESSED_EXTRA_HEADERS) {
        result[extraHeader] = computed[extraHeader] ?? "";
      }
      amountInserted = true;
    }
  }
  if (!amountInserted) {
    for (const extraHeader of PROCESSED_EXTRA_HEADERS) {
      result[extraHeader] = computed[extraHeader] ?? "";
    }
  }
  return result;
}

function isProcessedPackageSourceHeader(header) {
  const normalized = normalizeHeader(header);
  return [
    ...PACKAGE_INFO_HEADERS,
    ...FIELD_HEADERS.packageName,
    ...FIELD_HEADERS.cardNumber
  ].some((candidate) => normalized === normalizeHeader(candidate));
}

function calculatePerRedemptionPayment(salesData, redemptionData = {}) {
  const wechatKey = fieldKey(salesData, FIELD_HEADERS.wechatPaid);
  const pointsKey = fieldKey(salesData, FIELD_HEADERS.pointsPaid);
  if (!wechatKey && !pointsKey) {
    return { ok: false, error: "销售原表没有识别到微信支付或积分支付金额列。" };
  }
  const wechatTotal = parseMoney(wechatKey ? salesData[wechatKey] : "");
  const pointsTotal = parseMoney(pointsKey ? salesData[pointsKey] : "");
  if (!Number.isFinite(wechatTotal) || !Number.isFinite(pointsTotal)) {
    return { ok: false, error: "销售订单的微信支付或积分支付金额不是有效数字。" };
  }
  const packageName = fieldValue(salesData, FIELD_HEADERS.packageName);
  const packagePrice = parseMoney(fieldValue(salesData, FIELD_HEADERS.packagePrice));
  const usageCount = packageUsageCount(packageName, packagePrice);
  const redemptionCount = parseRedemptionCount(redemptionData);
  const unitRealDeductionAmount = roundMoney((wechatTotal + pointsTotal) / usageCount);
  const unitWechatPaid = roundMoney(wechatTotal / usageCount);
  const unitPointsPaid = roundMoney(pointsTotal / usageCount);
  return {
    ok: true,
    usageCount,
    redemptionCount,
    realDeductionAmount: roundMoney(unitRealDeductionAmount * redemptionCount),
    wechatPaid: roundMoney(unitWechatPaid * redemptionCount),
    pointsPaid: roundMoney(unitPointsPaid * redemptionCount)
  };
}

function parseRedemptionCount(data) {
  return splitRedemptionProject(fieldValue(data, REDEMPTION_PROJECT_HEADERS)).count;
}

function splitRedemptionProject(value) {
  const project = cleanCellText(value);
  const match = project.match(/^(.*?)\s*\*(\d+)\s*$/);
  if (!match) return { name: project, count: 1 };
  const count = Number(match[2]);
  if (!Number.isInteger(count) || count <= 0) return { name: project, count: 1 };
  return { name: cleanCellText(match[1]), count };
}

function isRedemptionProjectHeader(header) {
  const normalized = normalizeHeader(header);
  return REDEMPTION_PROJECT_HEADERS.some((candidate) => normalized === normalizeHeader(candidate));
}

function sameMoney(left, right) {
  if (left == null && right == null) return true;
  if (!Number.isFinite(Number(left)) || !Number.isFinite(Number(right))) return false;
  return roundMoney(left) === roundMoney(right);
}

function packageUsageCount(packageName, packagePrice) {
  if (Number.isFinite(packagePrice)) {
    if (Math.abs(packagePrice - 980) < 0.01) return 10;
    if (Math.abs(packagePrice - 399) < 0.01) return 2;
  }
  const name = cleanCellText(packageName).replace(/\s+/g, "");
  if (/980|十次|10次/.test(name)) return 10;
  if (/399|两次|二次|2次/.test(name)) return 2;
  return 1;
}

function fieldValue(data, candidates) {
  const key = fieldKey(data, candidates);
  return key ? data[key] : "";
}

function fieldKey(data, candidates) {
  const keys = Object.keys(data || {});
  for (const candidate of candidates) {
    const exact = keys.find((key) => normalizeHeader(key) === normalizeHeader(candidate));
    if (exact) return exact;
  }
  for (const candidate of candidates) {
    const normalizedCandidate = normalizeHeader(candidate);
    const partial = keys.find((key) => {
      const normalizedKey = normalizeHeader(key);
      return normalizedKey.includes(normalizedCandidate) || normalizedCandidate.includes(normalizedKey);
    });
    if (partial) return partial;
  }
  return "";
}

function normalizeCardNumber(value) {
  return cleanCellText(value).replace(/\s+/g, "");
}

function extractCardNumber(data) {
  const direct = normalizeCardNumber(fieldValue(data, FIELD_HEADERS.cardNumber));
  if (direct) return direct;
  const packageInfo = cleanCellText(fieldValue(data, PACKAGE_INFO_HEADERS));
  if (!packageInfo) return "";
  const labeled = packageInfo.match(/(?:疗程卡号|套餐卡号|卡号)\s*[：:]\s*([A-Za-z0-9_-]{6,})/i);
  if (labeled) return normalizeCardNumber(labeled[1]);
  const segments = packageInfo
    .split(/[|｜\r\n]+/)
    .map((item) => normalizeCardNumber(item))
    .filter(Boolean);
  const standalone = segments.find((item) => /^[A-Za-z0-9_-]{6,}$/.test(item));
  if (standalone) return standalone;
  const embedded = packageInfo.match(/[A-Za-z0-9_-]{12,}/);
  return embedded ? normalizeCardNumber(embedded[0]) : "";
}

function extractBusinessTime(data, sourceType) {
  return cleanCellText(fieldValue(data, DATE_HEADERS[sourceType] || []));
}

function extractPackageName(data) {
  const direct = exactFieldValue(data, FIELD_HEADERS.packageName);
  if (direct) return cleanCellText(direct);

  const packageInfo = cleanCellText(fieldValue(data, PACKAGE_INFO_HEADERS));
  if (!packageInfo) return "";
  const labeled = packageInfo.match(/(?:疗程卡名称|套餐名称|套餐名|卡项名称|卡项|商品名称|项目名称|套餐)\s*[：:]\s*([^|｜\r\n]+)/);
  if (labeled) return cleanCellText(labeled[1]);

  const cardNo = extractCardNumber(data).toUpperCase();
  const parts = packageInfo
    .split(/[|｜\r\n]+/)
    .map((item) => cleanCellText(item))
    .filter(Boolean)
    .filter((item) => {
      if (/^(?:疗程卡号|套餐卡号|卡号)\s*[：:]/.test(item)) return false;
      return !cardNo || normalizeCardNumber(item).toUpperCase() !== cardNo;
    })
    .map((item) => item.replace(/^(?:疗程卡名称|套餐名称|套餐名|卡项名称|卡项|商品名称|项目名称|套餐)\s*[：:]\s*/, ""))
    .filter(Boolean);
  if (parts.length > 0) return parts.join(" / ");

  const withoutCard = cardNo
    ? packageInfo.replace(new RegExp(cardNo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), "")
    : packageInfo;
  return cleanCellText(withoutCard.replace(/^[|｜\s]+|[|｜\s]+$/g, ""));
}

function exactFieldValue(data, candidates) {
  const keys = Object.keys(data || {});
  for (const candidate of candidates) {
    const key = keys.find((item) => normalizeHeader(item) === normalizeHeader(candidate));
    if (key) return data[key];
  }
  return "";
}

function parseMoney(value) {
  const text = cleanCellText(value);
  if (!text) return 0;
  const match = text.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return Number.NaN;
  const amount = Number(match[0]);
  return Number.isFinite(amount) ? amount : Number.NaN;
}

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

async function parseExcelWorkbook(buffer, sourceType) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch (error) {
    throw importError(`Excel 文件无法读取：${error.message || error}`, 400);
  }
  const worksheet = workbook.worksheets.find((sheet) => sheet.actualRowCount > 0);
  if (!worksheet) throw importError("Excel 中没有可导入的工作表数据。", 400);

  const headerInfo = findHeaderRow(worksheet);
  if (!headerInfo) {
    throw importError("没有识别到“水单号”列，请确认上传的是正确的销售水单或核销明细。", 400);
  }
  const { headerRowNumber, headers, billNumberIndex } = headerInfo;
  const businessDateIndex = findBusinessDateIndex(headers, sourceType);
  const rows = [];
  const billRows = new Map();
  const redemptionOccurrences = new Map();
  let rawRowCount = 0;
  let identicalDuplicateCount = 0;
  let repeatedRowCount = 0;

  for (let rowNumber = headerRowNumber + 1; rowNumber <= worksheet.actualRowCount; rowNumber += 1) {
    const excelRow = worksheet.getRow(rowNumber);
    const values = headers.map((header, index) => cellDisplayValue(excelRow.getCell(index + 1)));
    if (values.every((value) => value === "")) continue;
    rawRowCount += 1;
    const billNo = normalizeBillNumber(values[billNumberIndex]);
    if (!billNo) {
      throw importError(`第 ${rowNumber} 行水单号为空，整批未导入。`, 400, { sourceRow: rowNumber });
    }
    const data = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    const dataJson = stableRowJson(headers, data);
    const rowHash = sha256(dataJson);
    const cardNo = extractCardNumber(data);
    const redemptionFingerprint = `${billNo}\u001F${rowHash}`;
    const occurrence = sourceType === "redemption"
      ? (redemptionOccurrences.get(redemptionFingerprint) || 0) + 1
      : 1;
    if (sourceType === "redemption") {
      redemptionOccurrences.set(redemptionFingerprint, occurrence);
      if (occurrence > 1) repeatedRowCount += 1;
    }
    const businessDate = businessDateIndex >= 0
      ? normalizeDate(excelRow.getCell(businessDateIndex + 1).value, values[businessDateIndex])
      : "";
    const businessTime = extractBusinessTime(data, sourceType);
    const businessKey = recordBusinessKey(
      sourceType,
      billNo,
      cardNo,
      rowHash,
      occurrence,
      businessTime
    );
    const parsedRow = {
      billNo,
      cardNo,
      businessKey,
      businessDate,
      dataJson,
      rowHash,
      sourceRow: rowNumber
    };
    const previous = billRows.get(businessKey);
    if (previous) {
      previous.sourceRows.push(rowNumber);
      if (previous.rowHash === parsedRow.rowHash) {
        identicalDuplicateCount += 1;
      } else {
        previous.hasConflict = true;
      }
      continue;
    }
    rows.push(parsedRow);
    billRows.set(businessKey, {
      billNo,
      cardNo,
      rowHash: parsedRow.rowHash,
      sourceRows: [rowNumber],
      hasConflict: false
    });
  }
  if (rows.length === 0) throw importError("Excel 表头下没有可导入的数据。", 400);
  const duplicateBills = [...billRows.entries()]
    .filter(([, entry]) => entry.hasConflict)
    .map(([, entry]) => ({
      billNo: entry.billNo,
      cardNo: entry.cardNo,
      sourceRows: entry.sourceRows
    }));
  const conflictingDuplicateCount = duplicateBills.reduce(
    (total, item) => total + Math.max(1, item.sourceRows.length - 1),
    0
  );
  const dates = rows.map((row) => row.businessDate).filter(Boolean).sort();
  return {
    sheetName: worksheet.name,
    headers,
    rows,
    rawRowCount,
    identicalDuplicateCount,
    repeatedRowCount,
    conflictingDuplicateCount,
    duplicateBills,
    minDate: dates[0] || "",
    maxDate: dates.at(-1) || ""
  };
}

function findHeaderRow(worksheet) {
  const maxRows = Math.min(worksheet.actualRowCount, 30);
  for (let rowNumber = 1; rowNumber <= maxRows; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    const rawHeaders = [];
    for (let column = 1; column <= Math.max(row.cellCount, worksheet.actualColumnCount); column += 1) {
      rawHeaders.push(cleanCellText(row.getCell(column).text));
    }
    const billNumberIndex = rawHeaders.findIndex((header) => isBillNumberHeader(header));
    if (billNumberIndex < 0) continue;
    const headers = uniqueHeaders(rawHeaders);
    return { headerRowNumber: rowNumber, headers, billNumberIndex };
  }
  return null;
}

function uniqueHeaders(headers) {
  const used = new Map();
  return headers.map((header, index) => {
    const base = header || `未命名列${index + 1}`;
    const count = (used.get(base) || 0) + 1;
    used.set(base, count);
    return count === 1 ? base : `${base}（${count}）`;
  });
}

function isBillNumberHeader(value) {
  const normalized = normalizeHeader(value);
  return BILL_NUMBER_HEADERS.some((header) => normalized === normalizeHeader(header) || normalized.includes(normalizeHeader(header)));
}

function findBusinessDateIndex(headers, sourceType) {
  const candidates = DATE_HEADERS[sourceType] || [];
  for (const candidate of candidates) {
    const index = headers.findIndex((header) => normalizeHeader(header) === normalizeHeader(candidate));
    if (index >= 0) return index;
  }
  return headers.findIndex((header) => /时间|日期/.test(header));
}

function cellDisplayValue(cell) {
  if (cell == null) return "";
  const value = cell.value;
  if (value == null) return "";
  if (value instanceof Date) return formatDate(value, true);
  if (typeof value === "object") {
    if ("result" in value && value.result instanceof Date) return formatDate(value.result, true);
    if ("result" in value && value.result != null) return cleanCellText(value.result);
    if ("text" in value && value.text != null) return cleanCellText(value.text);
    if (Array.isArray(value.richText)) return cleanCellText(value.richText.map((item) => item.text || "").join(""));
  }
  const text = cleanCellText(cell.text);
  if (text) return text;
  return cleanCellText(value);
}

function normalizeDate(value, displayText = "") {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return formatDate(value, false);
  const text = cleanCellText(displayText || value);
  let match = text.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, "0")}-${match[3].padStart(2, "0")}`;
  match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})/);
  if (match) return `${match[3]}-${match[1].padStart(2, "0")}-${match[2].padStart(2, "0")}`;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? "" : formatDate(parsed, false);
}

function normalizeFilterDateRange(beginDate, endDate) {
  let begin = normalizeFilterDate(beginDate);
  let end = normalizeFilterDate(endDate);
  if (begin && end && begin > end) [begin, end] = [end, begin];
  return { beginDate: begin, endDate: end };
}

function normalizeFilterDate(value) {
  const text = String(value || "").trim();
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(text)) return "";
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) return "";
  return text;
}

function formatDate(date, withTime) {
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
  if (!withTime) return datePart;
  return `${datePart} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`;
}

function stableRowJson(headers, data) {
  return JSON.stringify(Object.fromEntries(headers.map((header) => [header, data[header] ?? ""])));
}

function normalizeBillNumber(value) {
  return cleanCellText(value);
}

function normalizeHeader(value) {
  return cleanCellText(value).replace(/[：:()（）\[\]【】]/g, "").toLowerCase();
}

function cleanCellText(value) {
  return String(value ?? "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .trim();
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function sanitizeFilename(filename) {
  const base = path.basename(String(filename || "upload.xlsx"));
  return base.replace(/[^\p{L}\p{N}._()-]+/gu, "_").slice(0, 160) || "upload.xlsx";
}

function safeJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function normalizeBatch(row) {
  return {
    id: row.id,
    sourceType: row.source_type,
    batchType: row.batch_type,
    originalFilename: row.original_filename,
    status: row.status,
    rowCount: Number(row.row_count || 0),
    insertedCount: Number(row.inserted_count || 0),
    duplicateCount: Number(row.duplicate_count || 0),
    conflictCount: Number(row.conflict_count || 0),
    failedCount: Number(row.failed_count || 0),
    minDate: row.min_business_date || "",
    maxDate: row.max_business_date || "",
    errorMessage: row.error_message || "",
    createdAt: row.created_at,
    completedAt: row.completed_at || ""
  };
}

function assertSourceType(sourceType) {
  if (!SOURCE_TYPES.has(sourceType)) throw importError("导入类型必须是 sales 或 redemption。", 400);
}

function importError(message, status = 500, details = {}) {
  const error = new Error(message);
  error.status = status;
  error.details = details;
  return error;
}
