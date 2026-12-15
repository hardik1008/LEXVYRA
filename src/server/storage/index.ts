import "server-only";
import { env } from "@/server/env";
import { LocalStorageProvider } from "./local";
import type { StorageProvider } from "./types";

let provider: StorageProvider | undefined;
export function storage(): StorageProvider {
  if (!provider) {
    switch (env.STORAGE_PROVIDER) {
      case "local":
        provider = new LocalStorageProvider(env.STORAGE_LOCAL_ROOT);
        break;
    }
  }
  return provider!;
}
