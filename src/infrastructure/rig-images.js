import { browserPixels } from "./browser-pixels.js";
import { clearCheckerboard } from "../../engine/images/checkerboard.js";
import { decodeBase64 } from "../../shared/codec/base64.mjs";
import { bytesToImageDataURL } from "../../shared/codec/image-data.mjs";

export async function clearRigCheckerboard(sourceImage, currentImage) {
  const image = await browserPixels.loadImage(decodeBase64(sourceImage.split(",")[1]));
  let current, currentPixels;
  try {
    const canvas = browserPixels.createCanvas(image.width, image.height), context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    if (currentImage) {
      current = await browserPixels.loadImage(decodeBase64(currentImage.split(",")[1]));
      const existing = browserPixels.createCanvas(current.width, current.height), existingContext = existing.getContext("2d");
      existingContext.drawImage(current, 0, 0);
      currentPixels = existingContext.getImageData(0, 0, current.width, current.height);
    }
    const pixels = context.getImageData(0, 0, image.width, image.height), result = clearCheckerboard(pixels, currentPixels);
    pixels.data.set(result.data); context.putImageData(pixels, 0, 0);
    return { image: bytesToImageDataURL(await browserPixels.encode(canvas)), removedPixels: result.removedPixels, palette: result.palette };
  } finally { image.close?.(); current?.close?.(); }
}
import { createRigContinuousLimb as composeContinuousLimb } from "../../engine/images/rig-limb.js";
export const createRigContinuousLimb = (document, options) => composeContinuousLimb(document, options, browserPixels);
import { createRigMagicEffectFrames as renderMagicEffects } from "../../engine/images/rig-effects.js";
export const createRigMagicEffectFrames = (options) => renderMagicEffects(options, browserPixels);
import { createRigReferenceCalibration as createReference, bakeRigReferenceCalibration as bakeReference } from "../../engine/images/rig-reference.js";
export const createRigReferenceCalibration = createReference;
export const bakeRigReferenceCalibration = (session, edit) => bakeReference(session, edit, browserPixels);
import { createRigPartCalibration as createRigPartCalibrationEngine } from "../../engine/images/rig-images.js";
import { bakeRigPartCalibration as bakeRigPartCalibrationEngine } from "../../engine/images/rig-images.js";
import { composeRigSourceView as composeRigSourceViewEngine } from "../../engine/images/rig-images.js";
import { inspectRigPartAlpha as inspectRigPartAlphaEngine } from "../../engine/images/rig-images.js";
import { readRigPartCandidate as readRigPartCandidateEngine } from "../../engine/images/rig-images.js";

export function createRigPartCalibration(...args) { args[2] = { ...browserPixels, ...args[2] }; return createRigPartCalibrationEngine(...args); }

export function bakeRigPartCalibration(...args) { args[3] = { ...browserPixels, ...args[3] }; return bakeRigPartCalibrationEngine(...args); }

export function composeRigSourceView(...args) { args[1] = { ...browserPixels, ...args[1] }; return composeRigSourceViewEngine(...args); }

export function inspectRigPartAlpha(...args) { args[2] = { ...browserPixels, ...args[2] }; return inspectRigPartAlphaEngine(...args); }

export function readRigPartCandidate(...args) { args[2] = { ...browserPixels, ...args[2] }; return readRigPartCandidateEngine(...args); }

import { readRigImage as decodeRigImage, readRigReference as decodeRigReference } from "../../engine/images/rig-images.js";
export async function readRigImage(file, options) {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  return decodeRigImage(bytes, { ...options, type: file.type }, browserPixels);
}
export async function readRigReference(file) {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
  return decodeRigReference(bytes, { name: file.name, type: file.type }, browserPixels);
}
