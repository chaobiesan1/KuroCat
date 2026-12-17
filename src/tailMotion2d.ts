// 2D 尻尾の「本物の猫らしい」不定期モーション。
// 複数の動きをランダムな間隔・強さで切り替え、根元→先端へ遅れて伝わる波で振る。

export type TailMotionKind =
  | 'sweep' // ゆったり大きく左右に振る
  | 'swish' // 中くらいの速さでしなる S 字の波
  | 'lash' // イラッとした速い振り
  | 'flick' // 先端だけピクッ
  | 'quiver' // 先端の小刻みな震え（興味・嬉しい）
  | 'curl' // 先端をくるっと持ち上げて「？」の形で止める
  | 'tap' // 尻尾を下ろしてトントン叩く
  | 'lowSway' // 低く下げてゆるく揺らす（リラックス）
  | 'hook' // 立てて先端を手前に折る
  | 'pendulum' // 横へゆっくり払う
  | 'ripple' // S 字のしなりを先まで送る
  | 'tuck' // 足元へ引き寄せる
  | 'still'; // 一瞬ピタッと止まる

interface ActiveMotion {
  kind: TailMotionKind;
  t0: number; // 秒
  dur: number; // 秒
  amp: number; // 先端での振幅 px
  period: number; // 秒
  lag: number; // 根元→先端の位相遅れ rad
  dir: 1 | -1;
}

const WEIGHTS: Array<[TailMotionKind, number]> = [
  ['hook', 14],
  ['pendulum', 16],
  ['ripple', 12],
  ['tuck', 10],
  ['sweep', 18],
  ['swish', 18],
  ['flick', 18],
  ['curl', 10],
  ['quiver', 8],
  ['tap', 8],
  ['lowSway', 8],
  ['lash', 5],
  ['still', 6],
];

const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function pickKind(prev: TailMotionKind | null): TailMotionKind {
  const pool = WEIGHTS.filter(([k]) => k !== prev); // 同じ動きの連続は避ける
  const total = pool.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of pool) {
    r -= w;
    if (r <= 0) return k;
  }
  return pool[0][0];
}

function makeMotion(kind: TailMotionKind, t: number): ActiveMotion {
  const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  switch (kind) {
    case 'hook':
    case 'tuck':
      return { kind, t0: t, dur: rand(2.8, 4.6), amp: rand(0.88, 1), period: rand(1.1, 1.6), lag: 0, dir };
    case 'pendulum':
    case 'ripple': {
      const period = kind === 'pendulum' ? rand(2.6, 3.6) : rand(1.3, 1.9);
      return { kind, t0: t, dur: period * rand(1.2, 2.1), amp: rand(0.8, 1), period, lag: 2.6, dir };
    }
    case 'sweep': {
      const period = rand(1.6, 2.6);
      return { kind, t0: t, dur: period * rand(1, 2.5), amp: rand(14, 22), period, lag: 1.4, dir };
    }
    case 'swish': {
      const period = rand(0.7, 1.0);
      return { kind, t0: t, dur: period * rand(2, 4), amp: rand(10, 16), period, lag: 1.9, dir };
    }
    case 'lash': {
      const period = rand(0.35, 0.5);
      return { kind, t0: t, dur: period * rand(3, 6), amp: rand(12, 18), period, lag: 1.2, dir };
    }
    case 'flick': {
      const period = rand(0.18, 0.26);
      return { kind, t0: t, dur: period * Math.ceil(rand(0.01, 3)), amp: rand(9, 14), period, lag: 0, dir };
    }
    case 'quiver':
      return { kind, t0: t, dur: rand(0.6, 1.2), amp: rand(2.5, 4), period: 1 / rand(6, 9), lag: 0.6, dir };
    case 'curl':
      return { kind, t0: t, dur: rand(2.0, 3.6), amp: rand(18, 26), period: rand(0.9, 1.3), lag: 0, dir };
    case 'tap': {
      const period = rand(0.45, 0.6);
      return { kind, t0: t, dur: 0.5 + period * Math.ceil(rand(1.01, 3)), amp: rand(10, 14), period, lag: 0, dir };
    }
    case 'lowSway': {
      const period = rand(2.2, 3.2);
      return { kind, t0: t, dur: period * rand(1.2, 2.2), amp: rand(10, 14), period, lag: 1.1, dir };
    }
    case 'still':
    default:
      return { kind: 'still', t0: t, dur: rand(0.6, 1.6), amp: 0, period: 1, lag: 0, dir };
  }
}

export class TailMotion2D {
  private cur: ActiveMotion | null = null;
  private prevKind: TailMotionKind | null = null;
  private nextAt = 1.5;
  private lastNow = -1;
  private t = 0;
  private gate = 1;

  /** 1フレームに1回。nowMs は performance.now()、gate は 0..1（0 で他の姿勢を優先して止める） */
  update(nowMs: number, gateTarget: number): void {
    const dt = this.lastNow < 0 ? 0 : Math.min(0.1, Math.max(0, (nowMs - this.lastNow) / 1000));
    this.lastNow = nowMs;
    this.t += dt;
    this.gate += (gateTarget - this.gate) * (1 - Math.exp(-6 * dt));

    if (this.cur && this.t >= this.cur.t0 + this.cur.dur) {
      this.prevKind = this.cur.kind;
      this.cur = null;
      // 不定期: 短い間隔が多めで、ときどき長めに休む
      this.nextAt = this.t + (Math.random() < 0.15 ? rand(2.6, 4.8) : rand(0.25, 1.6));
    }
    if (!this.cur && this.t >= this.nextAt) {
      if (gateTarget > 0.5) {
        this.cur = makeMotion(pickKind(this.prevKind), this.t);
      } else {
        this.nextAt = this.t + rand(0.5, 1.5);
      }
    }
  }

  // Rotate three linked sections instead of pulling the end point away from the hip.
  // Return the three cubic controls relative to the root, shared by paint and hit testing.
  shape(): { mix: number; x1: number; y1: number; x2: number; y2: number; x: number; y: number } | null {
    const m = this.cur;
    if (!m || this.gate < 0.01) return null;
    const age = this.t - m.t0;
    const u = age / m.dur;
    const ph = age * 2 * Math.PI / m.period;
    const wave = (delay: number) => Math.sin(ph - delay) * m.dir * m.amp;
    const mix = smoothstep(0, 0.23, u) * (1 - smoothstep(0.72, 1, u)) * this.gate;
    let a: number, b: number, c: number;
    switch (m.kind) {
      case 'hook':
        a = -0.24 + 0.14 * wave(0);
        b = -1.48 + 0.2 * wave(0.6);
        c = -2.55 + 0.48 * wave(1.3);
        break;
      case 'tuck':
        return { mix, x1: 44, y1: -5, x2: 74, y2: 37, x: 12 + 6 * wave(0.4), y: 37 + 4 * wave(1.1) };
      case 'pendulum':
        a = 0.12 + 0.32 * wave(0);
        b = -0.38 + 0.78 * wave(0.6);
        c = -0.5 + 1.15 * wave(1.25);
        break;
      case 'ripple':
        a = -0.22 + 0.65 * wave(0);
        b = -0.55 + 1.08 * wave(m.lag);
        c = -0.42 + 1.26 * wave(2 * m.lag);
        break;
      default: return null;
    }
    const x1 = 32 * Math.cos(a), y1 = 32 * Math.sin(a);
    const x2 = x1 + 38 * Math.cos(b), y2 = y1 + 38 * Math.sin(b);
    return { mix, x1, y1, x2, y2, x: x2 + 29 * Math.cos(c), y: y2 + 29 * Math.sin(c) };
  }

  /** 尻尾上の位置 w（0=根元, 1=先端）での変位 px。y は下が正。 */
  offset(w: number): { x: number; y: number } {
    const m = this.cur;
    if (!m || m.kind === 'still' || this.gate < 0.01) return { x: 0, y: 0 };
    const local = this.t - m.t0;
    const u = Math.max(0, Math.min(1, local / m.dur));
    const edge = Math.min(0.25, 0.18 / Math.max(0.2, m.dur));
    const env = smoothstep(0, edge, u) * (1 - smoothstep(1 - edge, 1, u)) * this.gate;
    const ph = (local / m.period) * Math.PI * 2;
    const A = m.amp * env;

    switch (m.kind) {
      case 'sweep':
      case 'swish':
      case 'lash': {
        // 根元から遅れて伝わる波。先端ほど大きく、少し遅れる
        const lat = A * w ** 1.3 * Math.sin(ph - w * m.lag) * m.dir;
        return { x: lat * 0.46 - 5 * env * w * w, y: lat * (m.kind === 'lash' ? 1.55 : 1.32) };
      }
      case 'flick': {
        const p = (local % m.period) / m.period;
        const pulse = Math.sin(Math.PI * p) ** 2 * Math.sin(2 * Math.PI * p + 0.75);
        return { x: A * 0.3 * w ** 3 * m.dir, y: -1.65 * A * pulse * w ** 4 * m.dir };
      }
      case 'quiver': {
        const v = A * w ** 2.5 * Math.sin(ph - w * m.lag);
        return { x: v * 0.5, y: v };
      }
      case 'curl': {
        // 持ち上げて止め、先だけゆっくり揺らす
        const hold = smoothstep(0, 0.22, u) * (1 - smoothstep(0.78, 1, u)) * this.gate;
        const wig = Math.sin(ph) * 3 * w ** 3 * hold;
        return { x: -m.amp * 0.4 * w ** 2 * hold + wig, y: -m.amp * w ** 2 * hold };
      }
      case 'tap': {
        // 下げてから、トン・トンと机を叩く
        const lower = smoothstep(0, 0.15, u) * (1 - smoothstep(0.85, 1, u)) * this.gate;
        const beat = local < 0.25 ? 0 : Math.max(0, Math.sin(((local - 0.25) / m.period) * Math.PI * 2));
        return { x: -7 * w ** 2 * lower, y: (46 - beat * m.amp * 1.2) * w ** 2 * lower };
      }
      case 'lowSway': {
        const lat = A * 0.5 * w ** 1.3 * Math.sin(ph - w * m.lag) * m.dir;
        return { x: lat * 0.4, y: A * w ** 2 + lat };
      }
      default:
        return { x: 0, y: 0 };
    }
  }

  /** メニューから指定の動きをすぐ再生（大文字小文字は区別しない） */
  force(kindName: string): boolean {
    const kind = WEIGHTS.map(([k]) => k).find((k) => k.toLowerCase() === kindName.toLowerCase());
    if (!kind) return false;
    this.cur = makeMotion(kind, this.t);
    this.gate = 1;
    return true;
  }

  /** 動いている間は描画エンジンの省電力間引きを止めるために使う */
  get isMoving(): boolean {
    return this.cur !== null && this.cur.kind !== 'still' && this.gate > 0.01;
  }

  get currentKind(): TailMotionKind | null {
    return this.cur?.kind ?? null;
  }
}
