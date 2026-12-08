import { SAVE_KEY } from '@/config/game';

/** Minimal storage interface so the save system is testable in Node. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BestEntry {
  coins: number;
  score: number;
}

export interface SaveData {
  version: 1;
  /** Level ids the player may enter. */
  unlocked: string[];
  /** Level ids the player has completed. */
  completed: string[];
  /** Personal bests per level id. */
  best: Record<string, BestEntry>;
}

const DEFAULT_UNLOCKED = ['1-1'];

function defaultSave(): SaveData {
  return { version: 1, unlocked: [...DEFAULT_UNLOCKED], completed: [], best: {} };
}

function detectStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Progress persistence. Deliberately boring: one JSON blob, one version field.
 *
 * If you add fields later, bump `version` and extend `migrate()` so old saves
 * keep working instead of silently resetting a participant's progress.
 */
export class SaveManager {
  private data: SaveData;

  constructor(private storage: StorageLike | null = detectStorage()) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.storage) return defaultSave();
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return this.migrate(JSON.parse(raw) as Partial<SaveData>);
    } catch {
      return defaultSave();
    }
  }

  private migrate(raw: Partial<SaveData>): SaveData {
    if (raw.version !== 1) return defaultSave();
    const best = raw.best && typeof raw.best === 'object' ? raw.best : {};
    const completed = Array.isArray(raw.completed)
      ? [...new Set(raw.completed.filter((id): id is string => typeof id === 'string'))]
      : Object.keys(best);
    return {
      version: 1,
      unlocked:
        Array.isArray(raw.unlocked) && raw.unlocked.length > 0
          ? [...new Set([...DEFAULT_UNLOCKED, ...raw.unlocked])]
          : [...DEFAULT_UNLOCKED],
      completed,
      best,
    };
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode / quota — progress simply will not persist.
    }
  }

  get snapshot(): SaveData {
    return {
      version: this.data.version,
      unlocked: [...this.data.unlocked],
      completed: [...this.data.completed],
      best: { ...this.data.best },
    };
  }

  isUnlocked(levelId: string): boolean {
    return this.data.unlocked.includes(levelId);
  }

  isCompleted(levelId: string): boolean {
    return this.data.completed.includes(levelId);
  }

  completedCount(): number {
    return this.data.completed.length;
  }

  unlock(levelId: string): void {
    if (this.isUnlocked(levelId)) return;
    this.data.unlocked.push(levelId);
    this.persist();
  }

  /** Unlock every provided level id (used by the Level Select judge shortcut). */
  unlockAll(levelIds: string[]): void {
    let changed = false;
    for (const id of levelIds) {
      if (!this.isUnlocked(id)) {
        this.data.unlocked.push(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  bestFor(levelId: string): BestEntry | undefined {
    return this.data.best[levelId];
  }

  recordBest(levelId: string, entry: BestEntry): void {
    const previous = this.data.best[levelId];
    this.data.best[levelId] = {
      coins: Math.max(previous?.coins ?? 0, entry.coins),
      score: Math.max(previous?.score ?? 0, entry.score),
    };
    if (!this.data.unlocked.includes(levelId)) {
      this.data.unlocked.push(levelId);
    }
    if (!this.data.completed.includes(levelId)) {
      this.data.completed.push(levelId);
    }
    this.persist();
  }

  reset(): void {
    this.data = defaultSave();
    this.persist();
  }
}

export const save = new SaveManager();
