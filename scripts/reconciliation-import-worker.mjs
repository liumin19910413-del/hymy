import { parentPort, workerData } from "node:worker_threads";

import { createReconciliationStore } from "./reconciliation-store.mjs";

const store = createReconciliationStore({
  projectRoot: workerData.projectRoot,
  dataRoot: workerData.dataRoot
});

try {
  const result = await store.importWorkbook({
    sourceType: workerData.sourceType,
    filename: workerData.filename,
    buffer: Buffer.from(workerData.bytes)
  });
  parentPort?.postMessage({ ok: true, result });
} catch (error) {
  parentPort?.postMessage({
    ok: false,
    error: {
      message: error?.message || String(error),
      status: error?.status || 500,
      details: error?.details
    }
  });
} finally {
  store.close();
}
