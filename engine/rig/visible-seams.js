// Pixel ownership is exclusive on the surface. Restore hidden pixels only after this pass.
// Seed points are explicitly authored per continuous piece. Disconnected details can
// have their own seeds. No changes to the input or to unrelated parts.
export function retainSeededRegions(owner, width, height, layers) {
  if (!(owner instanceof Uint8Array) || width * height !== owner.length || !Number.isInteger(width) ||
      !Number.isInteger(height) || width < 1 || height < 1) throw new Error("可见区域网格无效。");
  const keep = new Uint8Array(owner.length), queue = new Uint32Array(owner.length);
  const result = owner.slice(), counts = {};
  const visited = new Set();
  for (const { id, seeds, behind } of layers) {
    if (!Number.isInteger(id) || id < 1 || id > 255 || !Number.isInteger(behind) || behind < 0 ||
        behind > 255 || behind === id || !seeds.length || visited.has(id)) throw new Error("请指定独立的部件、内部取样点和后层。");
    visited.add(id);
    let n = 0;
    function add(i) {
      if (keep[i] || owner[i] !== id) return;
      keep[i] = 1;
      queue[n++] = i;
    }
    for (const [x, y] of seeds) {
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= width || y >= height ||
          owner[y * width + x] !== id) throw new Error(`取样点未落在部件 ${id} 内`);
      add(y * width + x);
    }
    for (let k = 0; k < n; k++) {
      const p = queue[k];
      if (p % width) add(p - 1);
      if (p % width < width - 1) add(p + 1);
      if (p >= width) add(p - width);
      if (p + width < owner.length) add(p + width);
    }
    counts[id] = 0;
    for (let i = 0; i < owner.length; i++) if (owner[i] === id && !keep[i]) {
      result[i] = behind;
      counts[id]++;
    }
  }
  return { owner: result, reassigned: counts };
}
