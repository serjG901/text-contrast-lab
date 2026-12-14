export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type StorageResult<T> =
  | {
      readonly ok: true;
      readonly value: T;
    }
  | {
      readonly ok: false;
    };

export interface SafeStorage {
  read(key: string): StorageResult<string | null>;
  write(key: string, value: string): StorageResult<void>;
  remove(key: string): StorageResult<void>;
}

/**
 * Access is deferred until each operation.
 * Merely constructing this adapter does not touch browser storage.
 */
export function createSafeStorage(access: () => StoragePort): SafeStorage {
  return {
    read(key) {
      try {
        return {
          ok: true,
          value: access().getItem(key),
        };
      } catch {
        return { ok: false };
      }
    },

    write(key, value) {
      try {
        access().setItem(key, value);

        return {
          ok: true,
          value: undefined,
        };
      } catch {
        return { ok: false };
      }
    },

    remove(key) {
      try {
        access().removeItem(key);

        return {
          ok: true,
          value: undefined,
        };
      } catch {
        return { ok: false };
      }
    },
  };
}
