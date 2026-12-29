"use client";

// The flip sheet's hero: the lot drawn as a blueprint. The lot's own photo
// when the feed sent one; otherwise a schematic of its kind (trailer, vehicle,
// machine, or a crate for everything else). Callouts carry only real numbers:
// the bid and the resale in use. Never a made-up dimension.

import { usd } from "@/lib/money-deals/math";

type Shape = "trailer" | "vehicle" | "machine" | "crate";

export function shapeOf(title: string): Shape {
  if (/\b(trailer|semi|dry ?van|reefer|flatbed|tanker|chassis)\b/i.test(title)) return "trailer";
  if (/\b(tractor|loader|skid ?steer|excavator|backhoe|forklift|mower|dozer|generator|compressor|crane)\b/i.test(title)) return "machine";
  if (/\b(truck|pickup|car|sedan|suv|van|bus|jeep|ford|chevy|chevrolet|dodge|ram|toyota|honda|nissan|gmc|motorcycle)\b/i.test(title)) return "vehicle";
  return "crate";
}

function Drawing({ shape }: { shape: Shape }) {
  if (shape === "trailer") {
    const ribs = [];
    for (let x = 72; x < 900; x += 34) ribs.push(<path key={x} d={`M${x} 28 V142`} />);
    return (
      <>
        <path className="ln draw" pathLength={1} d="M40 20 H930 V150 H40 Z" />
        <path className="lt draw" pathLength={1} d="M40 28 H930 M40 142 H930" />
        <g className="lt">{ribs}</g>
        <path className="ln draw" pathLength={1} d="M900 24 V146 M915 24 V146 M906 60 h6 M906 110 h6" />
        <path className="ln draw" pathLength={1} d="M40 150 V162 H930 V150 M60 162 V170 H120 V162" />
        <path className="ln draw" pathLength={1} d="M88 170 V178 M210 162 V196 M224 162 V196 M200 196 H234" />
        <circle className="ln draw" pathLength={1} cx={742} cy={186} r={26} />
        <circle className="lt" cx={742} cy={186} r={11} />
        <circle className="ln draw" pathLength={1} cx={810} cy={186} r={26} />
        <circle className="lt" cx={810} cy={186} r={11} />
        <path className="dm" d="M40 210 H930 M40 204 V216 M930 204 V216" />
      </>
    );
  }
  if (shape === "vehicle") {
    return (
      <>
        <path className="ln draw" pathLength={1} d="M110 160 V120 L190 110 L300 50 H600 L700 110 L860 120 Q900 124 900 150 V160 H800 M690 160 H330 M220 160 H110" />
        <path className="lt draw" pathLength={1} d="M320 60 L250 110 H480 V60 Z M500 60 V110 H680 L610 60 Z" />
        <circle className="ln draw" pathLength={1} cx={275} cy={165} r={42} />
        <circle className="lt" cx={275} cy={165} r={18} />
        <circle className="ln draw" pathLength={1} cx={745} cy={165} r={42} />
        <circle className="lt" cx={745} cy={165} r={18} />
        <path className="dm" d="M110 214 H900 M110 208 V220 M900 208 V220" />
      </>
    );
  }
  if (shape === "machine") {
    return (
      <>
        <path className="ln draw" pathLength={1} d="M260 150 V70 H420 V30 H560 V150 Z" />
        <path className="lt draw" pathLength={1} d="M440 40 H540 V100 H440 Z" />
        <path className="ln draw" pathLength={1} d="M560 90 L720 60 L840 120 L860 170 H760 L740 130 L600 120" />
        <path className="ln draw" pathLength={1} d="M200 150 H620 Q660 150 660 180 Q660 205 620 205 H200 Q160 205 160 180 Q160 150 200 150 Z" />
        <circle className="lt" cx={230} cy={178} r={18} />
        <circle className="lt" cx={590} cy={178} r={18} />
        <path className="dm" d="M160 218 H860 M160 212 V224 M860 212 V224" />
      </>
    );
  }
  return (
    <>
      <path className="ln draw" pathLength={1} d="M340 70 L500 30 L660 70 V180 L500 214 L340 180 Z" />
      <path className="ln draw" pathLength={1} d="M340 70 L500 110 L660 70 M500 110 V214" />
      <path className="lt draw" pathLength={1} d="M420 50 L580 90 M380 92 V160 M620 92 V160" />
      <path className="dm" d="M300 70 V180 M294 70 H306 M294 180 H306" />
    </>
  );
}

export function DealFlipBlueprint({ title, image, ask, resale }: { title: string; image: string | null; ask: number | null; resale: number | null }) {
  const shape = shapeOf(title);
  return (
    <div className="dfl-bp" aria-hidden="true">
      <span className="corner">{image ? "LOT PHOTO · AS LISTED" : "SCHEMATIC · NOT TO SCALE"}</span>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- a remote lot photo from the feed, shown as-is
        <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <svg viewBox="0 0 1000 230" preserveAspectRatio="xMidYMid meet">
          <Drawing shape={shape} />
        </svg>
      )}
      {ask != null && <span className="call" style={{ left: 14, bottom: 10 }}>BID {ask === 0 ? "FREE" : usd(ask)}</span>}
      {resale ? <span className="call" style={{ right: 14, bottom: 10 }}>SELLS ~{usd(resale)}</span> : <span className="call ink" style={{ right: 14, bottom: 10 }}>RESALE NOT KNOWN YET</span>}
      <span className="call ink hide-s" style={{ left: 14, top: 8 }}>
        {title.toUpperCase().slice(0, 48)}
      </span>
    </div>
  );
}
