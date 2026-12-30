import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const project = path.join(repo, "render-project");
const artifacts = path.join(repo, "artifacts");
mkdirSync(artifacts, { recursive: true });
const cli = ["--yes", "hyperframes@0.10.82"];
const run = (args) => execFileSync("npx", [...cli, ...args], { cwd: project, stdio: "inherit" });
run(["doctor", "--json"]);
run(["lint", "."]);
run(["check", "--json"]);
run(["render", "--quality", "looks", "-o", path.join(artifacts, "hyper-ts-demo.mp4")]);
console.log("HyperFrames render completed; burning dialogue-synchronized captions.");
execFileSync("node", [path.join(repo, "scripts", "burn-captions.mjs")], { cwd: repo, stdio: "inherit" });
console.log("Render and caption pass completed.");
