/** Shared test setup: a throwaway data directory and database per test file. */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export function freshDataDir(label: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `ownerhq-${label}-`));
  process.env.OWNERHQ_DATA_DIR = dir;
  process.env.OWNERHQ_DB = path.join(dir, "test.sqlite");
  delete process.env.OWNERHQ_SETUP_TOKEN;
  delete process.env.OWNERHQ_TRUST_PROXY;
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
