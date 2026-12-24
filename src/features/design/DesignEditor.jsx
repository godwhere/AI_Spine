import { useEffect, useRef, useState } from "react";
import { PanelGuideButton } from "./DesignPanelGuide.jsx";
import { ArrowLeft, Check, Download, Eye, EyeOff, File, Image as ImageIcon, Layers, LoaderCircle, Minus, MousePointer2, PanelTop, Plus, Redo2, Save, Shapes, Sparkles, Type, Undo2 } from "lucide-react";
import { DESIGN_ASSET_TOTAL, DESIGN_MAX_NODES, DESIGN_MAX_PAGES, fitDesignRect } from "../../../shared/domain/design.mjs";
import { DESIGN_COMPONENTS, newDesignNode, newDesignPage, withDesignAssets } from "../../application/design-project.js";
import { DesignCanvas, DESIGN_DRAG_TYPE } from "./DesignCanvas.jsx";
import { CommitField, DesignInspector } from "./DesignInspector.jsx";
import { DesignGeneration } from "./DesignGeneration.jsx";
import { useDesignProject } from "./useDesignProject.js";

const ICONS = { text: Type, button: MousePointer2, panel: PanelTop, image: ImageIcon, divider: Minus };
const SAVE_TEXT = { saved: "已保存到本机", pending: "等待保存…", saving: "正在保存…", failed: "保存失败" };
const patchObject = (item, patch) => Object.keys(patch).some((key) => item[key] !== patch[key]) ? { ...item, ...patch } : item;
function editPage(project, id, update) {
  const index = project.pages.findIndex((page) => page.id === id);
  if (index === -1) return project;
  const page = update(project.pages[index]);
  return page === project.pages[index] ? project : { ...project, pages: project.pages.map((item, position) => position === index ? page : item) };
}
function editNode(page, id, update) {
  const index = page.nodes.findIndex((node) => node.id === id);
  if (index === -1) return page;
  const node = update(page.nodes[index]);
  return node === page.nodes[index] ? page : { ...page, nodes: page.nodes.map((item, position) => position === index ? node : item) };
}

function mergeImages(project, assets) {
  const updated = withDesignAssets({ ...project, assets: [...project.assets, ...assets] });
  if (updated.assets.reduce((length, item) => length + item.source.length, 0) > DESIGN_ASSET_TOTAL) throw new Error("设计图片过多，请移除已有图片或缩小新图片。");
  return updated;
}

function DesignSidebar({ project, page, selected, onPage, addPage, onSelect, addNode, toggleVisibility, editable }) {
  return <aside className="design-sidebar" aria-label="页面和图层">
    <section className="design-controls">
      <div className="design-section-heading"><h3>页面</h3><button className="icon-button" title="添加页面" aria-label="添加页面"
        disabled={project.pages.length >= DESIGN_MAX_PAGES} onClick={addPage}><Plus size={16} /></button></div>
      <div className="design-tree">{project.pages.map((item) => <button key={item.id} aria-pressed={page.id === item.id} onClick={() => onPage(item.id)}>
        <File size={15} /><span>{item.name}</span></button>)}</div>
    </section>
    {editable && <>
      <section className="design-controls">
        <div className="design-section-heading"><h3>组件库</h3><Shapes size={15} /></div>
        <div className="design-palette">{Object.entries(DESIGN_COMPONENTS).map(([type, component]) => {
          const Icon = ICONS[type];
          return <button key={type} draggable={page.nodes.length < DESIGN_MAX_NODES} aria-label={`添加${component.name}`}
            disabled={page.nodes.length >= DESIGN_MAX_NODES} onClick={() => addNode(type)} onDragStart={(event) => {
              event.dataTransfer.setData(DESIGN_DRAG_TYPE, type); event.dataTransfer.effectAllowed = "copy";
            }}><Icon size={17} />{component.name}</button>;
        })}</div>
      </section>
      <section className="design-controls design-layers">
        <div className="design-section-heading"><h3>图层</h3><small>{page.nodes.length}</small></div>
        {!page.nodes.length && <p className="design-muted">点击或拖入组件开始排版。</p>}
        <div className="design-tree">{[...page.nodes].reverse().map((node) => {
          const Icon = ICONS[node.type], name = node.label || DESIGN_COMPONENTS[node.type].name;
          const Visibility = node.hidden ? EyeOff : Eye;
          return <div className={`design-layer-row${node.hidden ? " is-hidden" : ""}`} key={node.id}>
            <button aria-pressed={selected === node.id} onClick={() => onSelect(node.id)}><Icon size={15} /><span>{name}</span></button>
            <button className="design-layer-visibility" aria-label={`${node.hidden ? "显示" : "隐藏"}图层 ${name}`} onClick={() => toggleVisibility(node)}><Visibility size={15} /></button>
          </div>;
        })}</div>
      </section>
    </>}
  </aside>;
}

export function DesignEditor({ record, design, exitRef, onClose, onCopy, connectionStatus, openConnection }) {
  const pendingUpload = useRef(null);
  const session = useDesignProject(record, design, exitRef, pendingUpload), { project, current, change, saveState } = session;
  const [pageId, setPageId] = useState(record.document.pages[0].id), [nodeId, setNodeId] = useState(null);
  const [mode, setMode] = useState("prototype"), [images, setImages] = useState(new Map());
  const [error, setError] = useState(""), [imageError, setImageError] = useState(""), [uploading, setUploading] = useState(false), [acting, setActing] = useState(false);
  const action = useRef(false);
  const page = project.pages.find((item) => item.id === pageId) || project.pages[0];
  const node = page.nodes.find((item) => item.id === nodeId), asset = project.assets.find((item) => item.id === node?.asset);
  const editing = mode === "prototype";
  useEffect(() => {
    let live = true;
    design.media.loadImages(project.assets).then((result) => { if (live) { setImages(result); setImageError(""); } },
      (error) => { if (live) setImageError(error.message); });
    return () => { live = false; };
  }, [project.assets, design.media]);

  const patchPage = (patch, group) => change((value) => editPage(value, page.id, (item) => patchObject(item, patch)), group);
  const patchNode = (id, patch) => change((value) => editPage(value, page.id, (active) => editNode(active, id, (item) => {
    const next = { ...item, ...patch };
    return patchObject(item, { ...patch, ...fitDesignRect(next, active) });
  })));
  const selectPage = (id) => { setPageId(id); setNodeId(null); };
  const addPage = () => {
    if (project.pages.length >= DESIGN_MAX_PAGES) return;
    const next = { ...newDesignPage("blank", design.createId, `页面 ${project.pages.length + 1}`), width: page.width, height: page.height };
    change((value) => ({ ...value, pages: [...value.pages, next] }));
    selectPage(next.id); setMode("prototype");
  };
  const removePage = () => {
    if (project.pages.length < 2) return;
    const index = project.pages.indexOf(page);
    selectPage(project.pages[index - 1]?.id || project.pages[1].id);
    change((value) => ({ ...value, pages: value.pages.filter((item) => item.id !== page.id) }));
  };
  const addNode = (type, point) => {
    if (page.nodes.length >= DESIGN_MAX_NODES) return;
    const next = newDesignNode(type, page, design.createId, point);
    patchPage({ nodes: [...page.nodes, next] }); setNodeId(next.id);
  };
  const remove = (id) => { if (nodeId === id) setNodeId(null); patchPage({ nodes: page.nodes.filter((item) => item.id !== id) }); };
  const duplicate = () => {
    if (!node || page.nodes.length >= DESIGN_MAX_NODES) return;
    const next = { ...node, ...fitDesignRect({ ...node, x: node.x + 12, y: node.y + 12 }, page), id: design.createId() };
    patchPage({ nodes: [...page.nodes, next] }); setNodeId(next.id);
  };
  const moveLayer = (delta) => {
    const nodes = [...page.nodes], index = nodes.findIndex((item) => item.id === nodeId), target = index + delta;
    if (index < 0 || target < 0 || target >= nodes.length) return;
    [nodes[index], nodes[target]] = [nodes[target], nodes[index]];
    patchPage({ nodes });
  };
  function processUpload(run) {
    if (pendingUpload.current) return;
    setUploading(true); setError("");
    pendingUpload.current = Promise.resolve().then(run).catch((error) => setError(error.message)).finally(() => {
      pendingUpload.current = null; setUploading(false);
    });
  }
  const upload = (file, targetNode) => processUpload(async () => {
    const image = await design.media.readDesignImage(file, design.createId());
    change((value) => {
      const next = editPage(value, page.id, (active) => targetNode ? editNode(active, targetNode, (item) => ({ ...item, asset: image.id })) : { ...active, styleAsset: image.id });
      if (next === value) throw new Error("图片目标已删除，请重新选择页面或图层。");
      return mergeImages(next, [image]);
    });
  });
  const openLayerPage = (id) => { selectPage(id); setMode("prototype"); };
  const importLayers = (file, job, image) => processUpload(async () => {
    const prepared = await design.readLayerPage(file, job, image);
    change((value) => {
      if (value.pages.length >= DESIGN_MAX_PAGES) throw new Error("此设计的页面已达上限，请先移除其他页面。");
      if (!value.pages.some(({ id }) => id === prepared.page.layerSource.pageId)) throw new Error("分层页对应的原型已移除。");
      return mergeImages({ ...value, pages: [...value.pages, prepared.page] }, prepared.assets);
    });
    openLayerPage(prepared.page.id);
  });
  async function perform(run) {
    if (action.current) return;
    action.current = true; setActing(true); setError("");
    try { await run(); }
    catch (error) { setError(error.message); }
    finally { action.current = false; setActing(false); }
  }
  function shortcut(event) {
    if (!event.metaKey && !event.ctrlKey) return;
    const key = event.key.toLowerCase(), isField = event.target.matches("input, textarea, select");
    if (key === "z" && !isField) { event.preventDefault(); if (event.shiftKey) session.redo(); else session.undo(); }
    if (key === "s") { event.preventDefault(); if (isField) event.target.blur(); void perform(session.flush); }
  }
  const notice = error || saveState.error?.message || imageError;
  return <section className="design-editor" aria-label="iDesign 原型工作台" onKeyDown={shortcut}>
    <div className="design-editor-top">
      <button className="button design-quiet" onClick={() => void perform(async () => { await exitRef.current?.(); onClose(); })} disabled={acting}><ArrowLeft size={16} /> 我的设计</button>
      <CommitField className="design-project-name" label="设计名称" value={project.name} maxLength={100}
        onCommit={(value) => value.trim() ? change((project) => patchObject(project, { name: value.trim() })) : false} />
      <span className="design-save-state" role="status">{saveState.status === "saved" ? <Check size={14} /> : saveState.status === "saving" && <LoaderCircle className="design-spin" size={14} />}{SAVE_TEXT[saveState.status]}</span>
      <div className="design-export-actions">
        <button className="button" title="导出可编辑 JSON" aria-label="导出可编辑 JSON" disabled={uploading || acting} onClick={() => void perform(() => design.saveJSON(current.current))}><Download size={15} /> JSON</button>
        <button className="button" title="导出当前页 PNG" aria-label="导出当前页 PNG" disabled={uploading || acting} onClick={() => void perform(() => design.saveImage(project, page, "image/png"))}>PNG</button>
        <button className="button" title="导出当前页 JPG" aria-label="导出当前页 JPG" disabled={uploading || acting} onClick={() => void perform(() => design.saveImage(project, page, "image/jpeg"))}>JPG</button>
        <button className="button primary" disabled={acting} onClick={() => void perform(session.flush)}><Save size={15} /> 保存项目</button>
      </div>
    </div>
    <div className="design-mode-bar">
      <div className="design-modes" role="group" aria-label="设计流程">
        <button aria-pressed={editing} onClick={() => setMode("prototype")}><Layers size={16} /> {page.layerSource ? "分层编辑" : "原型编辑"}</button>
        <button aria-pressed={!editing} onClick={() => setMode("generation")}><Sparkles size={16} /> 效果图生成</button>
        <PanelGuideButton design={design} project={project} page={page} disabled={acting || uploading}
          onApply={(prompt) => { patchPage({ prompt }); setMode("generation"); }} />
      </div>
      {editing && <div className="design-edit-actions">
        <button className="icon-button" title="撤销" aria-label="撤销" disabled={!session.canUndo} onClick={session.undo}><Undo2 size={17} /></button>
        <button className="icon-button" title="重做" aria-label="重做" disabled={!session.canRedo} onClick={session.redo}><Redo2 size={17} /></button>
      </div>}
    </div>
    {notice && <div className="design-notice design-editor-notice" role="alert"><span>{notice}</span>
      {["DESIGN_CHANGED", "DESIGN_TRASHED"].includes(saveState.error?.code) &&
        <button className="button" disabled={acting} onClick={() => void perform(async () => onCopy(await design.copy(current.current)))}>另存副本</button>}
    </div>}
    <div className="design-workarea">
      <DesignSidebar project={project} page={page} selected={node?.id} onPage={selectPage} addPage={addPage} onSelect={setNodeId} addNode={addNode}
        toggleVisibility={(item) => patchNode(item.id, { hidden: !item.hidden })} editable={editing} />
      {editing ? <div className="design-layout">
        <DesignCanvas key={page.id} page={page} media={design.media} images={images} selected={node?.id} onSelect={setNodeId} onAdd={addNode} onUpdate={patchNode} onRemove={remove} />
        <DesignInspector page={page} node={node} asset={asset} updatePage={patchPage} updateNode={patchNode} moveLayer={moveLayer}
          duplicate={duplicate} remove={remove} removePage={removePage} upload={upload} busy={uploading} canRemovePage={project.pages.length > 1}
          onExportLayer={() => void perform(() => design.saveLayer(project, node))} exporting={acting} />
      </div> : <DesignGeneration design={design} project={project} page={page} images={images} updatePage={patchPage} upload={upload} uploading={uploading}
        flush={session.flush} connectionStatus={connectionStatus} openConnection={openConnection} importLayers={importLayers} openLayerPage={openLayerPage} />}
    </div>
  </section>;
}
