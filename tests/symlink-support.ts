import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Some environments (for example unprivileged Windows without Developer Mode)
// reject symbolic link creation with EPERM. Symlink security tests are real
// coverage where the OS allows it and are explicitly skipped where it does not.
export const symlinkSupported = (() => {
  const root = mkdtempSync(path.join(os.tmpdir(), "pi-obsidian-symlink-probe-"));
  try {
    symlinkSync(root, path.join(root, "probe"), "dir");
    return true;
  } catch {
    return false;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
})();
