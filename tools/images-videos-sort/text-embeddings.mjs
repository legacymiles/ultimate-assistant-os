// Writes public/images-videos/models/labels.json: the text half of TinyCLIP, run once here so the
// browser only ever loads the image half.
//   node text-embeddings.mjs <path to node_modules/@huggingface/transformers/dist/transformers.node.mjs> <labels.json>
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const [lib, out] = process.argv.slice(2);
const { AutoTokenizer, AutoProcessor, CLIPModel, RawImage } = await import(pathToFileURL(lib).href);

const SCENES = {
  cooking: ["a photo of food cooking in a pot or pan", "hands preparing food in a kitchen", "a photo of someone cooking or baking"],
  christmas: ["a photo of christmas with a christmas tree", "opening christmas presents"],
  thanksgiving: ["a thanksgiving dinner table with a roast turkey"],
  birthday: ["a birthday cake with lit candles", "a birthday party with a party hat"],
  wedding: ["a wedding photo of a bride in a white dress and a groom"],
  beach: ["a photo of a beach with sand and ocean waves"],
  screenshot: ["a screenshot of a phone app screen", "a screenshot of a website or text messages"],
  meme: ["an internet meme with large caption text", "a funny image with words written across the top and bottom"],
  none_person: ["a portrait photo of a person", "a selfie", "a child playing outside", "a child eating a meal at the table", "an old man outdoors"],
  none_group: ["a group of people at a picnic by a lake", "people dancing on a stage", "a family eating outdoors", "a backyard barbecue grill"],
  none_other: ["a photo of a pet dog or cat", "a photo of a car", "a landscape with trees and water", "a photo of a room indoors", "a photo of a street sign", "a photo of a document", "a city at night"],
};
const WHO = {
  woman: ["a photo of the face of a young adult woman", "a photo of the face of a woman"],
  man: ["a photo of the face of a young adult man", "a photo of the face of a man"],
  kid: ["a photo of the face of a young child", "a photo of the face of a little kid"],
  baby: ["a photo of the face of a baby", "a photo of an infant"],
  oldman: ["a photo of the face of an elderly old man with a grey beard", "a photo of an old grandfather"],
  oldwoman: ["a photo of the face of an elderly old woman", "a photo of an old grandmother"],
};

const id = "onnx-community/TinyCLIP-ViT-8M-16-Text-3M-YFCC15M-ONNX";
const tk = await AutoTokenizer.from_pretrained(id);
const pr = await AutoProcessor.from_pretrained(id);
const model = await CLIPModel.from_pretrained(id, { dtype: "q8" });
const blank = await pr(new RawImage(new Uint8ClampedArray(224 * 224 * 3), 224, 224, 3));
async function embed(groups) {
  const res = {};
  for (const [name, prompts] of Object.entries(groups)) {
    const o = await model({ ...tk(prompts, { padding: true, truncation: true }), ...blank });
    const [n, d] = o.text_embeds.dims;
    res[name] = Array.from({ length: n }, (_, i) => {
      const v = Array.from(o.text_embeds.data.slice(i * d, (i + 1) * d));
      const len = Math.hypot(...v);
      return v.map((x) => Math.round((x / len) * 1e5) / 1e5);
    });
  }
  return res;
}
fs.writeFileSync(out, JSON.stringify({ scenes: await embed(SCENES), who: await embed(WHO) }));
console.log("wrote", out, fs.statSync(out).size);
