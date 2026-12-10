import test from "node:test";
import assert from "node:assert/strict";
import { commitNeededGB, describe, eventCulprits, lastTraceback, looksLikeMemory, parseSnapshot, refusal } from "./memory.mjs";

const PS = [
  "OS|17000000|58400000|9500000|33200000",
  "P|24692|node|5000000000|\"C:\\Program Files\\nodejs\\node.exe\" C:\\dev\\x\\node_modules\\next\\dist\\server\\lib\\start-server.js",
  "P|3540|python|10255122432|C:\\pinokio\\api\\wan\\app\\venv\\Scripts\\python.exe wgp.py --mcp --mcp-port 42004",
  "P|27332|node|800000000|node C:\\dev\\_bills2\\node_modules\\wrangler\\wrangler-dist\\cli.js dev --port 8801",
].join("\r\n");

test("snapshot: KB from Win32_OperatingSystem become GB; processes are named in words", () => {
  const s = parseSnapshot(PS);
  assert.equal(s.commitFreeGB, 16.2);
  assert.equal(s.commitTotalGB, 55.7);
  assert.equal(s.top[0].what, "next dev server (C:\\dev\\x)");
  assert.equal(s.top[1].what, "WanGP render server");
  assert.equal(s.top[2].what, "wrangler dev (C:\\dev\\_bills2)");
  assert.equal(parseSnapshot(PS, 3540).top.length, 2);
  assert.equal(parseSnapshot("garbage"), null);
});

test("describe: builds and their workers are told apart from dev servers", () => {
  assert.equal(describe("node", '"node" "C:\\r\\node_modules\\.bin\\..\\next\\dist\\bin\\next" build'), "next build (C:\\r)");
  assert.equal(describe("node", "node C:\\r\\node_modules\\next\\dist\\compiled\\jest-worker/processChild.js"), "next build worker (C:\\r)");
});

test("refusal: enough commit → null; too little → plain words with the biggest users", () => {
  const s = parseSnapshot(PS);
  assert.equal(refusal({ ...s, commitFreeGB: 40 }, 243), null);
  const why = refusal({ ...s, commitFreeGB: 3 }, 243);
  assert.match(why, /Not enough free memory/);
  assert.match(why, /243-frame H3 render \(10 s\)/);
  assert.match(why, /next dev server/);
  assert.doesNotMatch(why, /WanGP render server/);
  assert.equal(refusal(null, 243), null, "a failed measurement never blocks a render");
  assert.ok(commitNeededGB(243) > commitNeededGB(121));
  assert.equal(commitNeededGB(243, "5"), 5);
});

test("eventCulprits: Windows' event 2004 text → who held the memory", () => {
  const t =
    "Windows successfully diagnosed a low virtual memory condition. The following programs consumed the most virtual memory: python.exe (3540) consumed 10255122432 bytes, node.exe (18628) consumed 5280940032 bytes, and node.exe (10404) consumed 3227688960 bytes.";
  assert.equal(eventCulprits(t), "python.exe [pid 3540] 9.6 GB, node.exe [pid 18628] 4.9 GB, node.exe [pid 10404] 3 GB");
});

test("lastTraceback: the last exception, even an empty MemoryError, through tqdm carriage returns", () => {
  const log = [
    "Denoising:  50%|#####     | 2/4\rDenoising:  75%|#######5  | 3/4",
    "Traceback (most recent call last):",
    '  File "C:\\wan\\app\\wgp.py", line 7000, in generate_video',
    "    samples = wan_model.generate(",
    '  File "C:\\wan\\app\\models\\minimax_h3\\vae.py", line 300, in decode',
    "    out = torch.cat(chunks)",
    "MemoryError",
    "INFO:     127.0.0.1:5000 - \"POST /mcp HTTP/1.1\" 200 OK",
  ].join("\n");
  const tb = lastTraceback(log);
  assert.equal(tb.exception, "MemoryError");
  assert.match(tb.where, /vae\.py", line 300, in decode/);
  assert.equal(lastTraceback("no errors here"), null);
  const two = `${log}\nTraceback (most recent call last):\n  File "x.py", line 1, in f\nValueError: prompt is empty\n`;
  assert.equal(lastTraceback(two).exception, "ValueError: prompt is empty");
});

test("looksLikeMemory: the empty '' WanGP error and allocator failures count; a prompt error does not", () => {
  assert.ok(looksLikeMemory(`WanGP failed: "The generation of the video has encountered an error, please check your terminal for more information. ''"`));
  assert.ok(looksLikeMemory("x", { exception: "SystemError: error return without exception set" }));
  assert.ok(looksLikeMemory("x", { exception: "OSError: [WinError 1455] The paging file is too small for this operation to complete" }));
  assert.ok(!looksLikeMemory("x", { exception: "ValueError: prompt is empty" }));
});
