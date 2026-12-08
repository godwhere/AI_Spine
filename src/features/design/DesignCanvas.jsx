import { useLayoutEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { DESIGN_NODE_TYPES, fitDesignRect } from "../../../shared/domain/design.mjs";

export const DESIGN_DRAG_TYPE = "application/x-ispine-design-component";
const EMPTY_IMAGES = new Map();

export function DesignSheet({ page, media, images = EMPTY_IMAGES, label, canvasRef }) {
  const local = useRef(null), ref = canvasRef || local;
  useLayoutEffect(() => { media.paintPage(ref.current, page, images); }, [page, media, images, ref]);
  return <canvas ref={ref} width={page.width} height={page.height} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

export function DesignCanvas({ page, media, images, selected, onSelect, onAdd, onUpdate, onRemove }) {
  const viewport = useRef(null), canvas = useRef(null), drag = useRef(null);
  const [size, setSize] = useState({ width: 560, height: 440 }), [zoom, setZoom] = useState(1), [ghost, setGhost] = useState(null);
  useLayoutEffect(() => {
    const element = viewport.current;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const fit = Math.max(0.08, Math.min(1, (size.width - 44) / page.width, (size.height - 44) / page.height));
  const scale = fit * zoom, width = page.width * scale, height = page.height * scale;
  const adjusting = ghost?.pageId === page.id ? ghost.node : null;
  const painted = adjusting ? { ...page, nodes: page.nodes.map((node) => node.id === adjusting.id ? adjusting : node) } : page;
  const highlight = painted.nodes.find((node) => node.id === selected && !node.hidden);
  function point(event) {
    const rect = canvas.current.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * page.width / rect.width, y: (event.clientY - rect.top) * page.height / rect.height };
  }
  function start(event) {
    if (event.button !== 0 || drag.current) return;
    const from = point(event), resizing = event.target.hasAttribute("data-design-resize");
    const node = resizing ? highlight : page.nodes.findLast((item) => media.hitsNode(item, from, images));
    onSelect(node?.id || null);
    if (!node) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pageId: page.id, from, node, resizing, pointerId: event.pointerId };
  }
  function move(event) {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId || state.pageId !== page.id) return;
    const next = point(event), dx = next.x - state.from.x, dy = next.y - state.from.y, { node } = state;
    const rect = state.resizing ? { ...node, width: Math.min(page.width - node.x, node.width + dx), height: Math.min(page.height - node.y, node.height + dy) }
      : { ...node, x: node.x + dx, y: node.y + dy };
    state.patch = fitDesignRect(rect, page);
    setGhost({ pageId: page.id, node: { ...node, ...state.patch } });
  }
  function finish(event, commit) {
    const state = drag.current;
    if (state?.pointerId !== event.pointerId) return;
    drag.current = null;
    setGhost(null);
    if (commit && state.pageId === page.id && state.patch) onUpdate(state.node.id, state.patch);
  }
  function keys(event) {
    if (!highlight || event.metaKey || event.ctrlKey || event.altKey) return;
    const step = event.shiftKey ? 10 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (delta) {
      event.preventDefault();
      onUpdate(highlight.id, fitDesignRect({ ...highlight, x: highlight.x + delta[0], y: highlight.y + delta[1] }, page));
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault(); onRemove(highlight.id);
    }
  }
  return <section className="design-stage" aria-label="原型画布">
    <div className="design-viewport" ref={viewport}>
      <div className="design-board-area" style={{ minWidth: width + 44, minHeight: height + 44 }}>
        <div className="design-board" style={{ width, height }} tabIndex={0} aria-label={`编辑 ${page.name} 画布`}
          onPointerDown={start} onPointerMove={move} onPointerUp={(event) => finish(event, true)}
          onPointerCancel={(event) => finish(event, false)} onLostPointerCapture={(event) => finish(event, false)} onKeyDown={keys}
          onDragOver={(event) => { if (event.dataTransfer.types.includes(DESIGN_DRAG_TYPE)) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
          onDrop={(event) => {
            const type = event.dataTransfer.getData(DESIGN_DRAG_TYPE);
            if (DESIGN_NODE_TYPES.includes(type)) { event.preventDefault(); onAdd(type, point(event)); }
          }}>
          <DesignSheet canvasRef={canvas} page={painted} media={media} images={images} label={`${page.name} 原型`} />
          {highlight && <div className="design-selection" style={{ left: highlight.x * scale, top: highlight.y * scale, width: highlight.width * scale, height: highlight.height * scale }}>
            <span aria-hidden="true" data-design-resize />
          </div>}
        </div>
      </div>
    </div>
    <div className="design-stage-footer"><span>{page.width} × {page.height} px</span><div className="design-zoom">
      <button className="icon-button" aria-label="缩小画布" disabled={zoom <= 0.5} onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}><Minus size={15} /></button>
      <span>{Math.round(scale * 100)}%</span>
      <button className="icon-button" aria-label="放大画布" disabled={zoom >= 2.5} onClick={() => setZoom(Math.min(2.5, zoom + 0.25))}><Plus size={15} /></button>
      <button className="icon-button" aria-label="适应画布" onClick={() => setZoom(1)}><Maximize size={15} /></button>
    </div></div>
  </section>;
}
