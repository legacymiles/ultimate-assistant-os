// Draws the made-up family used in the mockups, free, on the local card (tools/wangp-image).
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "photos");
const look = " Candid amateur iPhone photo, natural light, real skin, slightly imperfect framing, no text.";
const B="the same woman as the reference, early thirties, brown skin, big curly dark hair, small gap in her front teeth", K="the same five year old boy as the reference, brown skin, short curly hair, missing front tooth", G="the same old man as the reference, seventies, brown skin, white beard, flat cap";
const jobs=[
["brandy-1",896,1152,"Portrait of a woman in her early thirties, brown skin, big curly dark hair, small gap in her front teeth, laughing in a sunny yellow kitchen, orange t-shirt."],
["kid-1",896,1152,"A five year old boy, brown skin, short curly hair, missing front tooth, grinning at the camera on a small red bicycle on a suburban sidewalk, green striped t-shirt."],
["grandpa-1",896,1152,"An old man in his seventies, brown skin, white beard, flat cap, smiling on a wooden porch chair, blue shirt, morning sun."],
["christmas",1152,896,"Christmas morning living room, decorated tree with warm lights, a family in pyjamas on the floor opening red and green presents, torn wrapping paper everywhere."],
["thanksgiving",1152,896,"Thanksgiving dinner table from above at an angle, roast turkey, mac and cheese, greens, cranberry, many hands reaching."],
["cooking-1",1024,1024,"Close overhead photo of a pot of gumbo with shrimp and sausage on a home stove, steam, wooden spoon."],
["meme-dog",1024,1024,"Funny photo of a chubby bulldog wearing tiny pink sunglasses sitting upright on a sofa like a person, deadpan."],
["mv-1",1280,720,"Cinematic music video still, a male rapper in a white puffer jacket on a rooftop car park at blue hour, city lights behind, wide lens."],
["mv-2",1280,720,"Cinematic music video still, a candy orange lowrider car cruising at sunset, palm trees, lens flare, low angle."],
["mv-3",1280,720,"Cinematic music video still, five dancers mid jump in a big bright warehouse with coloured smoke, wide shot."],
["brandy-2",896,1152,B+", at the beach in a green sundress, wind in her hair, looking back over her shoulder, laughing.","brandy-1"],
["brandy-3",1024,1024,B+", wearing a red knitted christmas jumper, holding a mug beside a christmas tree.","brandy-1"],
["kid-2",1024,1024,K+", blowing out candles on a chocolate birthday cake, cheeks puffed, party hat, dark cosy room lit by candles.","kid-1"],
["kid-3",896,1152,K+", dressed in a homemade cardboard robot costume on Halloween, front door behind.","kid-1"],
["grandpa-2",1152,896,G+", proudly holding up a small fish on a lake dock, summer, fishing vest.","grandpa-1"],
["cooking-2",1024,1024,"Hands kneading dough on a floury wooden counter, sunlight from a window, home kitchen."],
["meme-cat",1024,1024,"Funny photo of a grumpy orange cat sitting at a laptop as if doing taxes, paper receipts around it."],
["lake",1152,896,"Family birthday picnic beside a lake in summer, long table, balloons, an elderly grandmother with a cake laughing, relatives clapping."],
["brandy-4",896,1152,B+", in a denim jacket on a city street at night, neon shop light, smiling with friends blurred behind.","brandy-1"],
["brandy-5",896,1152,B+", asleep on a sofa under a yellow blanket with a small dog, afternoon light.","brandy-1"],
["brandy-6",896,1152,B+", dressed up in a gold dress at a wedding reception, holding a drink, string lights.","brandy-1"],
["not-brandy",896,1152,"A woman in her early thirties, brown skin, long straight black hair with a fringe, round glasses, smiling in an office, blue blouse."],
["kid-4",896,1152,K+", covered in spaghetti sauce at a kitchen table, delighted.","kid-1"],
["kid-5",896,1152,K+", in a yellow raincoat jumping in a puddle.","kid-1"],
["grandpa-3",896,1152,G+", playing dominoes at a table in a bright park, laughing.","grandpa-1"],
["lake-blur",1152,896,"Badly motion-blurred, out of focus phone photo of a family birthday picnic beside a lake in summer, balloons, long table, camera shake."],
["meme-dog-2",1024,1024,"Funny photo of a chubby bulldog wrapped in a blanket like a burrito, only the grumpy face showing."],
["mama-1",896,1152,"A stylish woman in her sixties, dark brown skin, short silver hair, big gold earrings, purple church hat, laughing on a front step."],
["baby-1",896,1152,"A chubby laughing baby boy, brown skin, sitting on a colourful quilt on the grass, one tooth."],
["beach-1",1152,896,"A big extended family running into the sea together, seen from behind, sunny beach day, splashes."],
["wedding-1",1152,896,"A bride and groom, both with dark brown skin, dancing under string lights at a backyard wedding, guests cheering."],
["cookout-1",1152,896,"Backyard cookout, ribs and corn smoking on a grill, a hand with tongs, cousins on lawn chairs behind."],
];
for(const [n,width,height,p,ref] of jobs){ const f=path.join(out,n+".jpg"); if(fs.existsSync(f)) continue;
 const body={prompt:p+(n.startsWith("mv")?" No text.":look),width,height,seed:77}; if(ref) body.refs=["data:image/jpeg;base64,"+fs.readFileSync(path.join(out,ref+".jpg")).toString("base64")];
 const t=Date.now(); try{ const r=await (await fetch("http://127.0.0.1:3391/generate",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(300000)})).json();
 if(!r.ok) {console.log(n,"FAILED",JSON.stringify(r).slice(0,300)); continue;} fs.writeFileSync(f,Buffer.from(r.image.split(",")[1],"base64")); console.log(n,Math.round((Date.now()-t)/1000)+"s"); }catch(e){console.log(n,"ERR",e.message)} }
