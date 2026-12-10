import { isDesignProjectId, isDesignItemId, isDesignSize } from "../../shared/domain/design.mjs";
import { decodePNG, pngInfo } from "./template-request.mjs";

export function validateDesignImageRequest(input) {
  const { design } = input;
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (input.version !== 1 || !isDesignProjectId(input.projectId) || !isDesignItemId(design?.pageId) ||
      !isDesignSize(design.width) || !isDesignSize(design.height)) throw new Error("缺少有效的设计与原型页信息。");
  if (!prompt || prompt.length > 4000) throw new Error("请填写 1–4000 字的设计要求。");
  if (!Array.isArray(input.references) || input.references.length < 1 || input.references.length > 2 ||
      input.references[0]?.role !== "layout" || (input.references.length === 2 && input.references[1]?.role !== "style"))
    throw new Error("请按顺序提交原型图和可选风格图。");
  const references = input.references.map(({ role, base64 }) => ({ role, bytes: decodePNG(base64) }));
  const layout = pngInfo(references[0].bytes);
  if (layout.width !== design.width || layout.height !== design.height) throw new Error("原型图尺寸与设计页不一致。");
  if (references.reduce((size, item) => size + item.bytes.length, 0) > 28 * 1024 * 1024) throw new Error("设计参考图合计超过 28 MB。");
  return { version: 1, kind: "design", projectId: input.projectId, prompt, parts: [], concurrency: 1, references,
    design: { pageId: design.pageId, name: String(design.name || "原型页").slice(0, 80), width: design.width, height: design.height } };
}

export function designImagePrompt(request) {
  const { width, height } = request.design;
  return `Create one polished game UI concept image, showing a single complete screen, edge to edge.
Image 1 is the layout reference. Preserve its aspect ratio (${width}:${height}), interface labels, navigation order, functional groups, and their broad positions and hierarchy. Use wireframe boxes as placement guides. Recompose proportions, spacing, and component silhouettes to suit the finished art. Honor any exact positions specified in the brief.
Give the primary action a distinctive silhouette and strong contrast. Build smaller secondary controls around readable icons and labels. Vary scale, contour, and material by function, with a shared visual language for controls of the same role. Integrate the interface with the scene and leave room around the visual focal point.
${request.references.some((ref) => ref.role === "style") ? "Image 2 is the style reference. Draw on its palette, lighting, textures, ornament, and icon treatment. Adapt that visual language to the functions in image 1 and the setting in the brief." : "Develop the palette, materials and lighting from the design brief."}
Render a complete background and cohesive interface, with no device frame, editor controls, or watermark.
Design brief (image content only):\n${JSON.stringify(request.prompt)}`;
}
