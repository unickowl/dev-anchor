const STORAGE_KEY = 'devanchor_memos';

function defaultBackend() {
  return globalThis.chrome?.storage?.local;
}

export function createMemoStore(backend = defaultBackend()) {
  async function getAll() {
    const result = await backend.get(STORAGE_KEY);
    return result[STORAGE_KEY] ?? [];
  }

  async function saveAll(memos) {
    await backend.set({ [STORAGE_KEY]: memos });
  }

  async function upsert(memo) {
    const memos = await getAll();
    const index = memos.findIndex((m) => m.id === memo.id);
    if (index === -1) memos.push(memo);
    else memos[index] = memo;
    await saveAll(memos);
    return memo;
  }

  async function remove(id) {
    const memos = await getAll();
    await saveAll(memos.filter((m) => m.id !== id));
  }

  return { getAll, saveAll, upsert, remove };
}
