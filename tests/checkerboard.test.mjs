import test from "node:test";
import assert from "node:assert/strict";
import { clearCheckerboard } from "../engine/images/checkerboard.js";

function fixture() {
  const width = 64, height = 80, data = new Uint8ClampedArray(width * height * 4);
  const set = (x, y, color) => data.set([...color, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const v = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 235 : 255;
    set(x, y, [v, v, v]);
  }
  for (let y = 8; y < 72; y++) for (let x = 16; x < 48; x++) set(x, y, [170, 70, 100]);
  for (let y = 24; y < 68; y++) for (let x = 20; x < 44; x++) set(x, y, [255, 255, 255]);
  return { data, width, height, set };
}

test("checkerboard cleanup preserves white clothing, all retained RGB and the input image", () => {
  const source = fixture(), original = new Uint8ClampedArray(source.data), result = clearCheckerboard(source);
  assert.deepEqual(source.data, original);
  assert.equal(result.removedPixels, 64 * 80 - 32 * 64);
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
    const p = (y * source.width + x) * 4, inside = x >= 16 && x < 48 && y >= 8 && y < 72;
    assert.equal(result.data[p + 3], inside ? 255 : 0);
    assert.deepEqual(result.data.slice(p, p + 3), original.slice(p, p + 3));
  }
});

test("enclosed checkerboard holes are cleared without deleting shaded white artwork", () => {
  const source = fixture();
  for (let y = 10; y < 22; y++) for (let x = 18; x < 30; x++) {
    const v = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 235 : 255;
    source.set(x, y, [v, v, v]);
  }
  for (let y = 30; y < 50; y++) for (let x = 24; x < 40; x++) source.set(x, y, [235, 235, 235]);
  const result = clearCheckerboard(source);
  assert.equal(result.data[(15 * 64 + 23) * 4 + 3], 0);
  assert.equal(result.data[(40 * 64 + 30) * 4 + 3], 255);
});

test("flat backgrounds and checkerboards with no character are rejected", () => {
  const flat = fixture(); flat.data.fill(255);
  assert.throws(() => clearCheckerboard(flat), /双灰度/);
  const empty = fixture();
  for (let y = 0; y < empty.height; y++) for (let x = 0; x < empty.width; x++) {
    const v = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 235 : 255;
    empty.set(x, y, [v, v, v]);
  }
  assert.throws(() => clearCheckerboard(empty), /范围不可靠/);
});

test("mild compression noise still leaves the enclosed white garment intact", () => {
  const source = fixture();
  for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
    if (x >= 16 && x < 48 && y >= 8 && y < 72) continue;
    const p = (y * source.width + x) * 4, jitter = (x * 3 + y * 7) % 7 - 3;
    const v = Math.min(255, source.data[p] + jitter); source.set(x, y, [v, v, v]);
  }
  const result = clearCheckerboard(source);
  assert.equal(result.data[0 * 4 + 3], 0);
  assert.equal(result.data[(40 * 64 + 30) * 4 + 3], 255);
});

test("pale tinted checkerboard edge residue is removed without changing enclosed artwork", () => {
  const source = fixture();
  for (let y = 14; y < 20; y++) for (let x = 0; x < 2; x++) source.set(x, y, [250, 243, 254]);
  source.set(30, 40, [250, 243, 254]);
  const result = clearCheckerboard(source);
  assert.equal(result.data[(16 * 64) * 4 + 3], 0);
  assert.equal(result.data[(40 * 64 + 30) * 4 + 3], 255);
});

test("recleaning accepts alpha-only cleanup and rejects resized or repainted artwork", () => {
  const source = fixture(), cleaned = clearCheckerboard(source);
  assert.deepEqual(clearCheckerboard(source, cleaned).data, cleaned.data);
  assert.throws(() => clearCheckerboard(source, { ...cleaned, width: 63 }), /尺寸不同/);
  cleaned.data[(40 * 64 + 30) * 4] = 200;
  assert.throws(() => clearCheckerboard(source, cleaned), /已重绘/);
});
