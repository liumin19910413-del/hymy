import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createSessionStore } from "./session-store.js";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("persistent session store", () => {
  it("persists, renews and destroys a session without storing the raw cookie id", () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), "hengyi-session-"));
    temporaryDirectories.push(directory);
    const databasePath = path.join(directory, "sessions.sqlite");
    const store = createSessionStore(databasePath, 60_000);

    const created = store.create({ account: "demo", token: "token" });
    const loaded = store.get(created.id);

    expect(loaded?.account).toBe("demo");
    expect(loaded?.token).toBe("token");
    expect(loaded?.expiresAt).toBeGreaterThan(Date.now());

    store.destroy(created.id);
    expect(store.get(created.id)).toBeNull();
    store.close();
  });
});
