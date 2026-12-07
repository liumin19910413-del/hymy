import { Worker } from "node:worker_threads";

type ImportRequest = {
  projectRoot: string;
  dataRoot: string;
  sourceType: string;
  filename: string;
  buffer: Buffer;
};

type WorkerSuccess = { ok: true; result: unknown };
type WorkerFailure = {
  ok: false;
  error: { message: string; status?: number; details?: Record<string, unknown> };
};

export function importReconciliationWorkbook(input: ImportRequest) {
  return new Promise<unknown>((resolve, reject) => {
    const bytes = Uint8Array.from(input.buffer);
    const workerUrl = new URL("../../scripts/reconciliation-import-worker.mjs", import.meta.url);
    const worker = new Worker(workerUrl, {
      workerData: {
        projectRoot: input.projectRoot,
        dataRoot: input.dataRoot,
        sourceType: input.sourceType,
        filename: input.filename,
        bytes
      },
      transferList: [bytes.buffer]
    });

    worker.once("message", (message: WorkerSuccess | WorkerFailure) => {
      if (message.ok) {
        resolve(message.result);
        return;
      }
      const error = new Error(message.error.message) as Error & {
        status?: number;
        details?: Record<string, unknown>;
      };
      error.status = message.error.status;
      error.details = message.error.details;
      reject(error);
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(`Excel 导入 Worker 异常退出（${code}）。`));
    });
  });
}
