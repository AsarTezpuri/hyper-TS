import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderFinalEdit } from "./final-edit-engine.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = path.join(repo, "artifacts", "hyper-ts-demo.mp4");
const output = path.join(repo, "artifacts", "hyper-ts-final.mp4");
const reportPath = path.join(repo, "artifacts", "final-edit-report.json");
const profilePath = path.resolve(repo, process.env.FINISHING_PROFILE || "examples/final-edit-profile.json");
const profile = JSON.parse(await readFile(profilePath, "utf8"));
const report = await renderFinalEdit({ input, output, profile, reportPath });
await writeFile(reportPath, JSON.stringify({ ...report, profilePath: path.relative(repo, profilePath) }, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
console.log("Final master: " + output);
