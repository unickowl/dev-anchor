export function diffImport(existingMemos, importedMemos) {
  const existingById = new Map(existingMemos.map((m) => [m.id, m]));
  const toInsert = [];
  const toUpdate = [];
  const toSkip = [];

  for (const imported of importedMemos) {
    const existing = existingById.get(imported.id);
    if (!existing) {
      toInsert.push(imported);
    } else if (imported.updatedAt > existing.updatedAt) {
      toUpdate.push(imported);
    } else {
      toSkip.push(imported);
    }
  }

  return { toInsert, toUpdate, toSkip };
}
