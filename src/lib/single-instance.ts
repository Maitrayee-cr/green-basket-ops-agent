import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

function processIsAlive(pid: number) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

export function acquireBotLock(botToken: string) {
  const tokenId = createHash("sha256").update(botToken).digest("hex").slice(0, 16);
  const lockPath = path.join(os.tmpdir(), `green-basket-bot-${tokenId}.lock`);

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(lockPath, "wx", 0o600);
      fs.writeFileSync(fd, String(process.pid));
      fs.closeSync(fd);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        try {
          if (fs.readFileSync(lockPath, "utf8").trim() === String(process.pid)) fs.unlinkSync(lockPath);
        } catch { /* already removed */ }
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const ownerPid = Number.parseInt(fs.readFileSync(lockPath, "utf8").trim(), 10);
      if (Number.isFinite(ownerPid) && processIsAlive(ownerPid)) {
        throw new Error(`Another local bot instance is already running (PID ${ownerPid}). Stop its Terminal with Control+C before starting a new one.`);
      }
      try { fs.unlinkSync(lockPath); } catch { /* another process cleared it */ }
    }
  }
  throw new Error("Could not acquire the local bot instance lock.");
}
