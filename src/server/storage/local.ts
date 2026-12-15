import { mkdir, open, readFile, rename, rm, stat, access } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import type { StorageCapabilities, StorageProvider } from "./types";

const KEY = /^[a-z0-9][a-z0-9/_-]{0,250}$/;

/**
 * Private filesystem storage on the application server. Suitable for local
 * development and single-node deployments only: it is NOT replicated, and
 * encryption at rest depends on the host volume.
 */
export class LocalStorageProvider implements StorageProvider {
  readonly id = "local";
  private root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }
  private resolve(area: "objects" | "staging", key: string) {
    if (!KEY.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    const p = path.resolve(this.root, area, key);
    if (!p.startsWith(path.resolve(this.root, area) + path.sep)) throw new Error("Invalid storage key");
    return p;
  }
  capabilities(): StorageCapabilities {
    return {
      provider: "Local filesystem",
      location: "Private directory on the application server",
      scope: "server-local",
      replicated: false,
      encryptionAtRest: "filesystem-dependent",
      publicUrls: false,
    };
  }
  async putStaged(key: string, data: Uint8Array) {
    const p = this.resolve("staging", key);
    await mkdir(path.dirname(p), { recursive: true, mode: 0o700 });
    const fh = await open(p, "wx", 0o600);
    try {
      await fh.writeFile(data);
      await fh.sync();
    } finally {
      await fh.close();
    }
  }
  async promote(key: string) {
    const from = this.resolve("staging", key);
    const to = this.resolve("objects", key);
    await mkdir(path.dirname(to), { recursive: true, mode: 0o700 });
    await rename(from, to);
  }
  async get(key: string) {
    return new Uint8Array(await readFile(this.resolve("objects", key)));
  }
  async exists(key: string) {
    try {
      await stat(this.resolve("objects", key));
      return true;
    } catch {
      return false;
    }
  }
  async stagedExists(key: string) {
    try {
      await stat(this.resolve("staging", key));
      return true;
    } catch {
      return false;
    }
  }
  async discardStaged(key: string) {
    await rm(this.resolve("staging", key), { force: true });
  }
  async health() {
    try {
      await mkdir(this.root, { recursive: true, mode: 0o700 });
      await access(this.root, constants.W_OK | constants.R_OK);
      return { ok: true };
    } catch {
      return { ok: false, detail: "Storage directory is not writable" };
    }
  }
}
