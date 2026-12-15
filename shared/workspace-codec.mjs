// JSON transport for local project bytes. No account credentials belong here.
import { encodeBase64, decodeBase64 } from "./codec/base64.mjs";
const tag = "$ispineBinary";
export function encodeWorkspace(value) {
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    const data = encodeBase64(bytes);
    return { [tag]: value instanceof ArrayBuffer ? "ArrayBuffer" : "Uint8Array", data };
  }
  if (Array.isArray(value)) return value.map(encodeWorkspace);
  if (value && typeof value === "object") {
    if (value instanceof Date) return value.toISOString();
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, encodeWorkspace(item)]));
  }
  return value;
}
export function decodeWorkspace(value) {
  if (value && typeof value === "object" && Object.hasOwn(value, tag)) {
    // Check alignment separately. Repeating a group per quartet can exhaust
    // the RegExp stack on large baked animations.
    if (!["ArrayBuffer", "Uint8Array"].includes(value[tag]) || typeof value.data !== "string" ||
        value.data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value.data))
      throw new Error("本机工程的二进制数据无效。");
    const bytes = decodeBase64(value.data);
    return value[tag] === "ArrayBuffer" ? bytes.buffer : bytes;
  }
  if (Array.isArray(value)) return value.map(decodeWorkspace);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeWorkspace(item)]));
  return value;
}
