#!/usr/bin/env node
// Repoint each skin's `skeleton` at the true common root of its joints.
// FBX2glTF exports of Quaternius' IK animals name the Body bone, but the leg
// IK roots sit beside it, so Babylon falls back and loses the armature's
// Z-up rotation — the animals render standing on their tails.
//   node tools/game-qa/fix-skin-root.mjs file.glb [...]
import { readFileSync, writeFileSync } from "node:fs";
for (const file of process.argv.slice(2)) {
  const b = readFileSync(file);
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString("utf8"));
  const rest = b.subarray(20 + jsonLen);
  const parent = new Map();
  json.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)));
  const chain = (i) => { const out = [i]; while (parent.has(out[out.length - 1])) out.push(parent.get(out[out.length - 1])); return out; };
  let changed = false;
  for (const skin of json.skins ?? []) {
    const chains = skin.joints.map(chain);
    const common = chains[0].find((a) => chains.every((c) => c.includes(a)));
    if (common !== undefined && common !== skin.skeleton) {
      console.log(`${file}: skeleton ${skin.skeleton} (${json.nodes[skin.skeleton]?.name}) -> ${common} (${json.nodes[common].name})`);
      skin.skeleton = common;
      changed = true;
    }
  }
  if (!changed) { console.log(`${file}: ok`); continue; }
  let text = JSON.stringify(json);
  while (Buffer.byteLength(text) % 4) text += " ";
  const jb = Buffer.from(text, "utf8");
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jb.length + rest.length, 8);
  header.writeUInt32LE(jb.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  writeFileSync(file, Buffer.concat([header, jb, rest]));
}
