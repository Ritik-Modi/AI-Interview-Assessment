// Pure picking step of the problem selector (lib/services/problem-selector.ts).
// Unseen problems come first, in random order. When the bank has too few unseen
// problems for the round, it reuses problems the user has seen, oldest first,
// so a round never starts empty.

export function pickProblems<T extends { id: string }>(options: {
  /** Candidate pools in order of preference (e.g. topic match, then any topic). */
  pools: T[][];
  /** Problem ids the user has seen, least recently seen first. */
  seenOldestFirst: string[];
  /** Ids already chosen elsewhere (semantic search); never picked again. */
  exclude?: Iterable<string>;
  count: number;
  random?: () => number;
}): T[] {
  const { pools, seenOldestFirst, count, random = Math.random } = options;
  if (count <= 0) return [];

  const taken = new Set<string>(options.exclude ?? []);
  const seen = new Set(seenOldestFirst);
  const picked: T[] = [];

  for (const pool of pools) {
    const unseen = shuffle(
      pool.filter((p) => !seen.has(p.id) && !taken.has(p.id)),
      random,
    );
    for (const p of unseen) {
      if (picked.length === count) return picked;
      if (taken.has(p.id)) continue;
      taken.add(p.id);
      picked.push(p);
    }
  }

  if (picked.length < count) {
    const byId = new Map<string, T>();
    for (const pool of pools) for (const p of pool) if (!byId.has(p.id)) byId.set(p.id, p);
    for (const id of seenOldestFirst) {
      if (picked.length === count) break;
      const p = byId.get(id);
      if (!p || taken.has(id)) continue;
      taken.add(id);
      picked.push(p);
    }
  }

  return picked;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
