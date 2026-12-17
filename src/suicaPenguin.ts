type Point = { x: number; y: number };

export interface SuicaWingPose {
  tip: Point;
  extension: number;
}

export interface SuicaPenguinPose {
  centerX: number;
  floorY: number;
  gazeX: number;
  gazeY: number;
  typingLean: number;
  blink: number;
  smile: boolean;
  left: SuicaWingPose | null;
  right: SuicaWingPose | null;
  /** World Y of the keyboard's top edge; the belly is redrawn over the flippers above it. */
  frontClipY?: number;
}

const ink = '#141414';
const paper = '#fff';
const scale = 1.48;
const faceCenter = { x: 63, y: 30 };

function fill(ctx: CanvasRenderingContext2D, color: string, path: (ctx: CanvasRenderingContext2D) => void): void {
  ctx.beginPath();
  path(ctx);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function feet(ctx: CanvasRenderingContext2D): void {
  for (const mirror of [false, true]) {
    ctx.save();
    if (mirror) {
      ctx.translate(126, 0);
      ctx.scale(-1, 1);
    }
    fill(ctx, ink, (p) => {
      p.moveTo(42, 132);
      p.bezierCurveTo(43, 136, 42, 139, 39, 142);
      p.bezierCurveTo(35, 144, 32, 147, 37, 147);
      p.quadraticCurveTo(39, 147, 41, 145);
      p.quadraticCurveTo(37, 150, 41, 150);
      p.quadraticCurveTo(44, 150, 45, 146);
      p.quadraticCurveTo(44, 150, 48, 149);
      p.bezierCurveTo(52, 146, 51, 140, 51, 134);
    });
    ctx.restore();
  }
}

function eye(ctx: CanvasRenderingContext2D, x: number, y: number, pose: SuicaPenguinPose): void {
  if (pose.smile || pose.blink > 0.68) {
    ctx.beginPath();
    ctx.strokeStyle = paper;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.55;
    const rise = pose.smile ? 4.4 : -0.5;
    ctx.moveTo(x - 3.5, y + 0.8);
    ctx.bezierCurveTo(x - 1.9, y - rise, x + 2, y - rise, x + 3.5, y + 0.8);
    ctx.stroke();
    return;
  }

  fill(ctx, paper, (p) => p.ellipse(x, y, 4, 3.8, -0.1, 0, 2 * Math.PI));
  const gazeY = Math.min(1, pose.gazeY + pose.typingLean * 0.42);
  fill(ctx, ink, (p) => p.ellipse(x + pose.gazeX * 1.3, y + gazeY * 1.1, 2.5, 2.45, 0, 0, 2 * Math.PI));
}

function beak(ctx: CanvasRenderingContext2D, smile: boolean): void {
  ctx.save();
  ctx.translate(63, 31.8);
  ctx.scale(0.73, 0.76);
  ctx.translate(-60.5, -46.3);
  fill(ctx, paper, (p) => {
    p.moveTo(52, 45);
    p.bezierCurveTo(52, 40.8, 57.4, 39.7, 61, 40);
    p.bezierCurveTo(65.6, 40.2, 69.9, 43.2, 68.6, 47.2);
    p.bezierCurveTo(67.3, 51.3, 61.6, 53.6, 57.1, 51.8);
    p.bezierCurveTo(54.5, 50.9, 51.7, 48.2, 52, 45);
  });
  if (smile) {
    ctx.beginPath();
    ctx.ellipse(60.5, 46.3, 4.8, 3.9, 0, 0, 2 * Math.PI);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    return;
  }
  fill(ctx, ink, (p) => {
    p.moveTo(54.5, 44.8);
    p.bezierCurveTo(58.3, 46, 62.3, 46.7, 66.4, 44.2);
    p.quadraticCurveTo(67.8, 43.9, 66.8, 45.9);
    p.bezierCurveTo(63.7, 50.1, 56, 49.6, 54.5, 44.8);
  });
  ctx.restore();
}

function offset(a: Point, b: Point, width: number): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.max(1, Math.hypot(dx, dy));
  return { x: -dy / length * width, y: dx / length * width };
}

function reachingWing(
  ctx: CanvasRenderingContext2D, shoulder: Point, end: Point, side: number, extension: number,
): void {
  const dx = end.x - shoulder.x;
  const dy = end.y - shoulder.y;
  const bend = Math.min(18, Math.hypot(dx, dy) * 0.27) * Math.min(1, extension * 3);
  const elbow = { x: shoulder.x + dx * 0.42 + side * bend, y: shoulder.y + dy * 0.45 };
  const upper = offset(shoulder, elbow, 7);
  const upperElbow = offset(shoulder, elbow, 5.7);
  const lowerElbow = offset(elbow, end, 5.4);
  const lower = offset(elbow, end, 2.6);

  fill(ctx, ink, (p) => {
    p.moveTo(shoulder.x + upper.x, shoulder.y + upper.y);
    p.quadraticCurveTo(
      elbow.x + upperElbow.x, elbow.y + upperElbow.y,
      elbow.x * 0.82 + end.x * 0.18 + lowerElbow.x, elbow.y * 0.82 + end.y * 0.18 + lowerElbow.y,
    );
    // Rounded flipper tip: tangent-matched sides into a small cap instead of a point.
    const len = Math.max(1, Math.hypot(end.x - elbow.x, end.y - elbow.y));
    const dir = { x: (end.x - elbow.x) / len, y: (end.y - elbow.y) / len };
    const n = { x: -dir.y, y: dir.x };
    const r = 3.4;
    const tc = { x: end.x - dir.x * r, y: end.y - dir.y * r };
    p.quadraticCurveTo(
      tc.x + n.x * r - dir.x * r * 1.6, tc.y + n.y * r - dir.y * r * 1.6,
      tc.x + n.x * r, tc.y + n.y * r,
    );
    p.arc(tc.x, tc.y, r, Math.atan2(n.y, n.x), Math.atan2(-n.y, -n.x), true);
    p.quadraticCurveTo(
      tc.x - n.x * r - dir.x * r * 1.6, tc.y - n.y * r - dir.y * r * 1.6,
      elbow.x * 0.82 + end.x * 0.18 - lowerElbow.x, elbow.y * 0.82 + end.y * 0.18 - lowerElbow.y,
    );
    p.quadraticCurveTo(
      elbow.x - upperElbow.x, elbow.y - upperElbow.y, shoulder.x - upper.x, shoulder.y - upper.y,
    );
    // Round the armpit: close around the back of the shoulder instead of a flat cut.
    p.arc(
      shoulder.x, shoulder.y, Math.hypot(upper.x, upper.y),
      Math.atan2(-upper.y, -upper.x), Math.atan2(upper.y, upper.x), true,
    );
  });
}

function restingWings(ctx: CanvasRenderingContext2D, pose: SuicaPenguinPose): void {
  const wings = [pose.left, pose.right];
  for (let side = 0; side < wings.length; side += 1) {
    if (wings[side]) continue;
    ctx.save();
    if (side === 1) {
      ctx.translate(126, 0);
      ctx.scale(-1, 1);
    }
    fill(ctx, ink, (p) => {
      p.moveTo(42, 50);
      p.bezierCurveTo(32, 56, 24, 73, 22, 89);
      p.bezierCurveTo(21, 99, 22, 108, 25, 110);
      p.bezierCurveTo(30, 110, 33, 93, 36, 83);
      p.quadraticCurveTo(40, 68, 47, 55);
    });
    ctx.restore();
  }
}

function localPoint(point: Point, pose: SuicaPenguinPose): Point {
  return {
    x: (point.x - pose.centerX) / scale + 63,
    y: (point.y - pose.floorY) / scale + 149,
  };
}

export function drawSuicaPenguin(ctx: CanvasRenderingContext2D, pose: SuicaPenguinPose, handsOnly = false): void {
  const baseY = pose.floorY - 149 * scale;
  const faceShift = pose.gazeX * 1.6;
  const headDip = pose.typingLean * 3.3;
  const leftShoulder = { x: 41, y: 57 };
  const rightShoulder = { x: 85, y: 57 };

  ctx.save();
  ctx.translate(pose.centerX - 63 * scale, baseY);
  ctx.scale(scale, scale);

  if (handsOnly) {
    if (pose.left) reachingWing(ctx, leftShoulder, localPoint(pose.left.tip, pose), -1, pose.left.extension);
    if (pose.right) reachingWing(ctx, rightShoulder, localPoint(pose.right.tip, pose), 1, pose.right.extension);
    // White belly in front of a flipper root only when that flipper reaches outward (e.g. to the mouse).
    // Reaching inward across the belly (typing) the flipper stays fully in front, so nothing is cut.
    if (pose.frontClipY !== undefined) {
      const clipY = localPoint({ x: pose.centerX, y: pose.frontClipY }, pose).y;
      const sides: [SuicaWingPose | null, Point, number][] = [[pose.left, leftShoulder, -1], [pose.right, rightShoulder, 1]];
      for (const [wing, shoulder, side] of sides) {
        if (!wing || (localPoint(wing.tip, pose).x - shoulder.x) * side <= 0) continue;
        ctx.save();
        ctx.beginPath();
        if (side < 0) ctx.rect(0, 0, 63, clipY);
        else ctx.rect(63, 0, 63, clipY);
        ctx.clip();
        fill(ctx, paper, bibPath);
        ctx.restore();
      }
    }
    ctx.restore();
    return;
  }

  feet(ctx);
  restingWings(ctx, pose);
  // Use the official frontal proportions: a small head, continuous neck and long white bib.
  // The shoulders and feet stay fixed while the face and flippers move.
  fill(ctx, ink, (p) => {
    p.moveTo(63, 8 + headDip);
    p.bezierCurveTo(77, 8 + headDip, 84, 17 + headDip, 84, 28 + headDip * 0.5);
    p.bezierCurveTo(84, 34, 82, 37, 84, 41);
    p.bezierCurveTo(90, 53, 96, 66, 96, 82);
    p.bezierCurveTo(99, 101, 94, 116, 88, 126);
    p.bezierCurveTo(85, 132, 86, 137, 81, 139);
    p.bezierCurveTo(75, 142, 74, 135, 70, 133);
    p.bezierCurveTo(66, 134, 60, 134, 56, 133);
    p.bezierCurveTo(52, 135, 51, 142, 45, 139);
    p.bezierCurveTo(40, 137, 41, 132, 38, 126);
    p.bezierCurveTo(32, 116, 27, 101, 30, 82);
    p.bezierCurveTo(30, 66, 36, 53, 42, 41);
    p.bezierCurveTo(44, 37, 42, 34, 42, 28 + headDip * 0.5);
    p.bezierCurveTo(42, 17 + headDip, 49, 8 + headDip, 63, 8 + headDip);
  });

  fill(ctx, paper, bibPath);

  ctx.translate(faceCenter.x + faceShift, faceCenter.y + pose.gazeY + headDip);
  ctx.translate(-faceCenter.x, -faceCenter.y);
  eye(ctx, 52.3, 25.3, pose);
  eye(ctx, 73.7, 25.3, pose);
  beak(ctx, pose.smile);
  ctx.restore();
}

function bibPath(p: CanvasRenderingContext2D): void {
    p.moveTo(46, 41);
    p.bezierCurveTo(54, 46, 72, 46, 80, 41);
    p.bezierCurveTo(87, 55, 91, 69, 92, 82);
    p.bezierCurveTo(94, 100, 89, 114, 84, 125);
    p.bezierCurveTo(82, 131, 82, 136, 79, 137);
    p.quadraticCurveTo(76, 138, 73, 132);
    p.quadraticCurveTo(70, 130, 73, 128);
    p.quadraticCurveTo(63, 132.8, 53, 128);
    p.quadraticCurveTo(56, 130, 53, 132);
    p.quadraticCurveTo(50, 138, 47, 137);
    p.bezierCurveTo(44, 136, 44, 131, 42, 125);
    p.bezierCurveTo(37, 114, 32, 100, 34, 82);
    p.bezierCurveTo(35, 69, 39, 55, 46, 41);
}
