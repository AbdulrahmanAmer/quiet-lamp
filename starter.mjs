import { spawn, spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const keyFrom = (salt, word) => scryptSync(word, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 1 << 27 });
export const seal = (data, word) => {
  const salt = randomBytes(16);
  const start = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(salt, word), start);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([salt, start, cipher.getAuthTag(), body]);
};
export const open = (box, word) => {
  const cipher = createDecipheriv("aes-256-gcm", keyFrom(box.subarray(0, 16), word), box.subarray(16, 28));
  cipher.setAuthTag(box.subarray(28, 44));
  return Buffer.concat([cipher.update(box.subarray(44)), cipher.final()]);
};

const which = process.argv[2] ?? "";
if (/^\d+$/.test(which)) {
  const word = process.env.K;
  const place = resolve("..", "w");
  const results = resolve(place, "results");
  const tar = "C:/Windows/System32/tar.exe";
  mkdirSync(results, { recursive: true });
  let code = 1;
  try {
    writeFileSync(resolve(place, "box.tgz"), open(readFileSync("box.bin"), word));
    if (spawnSync(tar, ["-xzf", "box.tgz"], { cwd: place, stdio: "ignore", timeout: 300_000 }).status !== 0) throw new Error("box");
    const env = { ...process.env };
    delete env.K;
    const log = createWriteStream(resolve(results, "all.txt"));
    code = await new Promise((done) => {
      const child = spawn(process.execPath, [resolve(place, "scripts/cloud/work.mjs"), which, results], { cwd: place, env });
      let rest = "";
      child.stdout.on("data", (part) => {
        log.write(part);
        const lines = (rest + part).split("\n");
        rest = lines.pop();
        for (const line of lines) if (/^step \d+ (?:ok|failed) \d+ s\r?$/.test(line)) console.log(line.trim());
      });
      child.stderr.on("data", (part) => log.write(part));
      const limit = setTimeout(() => { console.log("time"); spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", timeout: 20_000 }); done(1); }, 48 * 60_000);
      child.on("exit", (status) => { clearTimeout(limit); done(status ?? 1); });
    });
    await new Promise((done) => log.end(done));
  } catch {
    console.log("stopped");
  }
  spawnSync(tar, ["-czf", "../results.tgz", "."], { cwd: results, stdio: "ignore", timeout: 300_000 });
  writeFileSync("out.bin", seal(readFileSync(resolve(place, "results.tgz")), word));
  process.exit(code === 0 ? 0 : 1);
}
