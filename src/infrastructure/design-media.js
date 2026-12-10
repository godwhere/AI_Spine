import { DESIGN_DOCUMENT_LIMIT, DESIGN_IMAGE_LIMIT } from "../../shared/domain/design.mjs";
import { imageDataURL } from "../../shared/codec/image-data.mjs";
import { browserPixels } from "./browser-pixels.js";

export async function readDesignImage(file, id) {
  if (!/^(image\/(png|jpeg|webp))$/.test(file.type) || file.size > 16 * 1024 * 1024) throw new Error("请选择 16 MB 以内的 PNG、JPEG 或 WebP 图片。");
  const image = await browserPixels.loadImage(new Uint8Array(await file.arrayBuffer())).catch(() => { throw new Error("图片无法读取，请选择有效图片。"); });
  try {
    const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
    const canvas = browserPixels.createCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const source = imageDataURL(await browserPixels.encode(canvas));
    if (source.length > DESIGN_IMAGE_LIMIT) throw new Error("归一后的 PNG 过大，请缩小图片后重试。");
    return { id, name: file.name.slice(0, 200), source };
  } finally { image.close(); }
}

export async function readTemplateReference({ url, name }, id, fetcher = fetch) {
  const response = await fetcher(url);
  if (!response.ok || !response.headers.get("Content-Type")?.startsWith("image/png")) throw new Error(`无法读取模板参考图「${name}」。`);
  return { id, name, source: imageDataURL(new Uint8Array(await response.arrayBuffer())) };
}

export async function loadImages(assets) {
  return new Map(await Promise.all(assets.map(async ({ id, source }) => {
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => { throw new Error("设计内嵌图片无法读取，请重新导入素材。"); });
    return [id, image];
  })));
}

const alphaPixels = new WeakMap();

export function hitsNode(node, point, images) {
  const { x, y, width, height } = node;
  if (node.hidden || point.x < x || point.y < y || point.x >= x + width || point.y >= y + height) return false;
  const image = node.transparent && images.get(node.asset);
  if (!image) return true;
  const { naturalWidth, naturalHeight } = image;
  if (!alphaPixels.has(image)) {
    const context = browserPixels.createCanvas(naturalWidth, naturalHeight).getContext("2d");
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, naturalWidth, naturalHeight).data;
    const alpha = new Uint8Array(naturalWidth * naturalHeight);
    for (let pixel = 0; pixel < alpha.length; pixel++) alpha[pixel] = data[pixel * 4 + 3];
    alphaPixels.set(image, alpha);
  }
  const column = Math.floor((point.x - x) * naturalWidth / width), row = Math.floor((point.y - y) * naturalHeight / height);
  return alphaPixels.get(image)[row * naturalWidth + column] > 12;
}

function label(context, node, { centered = true } = {}) {
  const { x, y, width, height, ink, fontSize } = node;
  const lines = node.label.split("\n"), size = Math.min(fontSize, height / (lines.length * 1.16));
  const lineHeight = size * 1.16, first = y + (height - lineHeight * (lines.length - 1)) / 2;
  context.fillStyle = ink;
  context.font = `600 ${size}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  context.textAlign = centered ? "center" : "left";
  context.textBaseline = "middle";
  lines.forEach((line, index) => context.fillText(line, centered ? x + width / 2 : x, first + index * lineHeight, width));
}

function placeholder(context, node) {
  const { x, y, width, height, ink } = node, size = Math.min(width, height, 240) * 0.22;
  const cx = x + width / 2, cy = y + height / 2 - size * 0.4;
  context.strokeStyle = ink;
  context.lineWidth = Math.max(1, size * 0.04);
  context.beginPath(); context.roundRect(cx - size / 2, cy - size / 2, size, size, size * 0.16); context.stroke();
  context.beginPath(); context.arc(cx + size * 0.18, cy - size * 0.17, size * 0.085, 0, Math.PI * 2); context.stroke();
  context.beginPath(); context.moveTo(cx - size * 0.37, cy + size * 0.26); context.lineTo(cx - size * 0.09, cy - size * 0.06);
  context.lineTo(cx + size * 0.28, cy + size * 0.30); context.stroke();
  label(context, { ...node, y: cy + size * 0.7, height: Math.min(node.fontSize * 1.6, height * 0.24) });
}

export function paintPage(canvas, page, images, background = page.background) {
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, page.width, page.height);
  if (background) { context.fillStyle = background; context.fillRect(0, 0, page.width, page.height); }
  for (const node of page.nodes) {
    if (node.hidden) continue;
    const { x, y, width, height, radius, fill, type } = node;
    const image = type === "image" && images.get(node.asset);
    if (node.transparent && image) { context.drawImage(image, x, y, width, height); continue; }
    if (type === "text") { label(context, node, { centered: false }); continue; }
    context.save();
    context.fillStyle = fill;
    if (type === "divider") context.fillRect(x, y + Math.floor(height / 2), width, Math.min(height, 2));
    else {
      context.beginPath(); context.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2)); context.fill(); context.clip();
      if (type === "image") {
        if (image) {
          const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight);
          const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
          context.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
        } else placeholder(context, node);
      } else label(context, node);
    }
    context.restore();
  }
}

export async function renderImage(page, assets, type) {
  const ids = new Set(page.nodes.map((node) => node.asset));
  const images = await loadImages(assets.filter((asset) => ids.has(asset.id)));
  const canvas = browserPixels.createCanvas(page.width, page.height);
  paintPage(canvas, page, images, page.background || (type === "image/jpeg" ? "#ffffff" : null));
  if (type === "image/png") return browserPixels.encode(canvas);
  const options = { type: "image/jpeg", quality: 0.94 };
  const blob = typeof canvas.convertToBlob === "function" ? await canvas.convertToBlob(options)
    : await new Promise((resolve) => canvas.toBlob(resolve, options.type, options.quality));
  if (!blob || blob.type !== options.type) throw new Error("JPEG 导出失败。请使用 PNG 或重试。");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function readJSON(file) {
  if (!file || file.size > DESIGN_DOCUMENT_LIMIT) throw new Error("iDesign JSON 超过项目大小限制。");
  try { return JSON.parse(await file.text()); }
  catch { throw new Error("文件无法解析，请选择 iDesign 导出的 JSON。"); }
}
