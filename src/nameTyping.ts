/**
 * Notices the cat's name being typed. Only how many letters of the name have matched is kept,
 * never what was typed. Key codes carry no case, so "mimi" and "MIMI" are the same.
 * Works for names made of A-Z and 0-9; other names simply never match.
 */
export class NameTypingWatcher {
  private name = '';
  private matched = 0;
  private lastKeyAt = -Infinity;
  private lastCallAt = -Infinity;

  constructor(
    private readonly cooldownMs = 5000,
    private readonly maxGapMs = 1500,
  ) {}

  /** True when this key completes the name and the cooldown has passed. */
  public key(vk: number, rawName: string, now: number): boolean {
    // Shift and Caps Lock only change the case.
    if (vk === 0x10 || vk === 0xa0 || vk === 0xa1 || vk === 0x14) return false;
    const name = rawName.toUpperCase().replace(/[\s._-]/g, '');
    if (name !== this.name || now - this.lastKeyAt > this.maxGapMs) this.matched = 0;
    this.name = name;
    this.lastKeyAt = now;
    if (!/^[A-Z0-9]{2,}$/.test(name)) return false;

    const code = vk >= 0x60 && vk <= 0x69 ? vk - 0x30 : vk;
    const isChar = (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5a);
    if (!isChar) {
      this.matched = 0;
      return false;
    }
    // Longest start of the name that the latest keys end with ("mmimi" still finds "mimi").
    const typed = name.slice(0, this.matched) + String.fromCharCode(code);
    let n = Math.min(typed.length, name.length);
    while (n > 0 && !typed.endsWith(name.slice(0, n))) n--;
    this.matched = n;
    if (n < name.length) return false;
    this.matched = 0;
    if (now - this.lastCallAt < this.cooldownMs) return false;
    this.lastCallAt = now;
    return true;
  }

  public reset(): void {
    this.matched = 0;
  }
}
