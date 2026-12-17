// What to buy for a thing that can't connect on its own. Prices are rough and
// say so on screen. Pure.

export interface Addon {
  name: string;
  price: string;
  unlocks: string;
  needs: string;
  /** The brand connection it shows up through in Jarvis Remote once bought. */
  connects: "SwitchBot" | "Kasa" | "WiZ";
}

export interface DumbThing {
  id: string;
  label: string;
  keywords: string[];
  best: Addon;
  also?: Addon;
}

const IR: Addon = { name: "SwitchBot Hub Mini (infrared blaster)", price: "about $40", unlocks: "Every button on its remote: power, volume, temperature, fan speed.", needs: "Line of sight from the blaster. One per room covers several devices.", connects: "SwitchBot" };
const BOT: Addon = { name: "SwitchBot Bot (button pusher)", price: "about $35, plus a SwitchBot hub", unlocks: "Presses the physical switch or button for you.", needs: "Sticks on beside the button. Needs a SwitchBot hub to work from away.", connects: "SwitchBot" };
const PLUG: Addon = { name: "Kasa smart plug", price: "about $15", unlocks: "On and off, schedules, and energy use on the energy model.", needs: "Only for things that start as soon as they get power.", connects: "Kasa" };
const BULB: Addon = { name: "WiZ colour bulb", price: "about $12", unlocks: "On, off, dimming and colour.", needs: "Screws into the lamp. Leave the lamp's own switch on.", connects: "WiZ" };
const CURTAIN: Addon = { name: "SwitchBot Curtain", price: "about $70", unlocks: "Opens and closes curtains, on a schedule too.", needs: "Clips onto the rod. Needs a SwitchBot hub to work from away.", connects: "SwitchBot" };

export const DUMB_THINGS: DumbThing[] = [
  { id: "tv", label: "Older TV", keywords: ["tv", "television"], best: IR },
  { id: "ac", label: "Window or wall AC", keywords: ["ac", "air conditioner", "aircon"], best: IR },
  { id: "soundbar", label: "Soundbar or stereo", keywords: ["soundbar", "stereo", "speaker", "receiver"], best: IR },
  { id: "fan", label: "Fan with a remote", keywords: ["fan"], best: { ...IR, needs: "Many ceiling-fan remotes use radio, not infrared. If yours works through a wall it is radio, and this can't learn it." }, also: PLUG },
  { id: "lamp", label: "Lamp", keywords: ["lamp", "light", "bulb"], best: BULB, also: PLUG },
  { id: "wall-switch", label: "Wall light switch", keywords: ["switch", "wall"], best: BOT },
  { id: "coffee", label: "Coffee maker or heater", keywords: ["coffee", "kettle", "heater", "iron"], best: PLUG, also: BOT },
  { id: "curtain", label: "Curtains or blinds", keywords: ["curtain", "blind", "shade"], best: CURTAIN },
  { id: "button", label: "Anything with one button", keywords: ["button", "garage", "computer"], best: BOT },
];

export function findDumbThing(text: string): DumbThing | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return DUMB_THINGS.find((d) => d.keywords.some((k) => t.includes(` ${k} `) || t.includes(` ${k}s `))) ?? null;
}
