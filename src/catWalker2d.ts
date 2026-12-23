// Side-view walking / running cat for the 2D desk pet.
// Units match the seated 2D cat; the origin is the ground point under the middle of the body.

export interface WalkCatStyle {
  fur: string;
  farFur: string;
  ink: string;
  eye: string;
  pupil: string;
  /** Ragdoll-style darker points on the face, ears and tail. */
  points?: string;
  collar?: string | null;
}

export interface WalkCatPose {
  x: number;
  groundY: number;
  facing: 1 | -1;
  /** Gait cycle, 0..1. */
  phase: number;
  /** 0 walk, 1 run. */
  run: number;
  /** 0 standing still, 1 moving. */
  moving: number;
  /** Step length as a share of the full stride; slow steps are short steps. */
  step: number;
  /** Extension from seated to standing, 0..1. */
  turn: number;
  /** 1 looks at the viewer instead of ahead (pupils centre). */
  look: number;
  /** Head lowered to sniff the desk, 0..1. */
  sniff: number;
  /** 1 closes the eyes. */
  blink: number;
  /** Free-running time in seconds for the tail and breathing. */
  time: number;
  /**
   * Leave the head out: the caller draws the seated cat's own head at the returned point,
   * so the face is identical in every pose. A chest is drawn under it instead.
   */
  headless?: boolean;
  seatedHead?: Vec;
}

type Vec = { x: number; y: number };

/** Ground covered by one full gait cycle, in the walker's own units. */
export const walkStride2D = (run: number) => 115 + 71 * run;

const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};
const wrap = (t: number) => t - Math.floor(t);

interface LegSpec {
  hind: boolean;
  near: boolean;
  offset: number;
}

// Walk: lateral sequence. Each hind paw lands a fifth of a cycle before the fore paw of the
// SAME side, and just as that fore paw leaves, so it steps into its print.
// Run: a rotary gallop, hind pair landing together, then the fore pair.
const LEGS: LegSpec[] = [
  { hind: true, near: false, offset: 0.5 },
  { hind: false, near: false, offset: 0.3 },
  { hind: true, near: true, offset: 0 },
  { hind: false, near: true, offset: 0.8 },
];

function legOffset(spec: LegSpec, run: number): number {
  const gallop = spec.hind ? (spec.near ? 0 : 0.09) : spec.near ? 0.5 : 0.59;
  return spec.offset + (gallop - spec.offset) * run;
}

/** Smooth periodic curve through [phase, value] keys (first key at 0, value repeats at 1). */
function cycleCurve(keys: [number, number][], p: number): number {
  const n = keys.length;
  const at = (i: number): [number, number] => {
    const turn = Math.floor(i / n);
    const k = keys[i - turn * n];
    return [k[0] + turn, k[1]];
  };
  let i = 0;
  while (i < n - 1 && p >= keys[i + 1][0]) i++;
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const h = c[0] - b[0];
  const u = (p - b[0]) / h;
  const m1 = ((c[1] - a[1]) / (c[0] - a[0])) * h;
  const m2 = ((d[1] - b[1]) / (d[0] - b[0])) * h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * b[1] + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * c[1] + (u3 - u2) * m2;
}

interface Foot {
  x: number;
  y: number;
  /** Lean of the bone above the paw (wrist or hock ahead of the toes is positive), radians. */
  lean: number;
  /** Toes pointing down is positive, radians. */
  paw: number;
}

/** Paw path relative to the root of the leg over one gait cycle; 0 is touchdown. */
function footPath(p: number, pose: WalkCatPose, hind: boolean): Foot {
  const { run, moving } = pose;
  const duty = 0.64 - 0.26 * run;
  const stride = duty * walkStride2D(run) * pose.step;
  const bias = hind ? 1 : 0;
  const air = 1 - duty;
  const lean = cycleCurve(
    hind
      ? [[0, -0.5], [duty * 0.5, -0.26], [duty * 0.85, 0.1], [duty, 0.42], [duty + air * 0.4, 0.62], [duty + air * 0.8, -0.18]]
      : [[0, -0.24], [duty * 0.5, 0.04], [duty * 0.85, 0.3], [duty, 0.66], [duty + air * 0.35, 1.3], [duty + air * 0.72, 0.42]],
    p,
  );
  const paw = cycleCurve(
    [[0, -0.06], [duty * 0.3, 0], [duty * 0.8, 0.02], [duty, 0.5], [duty + air * 0.35, hind ? 0.62 : 1], [duty + air * 0.75, -0.1]],
    p,
  );
  const rest = hind ? -0.26 : 0;
  const pose2 = { lean: rest + (lean - rest) * moving, paw: paw * moving };
  if (p < duty) return { x: bias + stride * (0.5 - p / duty), y: 0, ...pose2 };
  const u = (p - duty) / air;
  // Match the ground speed at toe-off and touchdown so a paw never skids; the lift peaks
  // early, then the paw floats forward low and is set down softly.
  const swing = smooth(u) + ((smooth(u) - u) * air) / duty;
  const lift = Math.sin(Math.PI * u ** 0.78) ** 2;
  return { x: bias + stride * (swing - 0.5), y: -(hind ? 7 + 7 * run : 10 + 7 * run) * lift * moving, ...pose2 };
}

/** Two-bone joint between a and b; side picks which way it folds. Bones stretch if they must. */
function foldJoint(a: Vec, b: Vec, upper: number, lower: number, side: 1 | -1): Vec {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const k = Math.max(1, (d * 1.012) / (upper + lower));
  const l1 = upper * k;
  const l2 = lower * k;
  const along = Math.max(-l1, Math.min(l1, (d * d + l1 * l1 - l2 * l2) / (2 * d)));
  const out = Math.sqrt(l1 * l1 - along * along) * side;
  return { x: a.x + (dx * along + dy * out) / d, y: a.y + (dy * along - dx * out) / d };
}

type Joint = [x: number, y: number, r: number];

/** Round off the corners of a limb; the thickness flows with it. */
function softLimb(joints: Joint[]): Joint[] {
  let pts = joints;
  for (let round = 0; round < 3; round++) {
    const next: Joint[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const mix = (t: number): Joint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      next.push(mix(0.25), mix(0.75));
    }
    next.push(pts[pts.length - 1]);
    pts = next;
  }
  return pts;
}

/** Outline of a limb as one path, so a translucent ink does not build up. */
function limbEdge(pts: Joint[], grow: number): Path2D {
  const left: Vec[] = [];
  const right: Vec[] = [];
  pts.forEach(([x, y, r], i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / len) * (r + grow);
    const ny = ((b[0] - a[0]) / len) * (r + grow);
    left.push({ x: x + nx, y: y + ny });
    right.push({ x: x - nx, y: y - ny });
  });
  const path = new Path2D();
  for (const q of [...left, ...right.reverse()]) path.lineTo(q.x, q.y);
  path.closePath();
  // Round the outside of each bend; wound like the ribbon so the union stays solid.
  for (const [x, y, r] of pts) {
    path.moveTo(x + r + grow, y);
    path.arc(x, y, r + grow, 0, Math.PI * 2, true);
  }
  return path;
}

const fadeInk = (ink: string) => ink.replace(/[\d.]+\)$/, '0)');

function drawLeg(
  ctx: CanvasRenderingContext2D,
  spec: LegSpec,
  pose: WalkCatPose,
  body: Vec,
  style: WalkCatStyle,
): void {
  const { hind, near } = spec;
  const f = footPath(wrap(pose.phase + legOffset(spec, pose.run)), pose, hind);
  const fill = near ? style.fur : style.farFur;
  const seatedX = (near ? 1 : -1) * (hind ? 34 : 16);
  const sit = (x: number) => seatedX + (x - seatedX) * pose.turn;
  // The far paws stand a little further up the desk.
  const foot = { x: sit(body.x + f.x), y: f.y - 7 - (near ? 0 : 2.5) - 5 * Math.max(0, Math.sin(f.paw)) };
  // The shoulder blade swings with its leg; the hip only follows a little.
  const root = { x: sit(body.x + f.x * (hind ? 0.07 : 0.2)), y: body.y };
  const shank = hind ? 23 : 14;
  const heel = { x: foot.x - 1.5 + shank * Math.sin(f.lean), y: foot.y - shank * Math.cos(f.lean) };
  // Stifle folds forward, elbow folds back.
  const mid = hind ? foldJoint(root, heel, 27, 29, 1) : foldJoint(root, heel, 27, 27, -1);
  const joints: Joint[] = hind
    ? [[root.x - 4, root.y - 5, 25], [root.x - 2, root.y + 8, 23], [mid.x - 5, mid.y + 1, 13], [heel.x, heel.y, 6], [foot.x - 1, foot.y, 6]]
    : [[root.x, root.y - 6, 16], [mid.x + 1, mid.y, 11], [heel.x, heel.y, 6.8], [foot.x - 1, foot.y, 5.8]];

  const pts = softLimb(joints);
  const paw = (grow: number) => {
    const shape = new Path2D();
    shape.ellipse(foot.x + 3.5 * Math.cos(f.paw), foot.y + 0.6 + 3.5 * Math.sin(f.paw), (hind ? 10.5 : 9.8) + grow, 6.2 + grow, f.paw, 0, Math.PI * 2);
    return shape;
  };
  if (near) {
    // The outline fades in down the leg, so the thigh melts into the flank.
    const ink = ctx.createLinearGradient(0, root.y - (hind ? 14 : 4), 0, root.y + (hind ? 6 : 22));
    ink.addColorStop(0, fadeInk(style.ink));
    ink.addColorStop(1, style.ink);
    ctx.fillStyle = ink;
    const edge = limbEdge(pts, 1.2);
    edge.addPath(paw(1.2));
    ctx.fill(edge);
  }
  ctx.fillStyle = fill;
  ctx.fill(paw(0));
  ctx.strokeStyle = fill;
  ctx.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) {
    ctx.lineWidth = pts[i - 1][2] + pts[i][2];
    ctx.beginPath();
    ctx.moveTo(pts[i - 1][0], pts[i - 1][1]);
    ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
  if (near) {
    ctx.save();
    ctx.translate(foot.x, foot.y);
    ctx.rotate(f.paw);
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const tx of [4.5, 8.5]) {
      ctx.moveTo(tx, 6);
      ctx.quadraticCurveTo(tx - 1, 4.2, tx + 0.2, 2.8);
    }
    ctx.stroke();
    ctx.restore();
  }
}

/** The cat in profile. Returns the head centre (world units) for effects that follow the head. */
export function drawWalkingCat2D(ctx: CanvasRenderingContext2D, pose: WalkCatPose, style: WalkCatStyle): Vec {
  const run = pose.run;
  const mv = pose.moving;
  const cyc = pose.phase * Math.PI * 2;
  // A walking cat vaults over whichever leg is loaded: the withers and the croup each rise
  // twice a cycle, and take turns, while the head stays level. A run rocks as a whole.
  const wk = mv * (1 - run);
  const withers = -Math.cos(2 * cyc - 0.08 * Math.PI) * 1.7 * wk;
  const croup = Math.cos(2 * cyc - 0.28 * Math.PI) * 1.5 * wk;
  const bob = Math.cos(cyc) * 4 * run * mv;
  const flex = Math.sin(cyc) * 8 * run * mv;
  const breathe = Math.sin(pose.time * 2.1) * 0.8 * (1 - mv);
  const crouch = 5 * run * mv;

  ctx.save();
  ctx.translate(pose.x, pose.groundY);
  const stand = pose.turn;
  const sit = 1 - stand;
  const morph = (a: number, b: number) => a * sit + b * stand;
  ctx.scale(pose.facing, 1);

  const bodyY = morph(-64, -77 + bob + crouch);
  const shoulder = { x: 16 + 24 * stand + flex * 0.5, y: bodyY + 10 + withers };
  const hip = { x: -18 - 22 * stand - flex * 0.5, y: bodyY + 8 + croup };

  // The legs stand under the chest and the rump, not under the belly.
  const foreLeg = { x: shoulder.x + 15 * stand, y: shoulder.y };
  const hindLeg = { x: hip.x - 7 * stand, y: hip.y };

  ctx.save();

  for (const spec of LEGS) {
    if (spec.near) continue;
    drawLeg(ctx, spec, pose, spec.hind ? { x: hindLeg.x + 6, y: hip.y } : { x: foreLeg.x + 3, y: shoulder.y }, style);
  }

  // Tail: carried up and loosely curled while walking, streaming back on a run. The sway starts
  // at the root and travels to the tip, so the tip always trails behind.
  const root = { x: hip.x - 27, y: bodyY - 15 + croup };
  const TAIL_N = 16;
  const tail = new Path2D();
  // Start at the seated right hip. On a right turn the tail passes behind the back.
  const side = pose.facing;
  const arc = 4 * stand * sit;
  const seated = (t: number): Vec => {
    const cubic = t < 0.6;
    const u = cubic ? t / 0.6 : (t - 0.6) / 0.4;
    const v = 1 - u;
    return cubic
      ? { x: side * (46 * v ** 3 + 189 * v * v * u + 216 * v * u * u + 82 * u ** 3),
          y: -33 * v ** 3 - 96 * v * v * u - 129 * v * u * u - 52 * u ** 3 }
      : { x: side * (82 * v * v + 192 * v * u + 110 * u * u), y: -52 * v * v - 128 * v * u - 64 * u * u };
  };
  let tx = root.x + 8;
  let ty = root.y + 6;
  for (let i = 0; i <= TAIL_N; i++) {
    const t = i / TAIL_N;
    const from = seated(t);
    const x = morph(from.x, tx);
    const y = morph(from.y, ty) - 10 * arc * t;
    if (i) tail.lineTo(x, y);
    else tail.moveTo(x, y);
    // Heading, measured from straight back towards straight up.
    const walkA = 0.35 + 1.45 * smooth(t * 2.1) - 0.75 * smooth((t - 0.55) / 0.45);
    const runA = 0.12 + 0.3 * Math.sin(t * 2.6);
    const sway = (0.05 + 0.2 * t) * Math.sin(pose.time * 1.9 - t * 2.2)
      + (0.03 + 0.13 * t) * mv * Math.sin(cyc * (1 + run) - 1 - t * 2.4);
    const a = walkA + (runA - walkA) * run + sway;
    tx -= (94 / TAIL_N) * Math.cos(a);
    ty -= (94 / TAIL_N) * Math.sin(a);
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 17.5;
  ctx.stroke(tail);
  ctx.strokeStyle = style.points ?? style.fur;
  ctx.lineWidth = 15.5;
  ctx.stroke(tail);

  // Body: full chest, level back with a slight dip behind the withers, tucked-up flank.
  const top = bodyY - 38 - 36 * sit;
  const belly = bodyY + 33 + 21 * sit;
  const body = new Path2D();
  body.moveTo(shoulder.x + 30 + 10 * sit, bodyY - 4 + 18 * sit);
  body.bezierCurveTo(shoulder.x + 26, top - 8 + withers * 1.8, shoulder.x - 8, top + 1.5 * stand + withers * 0.5 + flex * 0.1, (shoulder.x + hip.x) / 2, top + 1 + 2 * stand);
  body.bezierCurveTo(hip.x + 12, top + 2 * stand + croup * 0.6 - flex * 0.1, hip.x - 31 - 3 * sit, top - 1 - 3 * sit + croup * 1.8, hip.x - 36 - 7 * sit, bodyY + 1 + 19 * sit);
  body.bezierCurveTo(hip.x - 38, belly - 8 + 14 * sit, hip.x - 18 + 8 * sit, belly + 2 + 6 * sit, hip.x + 12, belly + 2 - 3 * stand);
  body.bezierCurveTo(hip.x + 32, belly - 2 - 1 * stand + flex * 0.15, shoulder.x - 24, belly - 1 * stand, shoulder.x - 6, belly + 6);
  body.bezierCurveTo(shoulder.x + 16, belly + 10, shoulder.x + 34 + 18 * sit, bodyY + 16 + 35 * sit, shoulder.x + 30 + 10 * sit, bodyY - 4 + 18 * sit);
  body.closePath();
  ctx.fillStyle = style.fur;
  ctx.fill(body);
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 1.3;
  ctx.stroke(body);

  for (const spec of LEGS) {
    if (!spec.near) continue;
    drawLeg(ctx, spec, pose, spec.hind ? hindLeg : foreLeg, style);
  }
  ctx.restore();

  // Head: big and round like the seated cat, carried just forward of the chest.
  const look = pose.look;
  const sniff = pose.sniff;
  const headBob = -bob * 0.65 + withers * 0.3;
  const head = {
    x: morph(pose.seatedHead?.x ?? 0, 62 + flex * .22 + 1.2 * wk * Math.sin(2 * cyc) + 8 * run + 6 * sniff),
    y: morph(pose.seatedHead?.y ?? -151, bodyY - 44 + 12 * run + headBob + 30 * sniff + breathe),
  };
  if (pose.headless) {
    // Front of the chest under the borrowed head, so its neck line has something to sit on.
    ctx.save();
    ctx.translate(head.x, head.y);
    const bib = new Path2D();
    bib.ellipse(-8, 42, 39, 34, 0, 0, Math.PI * 2);
    ctx.fillStyle = style.fur;
    ctx.fill(bib);
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.ellipse(-8, 42, 39, 34, 0, 0.12 * Math.PI, 0.62 * Math.PI);
    ctx.stroke();
    if (style.collar) {
      ctx.strokeStyle = style.collar;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-44, 28);
      ctx.quadraticCurveTo(0, 44, 44, 28);
      ctx.stroke();
      ctx.fillStyle = '#e8c35a';
      ctx.beginPath();
      ctx.arc(0, 41, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    return { x: pose.x + pose.facing * head.x, y: pose.groundY + head.y };
  }

  ctx.save();
  ctx.translate(head.x, head.y);
  ctx.rotate(-0.08 * run + 0.22 * sniff);
  // The face stays square to the viewer like the seated cat; it is mirrored back by the
  // body's flip, so undo that here.
  ctx.scale(pose.facing, 1);
  const hw = 50;
  const hh = 42;
  const ear = (side: number) => {
    const back = 8 * run;
    ctx.beginPath();
    ctx.moveTo(side * 12, -hh * 0.78);
    ctx.quadraticCurveTo(side * (26 + back), -hh - 24 + back, side * (34 + back * 0.5), -hh - 30 + back);
    ctx.quadraticCurveTo(side * 46, -hh - 4, side * 46, -hh * 0.36);
    ctx.closePath();
    ctx.fillStyle = style.points ?? style.fur;
    ctx.fill();
    ctx.strokeStyle = style.ink;
    ctx.lineWidth = 1.2;
    ctx.stroke();
  };
  if (style.collar) {
    // Drawn before the head so only the band below the chin shows.
    ctx.strokeStyle = style.collar;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hw * 0.6, hh * 0.5);
    ctx.quadraticCurveTo(0, hh + 19, hw * 0.6, hh * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#e8c35a';
    ctx.beginPath();
    ctx.arc(0, hh + 14, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ear(-1);
  ear(1);
  ctx.beginPath();
  ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
  ctx.fillStyle = style.fur;
  ctx.fill();
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.ellipse(0, 0, hw, hh, 0, -0.97 * Math.PI, -0.03 * Math.PI);
  ctx.stroke();

  // Same eye spacing and size as the seated cat; the pupils lead the way.
  const eyeY = -3;
  const lead = 3.2 * pose.facing * (1 - pose.look * 0.6);
  for (const ex of [-23, 23]) {
    const rx = 14.8;
    const ry = Math.max(1, 13.4 * (1 - pose.blink));
    if (pose.blink > 0.7) {
      ctx.strokeStyle = style.eye;
      ctx.lineWidth = 2.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - 13.5, eyeY - 0.5);
      ctx.quadraticCurveTo(ex, eyeY + 5.2, ex + 13.5, eyeY - 0.5);
      ctx.stroke();
      continue;
    }
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = style.eye;
    ctx.fill();
    ctx.clip();
    const px = ex + lead;
    ctx.beginPath();
    ctx.ellipse(px, eyeY + 0.5, 5.2 + 2.4 * run, ry * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = style.pupil;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px - 3.2, eyeY - ry * 0.4, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fill();
    ctx.restore();
  }
  const nose = { x: 0, y: 13 };
  ctx.fillStyle = style.points ? '#9c6f6a' : 'rgba(210,212,216,0.5)';
  ctx.beginPath();
  ctx.moveTo(nose.x - 3.2, nose.y - 2);
  ctx.lineTo(nose.x + 3.2, nose.y - 2);
  ctx.lineTo(nose.x, nose.y + 1.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    for (const dy of [-1, 3.5]) {
      ctx.moveTo(side * (hw - 14), nose.y + 4 + dy);
      ctx.lineTo(side * (hw + 10), nose.y + dy * 2.2);
    }
  }
  ctx.stroke();

  ctx.restore();

  ctx.restore();
  return { x: pose.x + pose.facing * head.x, y: pose.groundY + head.y };
}
