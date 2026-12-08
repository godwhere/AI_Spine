// Remove a baked neutral checkerboard without redrawing or resizing the art.
// Enclosed light artwork is retained; enclosed background needs agreement with
// the checker pattern independently observed along the top and left edges.
export function clearCheckerboard({ data, width, height }, current) {
  if (width < 16 || height < 16 || data.length !== width * height * 4) throw new Error("图片像素尺寸无效。");
  if (current) {
    if (current.width !== width || current.height !== height) throw new Error("当前立绘与原图尺寸不同，不能重新清理背景。");
    for (let i = 0; i < data.length; i += 4) if (current.data[i + 3] &&
      (current.data[i] !== data[i] || current.data[i + 1] !== data[i + 1] || current.data[i + 2] !== data[i + 2]))
      throw new Error("当前立绘已重绘，不能使用原图替换现有绑定。");
  }
  const histogram = new Uint32Array(256);
  const gray = (i) => {
    const p = i * 4, lo = Math.min(data[p], data[p + 1], data[p + 2]), hi = Math.max(data[p], data[p + 1], data[p + 2]);
    return data[p + 3] >= 250 && hi - lo <= 12 && lo >= 215 ? Math.round((data[p] + data[p + 1] + data[p + 2]) / 3) : -1;
  };
  const border = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  for (const i of border) { const g = gray(i); if (g >= 0) histogram[g]++; }
  const score = (v) => histogram.slice(Math.max(0, v - 4), Math.min(256, v + 5)).reduce((sum, n) => sum + n, 0);
  const peaks = [...histogram.keys()].sort((a, b) => score(b) - score(a));
  const a = peaks[0], b = peaks.find((v) => Math.abs(v - a) >= 12 && score(v) >= border.length * .08);
  if (b === undefined || score(a) < border.length * .08) throw new Error("未识别到双灰度棋盘背景，原画未修改。");
  const low = Math.min(a, b), high = Math.max(a, b), middle = (low + high) / 2;
  const kind = (i) => gray(i) < middle ? 0 : 1;
  if (border.filter((i) => gray(i) >= low - 12).length < border.length * .9) throw new Error("画布边缘不是完整棋盘背景，请保留原图并手动提供透明立绘。");
  const top = Uint8Array.from({ length: width }, (_, x) => kind(x));
  const left = Uint8Array.from({ length: height }, (_, y) => kind(y * width));
  const transitions = (v) => v.reduce((n, value, i) => n + (i > 0 && value !== v[i - 1] ? 1 : 0), 0);
  if (transitions(top) < 2 || transitions(left) < 2) throw new Error("未识别到二维棋盘格，原画未修改。");
  const count = width * height, visited = new Uint8Array(count), queue = new Int32Array(count), output = new Uint8ClampedArray(data);
  const candidate = (i) => gray(i) >= low - 12;
  let removedPixels = 0;
  for (let start = 0; start < count; start++) {
    if (visited[start] || !candidate(start)) continue;
    let head = 0, tail = 1, boundary = false, matches = 0, lowPixels = 0, highPixels = 0;
    queue[0] = start; visited[start] = 1;
    while (head < tail) {
      const i = queue[head++], x = i % width, y = Math.floor(i / width), g = gray(i);
      boundary ||= x === 0 || y === 0 || x === width - 1 || y === height - 1;
      const expected = top[x] ^ left[y] ^ top[0] ? high : low;
      if (Math.abs(g - expected) <= 8) matches++;
      if (g < middle) lowPixels++; else highPixels++;
      for (const next of [x ? i - 1 : -1, x + 1 < width ? i + 1 : -1, y ? i - width : -1, y + 1 < height ? i + width : -1])
        if (next >= 0 && !visited[next] && candidate(next)) { visited[next] = 1; queue[tail++] = next; }
    }
    if (boundary || tail >= 12 && matches / tail >= .98 && lowPixels >= 3 && highPixels >= 3) {
      for (let i = 0; i < tail; i++) output[queue[i] * 4 + 3] = 0;
      removedPixels += tail;
    }
  }
  if (removedPixels < count * .02 || removedPixels > count * .95) throw new Error("背景检测范围不可靠，原画未修改。");
  return { data: output, width, height, removedPixels, retainedPixels: count - removedPixels, palette: [low, high] };
}
