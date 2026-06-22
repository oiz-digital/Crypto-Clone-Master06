/**
 * Atomic monotonic sequence number generator.
 * Single-threaded in Node.js — no locks needed.
 */
export class SequenceGenerator {
  private counter: number;

  constructor(initial = 0) {
    this.counter = initial;
  }

  next(): number {
    return ++this.counter;
  }

  current(): number {
    return this.counter;
  }

  reset(value = 0): void {
    this.counter = value;
  }
}

export const globalSequence = new SequenceGenerator(Date.now());
export const tradeSequence = new SequenceGenerator(0);
