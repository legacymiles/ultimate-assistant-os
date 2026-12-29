// ---------------------------------------------------------------------------
// Promo posters for the VFX editing styles: one piece of key art per style,
// 2:3, drawn free on the owner's own card (tools/wangp-image, port 3391). The
// title is set by the page, so every picture leaves its lower third dark.
//
//   node tools/mv-style-previews/posters.mjs [--only id,id] [--seed 7] [--out DIR] [--again]
//
// Writes public/seedance/posters/<id>.webp. Generic performers only.
// ---------------------------------------------------------------------------
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (n, d = "") => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg("out", join(REPO, "public", "seedance", "posters"));
const DRAWER = process.env.DRAWER_URL || "http://127.0.0.1:3391";
const seed = Number(arg("seed", "7"));

const POSTERS = {
  "riot-frame": "A male rapper in a black hoodie shouting, printed on a huge photocopied paper flyer that two hands are ripping in half across the middle, torn white paper edges, hard on-camera flash, black white and blood red",
  "out-of-frame": "A female rapper in an orange puffer jacket climbing out of a large picture frame hanging on a plain cream wall, one hand and shoulder reaching towards the camera, her shadow falling on the wall, 16mm lens, clean frontal light, cream black and burnt orange",
  "chrome-havoc": "A rapper in a black leather coat standing inside a room whose walls are melting into liquid mirror chrome, giant chrome rings orbiting them, white strip lights reflected in the metal, silver and cold blue",
  "phantom-pressure": "A rapper mid-shout with four transparent copies of the same body smearing out to the left and right like motion echoes, pitch black studio, one red rim light, long exposure blur, grey and deep red",
  "detonation-theory": "A rapper slamming a fist down in a concrete car park as a circular shockwave of dust and broken concrete explodes outward around them, cracked wall behind, hard orange back light through dust, low angle 24mm lens, charcoal and amber",
  "signal-damage": "A close portrait of a hooded rapper seen through broken analog video, horizontal tape tearing, teal and magenta colour fringes, scanlines, static, dark parking lot, monitor glow",
  "iced-out-illusions": "Extreme close-up of a diamond cuban link chain and jewelled watch on a rapper's crossed hands, blazing star shaped light glints, large cut gems floating in the air around them, 100mm macro lens, midnight blue, ice white and gold",
  "floating-assets": "A rapper in a cream suit with arms open while solid gold crowns, pink glass hearts, silver stars and big cut gems orbit around them in mid air at different depths, violet studio backdrop, glossy studio light, gold and pink",
  "neon-velocity": "A dancer sprinting sideways through a black tunnel with their whole body outlined in magenta and cyan neon light, long glowing light trails streaming behind them, wet floor reflections, speed",
  "clone-theory": "The same male rapper three times in one living room, one sitting on a leather sofa, one leaning on the wall, one standing close to the camera, identical face and tan tracksuit, evening window light, steel blue and sand",
  "cashfall-cinema": "Green paper banknotes with blank faces tumbling through the air like rain around a rapper in a long coat on a marble staircase, one huge soft banknote close to the lens, volumetric light, deep green and gold",
  "wallbreak-typography": "A brick wall bursting open from behind with giant solid red three dimensional blocks pushing out into the room, bricks and dust flying, a rapper standing in front with arms folded, side light, black white and red orange",
  "nightwatch-protocol": "A hooded figure walking down an alley seen by a high security camera in grainy green night vision, their body glowing orange and yellow like a heat camera, a thin square tracking bracket around them, near black green",
  "concrete-atmosphere": "A rapper in a dark parka standing in thick smoke rolling along the ground between concrete tower blocks at night, sodium street lights cutting visible beams through the smoke around their silhouette, 35mm lens, slate grey and amber",
  "laser-grid-lock": "A rapper standing still in a black room as dozens of thin red laser beams cross in front of and behind them, a red light grid bending over their face and jacket, haze in the air, black and pure red",
  "streetframe-collage": "Mixed media paper collage of a street rapper cut out with scissors, white cut edges, layered over torn newspaper and halftone dots, two smaller frozen cut-outs of the same person beside them, masking tape, cream red black and mustard",
  "urban-reality-shift": "A rapper seen from behind on a rooftop, the skyline in front split between a grey ordinary city and an impossible towering neon megacity folding upwards, pink and cyan light on their jacket, wide 24mm lens, deep blue dusk",
  "emberstorm": "A rapper with eyes closed surrounded by a storm of glowing embers, ribbons of real fire circling the body in front and behind, warm firelight on skin, black smoke, 50mm lens, black and burning orange",
  "velvet-suspension": "A female singer floating with eyes closed among long lengths of dusty rose silk suspended in mid air, folds drifting past the lens, tiny glowing specks, soft window light, plum and pale rose",
  "liquid-reverie": "A male singer in a white shirt in the middle of a bedroom that is dissolving into slow rippling blue water, curtains and lamps bending like reflections, his face sharp and calm, caustic light, deep blue and lilac",
  "memory-in-motion": "A double exposure portrait in profile, a woman's head and shoulders filled with a night drive through a lit city, pale empty room behind her, soft window light, cream brown and dusky plum",
  "halo-drift": "A soul singer facing the camera with a thin perfect ring of glowing light behind their head like a renaissance saint, a long horizontal amber lens flare, near darkness, 85mm lens, black gold and soft blue",
  "frozen-in-motion": "Hundreds of large water drops frozen in mid air around a singer turning their head, each drop holding a tiny upside down picture of the room, high speed photography, pale steel blue and warm sand",
  "afterglow-film": "A couple dancing slowly in a kitchen at golden hour seen through old film stock, red glow around the lamps, an orange light leak burning in from the right edge, heavy film grain, brown amber and cream",
  "scribble-warfare": "A black and white photograph of a rapper pointing at the camera with thick yellow and white hand drawn marker lines scribbled all around the body, a crown drawn over the head, arrows and rays, black white and bright yellow",
  "dimension-type": "Colossal polished chrome monolith shapes standing like architecture in a dark concrete hall, a small rapper walking between them, their surfaces reflecting warm light, wide 24mm lens, deep space, gunmetal silver and gold",
  "prism-collision": "A singer's face behind a large glass prism, white light splitting into red green and blue copies of the profile, a sharp rainbow band crossing the frame, black background, 85mm lens",
  "reality-rip": "The air in a dark street torn open like paper behind a rapper, curled glowing white edges, a bright violet desert world visible through the rip, light spilling onto their shoulders, black ivory and violet",
  "particle-invasion": "A dancer in profile whose back and arms are blowing away into thousands of glowing grains, petals and ash streaming to the right, dark blue grey studio, warm rim light, slate and soft orange",
  "meltdown-morph": "A rapper standing calm and whole on a street where the buildings, street lamps and cars around them are melting and dripping downwards like candle wax, coral sunset light, turquoise shadows, surreal, deep purple",
};
const LOOK = "shallow depth of field, fine 35mm film grain, high contrast cinematic grade, single clear subject in the upper two thirds, the lower third falling into empty dark shadow for a title, cinematic key art, movie poster, no text, no letters, no logo, no watermark";

/** node:http, because fetch gives up after five minutes and a busy card can take longer. */
const draw = (body) =>
  new Promise((ok, no) => {
    const req = request(`${DRAWER}/generate`, { method: "POST", headers: { "Content-Type": "application/json" } }, (res) => {
      let s = "";
      res.on("data", (c) => (s += c)).on("end", () => {
        try {
          ok(JSON.parse(s));
        } catch {
          no(new Error(`the drawer answered ${res.statusCode}`));
        }
      });
    });
    req.setTimeout(40 * 60_000, () => req.destroy(new Error("no picture after 40 minutes")));
    req.on("error", no);
    req.end(JSON.stringify(body));
  });

mkdirSync(OUT, { recursive: true });
const only = arg("only") ? arg("only").split(",") : Object.keys(POSTERS);
let failed = 0;
for (const id of only) {
  const to = join(OUT, `${id}.webp`);
  if (existsSync(to) && !process.argv.includes("--again")) continue;
  const t = Date.now();
  try {
    let j = await draw({ prompt: `${POSTERS[id]}, ${LOOK}`, width: 704, height: 1056, seed, steps: 4 });
    // Somebody else is drawing: wait for the card instead of giving up on the poster.
    for (let n = 0; !j.image && /already drawing/i.test(j.error ?? "") && n < 120; n++) {
      await new Promise((r) => setTimeout(r, 20_000));
      j = await draw({ prompt: `${POSTERS[id]}, ${LOOK}`, width: 704, height: 1056, seed, steps: 4 });
    }
    if (!j.image) throw new Error(j.error ?? "the drawer sent no picture");
    writeFileSync(to, await sharp(Buffer.from(j.image.split(",")[1], "base64")).resize(560).webp({ quality: 80 }).toBuffer());
    console.log(`${id}: ${((Date.now() - t) / 1000).toFixed(0)}s`);
  } catch (e) {
    failed++;
    console.log(`${id}: FAILED ${e.message}`);
  }
}
process.exitCode = failed ? 1 : 0;
