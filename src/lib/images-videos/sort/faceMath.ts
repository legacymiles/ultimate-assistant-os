// YuNet output decoding and five-point alignment. Pure.

export interface Detection {
  score: number;
  /** x, y, width, height in the detector's 640 square. */
  box: [number, number, number, number];
  points: [number, number][];
}

/** Where eyes, nose and mouth corners belong in SFace's 112 x 112 crop. */
export const TEMPLATE: [number, number][] = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];

function overlap(a: Detection["box"], b: Detection["box"]): number {
  const w = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
  const h = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  return (w * h) / (a[2] * a[3] + b[2] * b[3] - w * h);
}

export function decodeYunet(out: Record<string, { data: ArrayLike<number> }>, size = 640, min = 0.8): Detection[] {
  const found: Detection[] = [];
  for (const s of [8, 16, 32]) {
    const n = size / s;
    const cls = out[`cls_${s}`].data, obj = out[`obj_${s}`].data, bbox = out[`bbox_${s}`].data, kps = out[`kps_${s}`].data;
    for (let j = 0; j < n * n; j++) {
      const score = Math.sqrt(Math.max(0, cls[j]) * Math.max(0, obj[j]));
      if (score < min) continue;
      const col = j % n, row = Math.floor(j / n);
      const w = Math.exp(bbox[j * 4 + 2]) * s, h = Math.exp(bbox[j * 4 + 3]) * s;
      found.push({
        score,
        box: [(col + bbox[j * 4]) * s - w / 2, (row + bbox[j * 4 + 1]) * s - h / 2, w, h],
        points: [0, 1, 2, 3, 4].map((m) => [(col + kps[j * 10 + m * 2]) * s, (row + kps[j * 10 + m * 2 + 1]) * s]),
      });
    }
  }
  const keep: Detection[] = [];
  for (const d of found.sort((a, b) => b.score - a.score)) if (keep.every((k) => overlap(k.box, d.box) < 0.3)) keep.push(d);
  return keep;
}

/** The canvas transform (rotate, scale, move) that best lays `points` onto the template. */
export function alignTransform(points: [number, number][]): [number, number, number, number, number, number] {
  const mean = (p: [number, number][]) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
  const ms = mean(points), md = mean(TEMPLATE);
  let a = 0, b = 0, v = 0;
  points.forEach((p, i) => {
    const sx = p[0] - ms[0], sy = p[1] - ms[1], dx = TEMPLATE[i][0] - md[0], dy = TEMPLATE[i][1] - md[1];
    a += sx * dx + sy * dy;
    b += sx * dy - sy * dx;
    v += sx * sx + sy * sy;
  });
  a /= v;
  b /= v;
  return [a, b, -b, a, md[0] - (a * ms[0] - b * ms[1]), md[1] - (b * ms[0] + a * ms[1])];
}
