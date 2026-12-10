/**
 * Running uploads a few at a time, and waiting between the attempts.
 */

interface Task {
    id: string;
    run: () => unknown;
}

/** Runs at most `limit` tasks at once, the others wait for their turn in order. */
export class TaskQueue {
    limit: number;
    waiting: Task[] = [];
    active = new Set<Task>();

    /** @param limit - 0 means no limit */
    constructor(limit: number) {
        this.limit = limit > 0 ? limit : Infinity;
    }

    /** Add a task. It starts right away if there is a free slot. */
    add(id: string, run: () => unknown): void {
        this.waiting.push({ id, run });
        this._next();
    }

    isWaiting(id: string): boolean {
        return this.waiting.some((task) => task.id === id);
    }

    /**
     * Drop a task that hasn't started. A running task is stopped by its own
     * means, its slot is free when its promise settles.
     *
     * @returns whether the task was waiting
     */
    remove(id: string): boolean {
        const before = this.waiting.length;

        this.waiting = this.waiting.filter((task) => task.id !== id);

        return this.waiting.length !== before;
    }

    _next(): void {
        while (this.active.size < this.limit && this.waiting.length) {
            const task = this.waiting.shift()!;
            let done: Promise<unknown>;

            this.active.add(task);

            try {
                done = Promise.resolve(task.run());
            } catch (err) {
                done = Promise.reject(err);
            }

            done
                .catch(() => {})
                .finally(() => {
                    this.active.delete(task);
                    this._next();
                });
        }
    }
}

/** Resolves after `ms`, rejects with an `AbortError` as soon as the signal is aborted. */
export function wait(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const abort = () => {
            clearTimeout(timer);
            reject(new DOMException("The wait is canceled", "AbortError"));
        };
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", abort);
            resolve();
        }, ms);

        if (signal?.aborted) {
            return abort();
        }

        signal?.addEventListener("abort", abort, { once: true });
    });
}
