const STORAGE_KEY = 'devanchor_memos';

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
    mutationChain = mutationChain.then(async () => {
      await backend.set({ [STORAGE_KEY]: memos });
    });
    return mutationChain;
  }

  async function upsert(memo) {
    // Serialize this operation in the mutation chain
    return (mutationChain = mutationChain.then(async () => {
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
    return (mutationChain = mutationChain.then(async () => {
      const memos = await getAll();
      await backend.set({ [STORAGE_KEY]: memos.filter((m) => m.id !== id) });
    }));
  }

  return { getAll, saveAll, upsert, remove };
}
