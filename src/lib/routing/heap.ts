/**
 * Binary min-heap priority queue for Dijkstra's algorithm.
 * Supports O(log n) push and pop.
 */
export class MinHeap<T> {
  private readonly items: Array<{ priority: number; value: T }> = [];

  /** Number of elements currently in the heap. */
  public get size(): number {
    return this.items.length;
  }

  /** Returns true when the heap has no elements. */
  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  /** Inserts an item with the given numeric priority. */
  public push(priority: number, value: T): void {
    this.items.push({ priority, value });
    this.bubbleUp(this.items.length - 1);
  }

  /** Removes and returns the item with the smallest priority, or undefined if empty. */
  public pop(): { priority: number; value: T } | undefined {
    if (this.items.length === 0) {
      return undefined;
    }
    const top = this.items[0];
    const last = this.items.pop();
    if (this.items.length > 0 && last !== undefined) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private bubbleUp(index: number): void {
    let idx = index;
    while (idx > 0) {
      const parentIdx = (idx - 1) >> 1;
      const current = this.items[idx];
      const parent = this.items[parentIdx];
      if (!current || !parent || current.priority >= parent.priority) {
        break;
      }
      this.items[idx] = parent;
      this.items[parentIdx] = current;
      idx = parentIdx;
    }
  }

  private sinkDown(index: number): void {
    let idx = index;
    const length = this.items.length;
    while (true) {
      const leftIdx = (idx << 1) + 1;
      const rightIdx = leftIdx + 1;
      let smallestIdx = idx;

      const smallest = this.items[smallestIdx];
      const left = this.items[leftIdx];
      const right = this.items[rightIdx];

      if (leftIdx < length && left && smallest && left.priority < smallest.priority) {
        smallestIdx = leftIdx;
      }
      const nextSmallest = this.items[smallestIdx];
      if (
        rightIdx < length &&
        right &&
        nextSmallest &&
        right.priority < nextSmallest.priority
      ) {
        smallestIdx = rightIdx;
      }
      if (smallestIdx === idx) {
        break;
      }
      const current = this.items[idx];
      const swapTarget = this.items[smallestIdx];
      if (current && swapTarget) {
        this.items[idx] = swapTarget;
        this.items[smallestIdx] = current;
      }
      idx = smallestIdx;
    }
  }
}
