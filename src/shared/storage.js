export const MEMOS_STORAGE_KEY = 'devanchor_memos';
const STORAGE_KEY = MEMOS_STORAGE_KEY;

function defaultBackend() {
  return globalThis.chrome?.storage?.local;
}

export function createMemoStore(backend = defaultBackend()) {
  // Internal promise chain to serialize all mutations
  // This ensures that upsert, remove, and saveAll calls queue instead of racing
  let mutationChain = Promise.resolve();

  async function getAll() {
    const result = await backend.get(STORAGE_KEY);
    return result[STORAGE_KEY] ?? [];
  }

  async function saveAll(memos) {
    // Serialize this operation in the mutation chain
    // Use .catch(() => {}) before the operation to prevent chain poisoning:
    // If a previous operation failed, this resets the chain so we can still run.
    // The returned promise still reflects THIS operation's outcome.
    mutationChain = mutationChain
      .catch(() => {}) // Reset chain on any previous failure
      .then(async () => {
        await backend.set({ [STORAGE_KEY]: memos });
      });
    return mutationChain;
  }

  async function upsert(memo) {
    // Serialize this operation in the mutation chain
    // Use .catch(() => {}) before the operation to prevent chain poisoning:
    // If a previous operation failed, this resets the chain so we can still run.
    // The returned promise still reflects THIS operation's outcome.
    return (mutationChain = mutationChain
      .catch(() => {}) // Reset chain on any previous failure
      .then(async () => {
        const memos = await getAll();
        const index = memos.findIndex((m) => m.id === memo.id);
        if (index === -1) memos.push(memo);
        else memos[index] = memo;
        await backend.set({ [STORAGE_KEY]: memos });
        return memo;
      }));
  }

  async function remove(id) {
    // Serialize this operation in the mutation chain
    // Use .catch(() => {}) before the operation to prevent chain poisoning:
    // If a previous operation failed, this resets the chain so we can still run.
    // The returned promise still reflects THIS operation's outcome.
    return (mutationChain = mutationChain
      .catch(() => {}) // Reset chain on any previous failure
      .then(async () => {
        const memos = await getAll();
        await backend.set({ [STORAGE_KEY]: memos.filter((m) => m.id !== id) });
      }));
  }

  return { getAll, saveAll, upsert, remove };
}
