import { ArrowDown, ArrowUp, Copy, Download, ImagePlus, Trash2 } from "lucide-react";
import { DESIGN_MAX_SIZE, DESIGN_MIN_SIZE, DESIGN_MAX_NODES, fitDesignRect } from "../../../shared/domain/design.mjs";
import { DESIGN_COMPONENTS } from "../../application/design-project.js";

export function CommitField({ label, value, onCommit, number, multiline = false, className, ...props }) {
  const Tag = multiline ? "textarea" : "input";
  return <label className={`design-field${className ? ` ${className}` : ""}`}>
    <span>{label}</span>
    <Tag key={value} aria-label={label} defaultValue={value} {...(!multiline ? { type: number ? "number" : "text" } : {})} {...props}
      onBlur={(event) => {
        const { value: raw } = event.currentTarget;
        const next = number && raw !== "" ? Number(raw) : raw;
        if (number && (!Number.isInteger(next) || next < props.min || next > props.max)) { event.currentTarget.value = value; return; }
        if (onCommit(next) === false) event.currentTarget.value = value;
      }}
      onKeyDown={(event) => { if (!multiline && event.key === "Enter") event.currentTarget.blur(); }} />
  </label>;
}

export function DesignInspector({ page, node, asset, updatePage, updateNode, moveLayer, duplicate, remove, removePage, upload, busy, canRemovePage, onExportLayer, exporting }) {
  const number = (label, key, min, max) => <CommitField key={key} label={label} value={node[key]} number min={min} max={max} onCommit={(value) => updateNode(node.id, { [key]: value })} />;
  const resize = (key, value) => {
    if (page[key] === value) return;
    const next = { ...page, [key]: value };
    updatePage({ [key]: value, nodes: page.nodes.map((item) => ({ ...item, ...fitDesignRect(item, next) })) });
  };
  const order = page.nodes.findIndex((item) => item.id === node?.id);
  const raster = node?.type === "image" && node.transparent && asset;
  const pageControls = <section className="design-controls">
      <h3>页面属性</h3>
      <CommitField label="页面名称" value={page.name} maxLength={80} onCommit={(name) => name.trim() ? updatePage({ name: name.trim() }) : false} />
      <div className="design-fields-grid">
        <CommitField label="画布宽度" value={page.width} number min={DESIGN_MIN_SIZE} max={DESIGN_MAX_SIZE} onCommit={(value) => resize("width", value)} />
        <CommitField label="画布高度" value={page.height} number min={DESIGN_MIN_SIZE} max={DESIGN_MAX_SIZE} onCommit={(value) => resize("height", value)} />
      </div>
      <div className="design-style-row"><label>背景色 <input aria-label="页面背景色" type="color" value={page.background || "#ffffff"}
        disabled={!page.background} onChange={(event) => updatePage({ background: event.target.value })} /></label>
        <label><input type="checkbox" checked={!page.background} onChange={(event) => updatePage({ background: event.target.checked ? null : "#ffffff" })} /> 透明背景</label></div>
      {canRemovePage && <button className="button design-quiet design-delete-page" onClick={removePage}><Trash2 size={14} /> 删除当前页</button>}
    </section>;
  const layerControls = <section className="design-controls">
      <div className="design-section-heading"><h3>图层属性</h3>{node && <small>{raster ? "位图图层" : DESIGN_COMPONENTS[node.type].name}</small>}</div>
      {node ? <>
        {raster && <figure className="design-layer-preview"><img src={asset.source} alt={`${node.label || "位图"}图层预览`} /></figure>}
        {node.type !== "divider" && <CommitField label={raster ? "图层名称" : "图层内容"} value={node.label} maxLength={240} multiline={!raster} rows={2} onCommit={(label) => updateNode(node.id, { label })} />}
        <div className="design-fields-grid">
          {number("X 坐标", "x", 0, page.width - node.width)}{number("Y 坐标", "y", 0, page.height - node.height)}
          {number("图层宽度", "width", 8, page.width)}{number("图层高度", "height", 8, page.height)}
          {!raster && node.type !== "divider" && number("字号", "fontSize", 8, 192)}
          {!raster && node.type !== "text" && node.type !== "divider" && number("圆角", "radius", 0, 160)}
        </div>
        {!raster && <div className="design-style-row">
          {node.type !== "text" && <label>填充 <input type="color" aria-label="图层填充色" value={node.fill} onChange={(event) => updateNode(node.id, { fill: event.target.value })} /></label>}
          {node.type !== "divider" && <label>文字 <input type="color" aria-label="图层文字颜色" value={node.ink} onChange={(event) => updateNode(node.id, { ink: event.target.value })} /></label>}
        </div>}
        {node.type === "image" && asset && <div className="design-style-row"><label>
          <input type="checkbox" checked={Boolean(node.transparent)} onChange={(event) => updateNode(node.id, { transparent: event.target.checked })} /> 保留图片透明度</label></div>}
        {node.type === "image" && <div className="design-image-upload">
          <label className={`button design-file-button${busy ? " is-busy" : ""}`}><ImagePlus size={15} /><span>{asset ? "替换图片" : "导入图层图片"}</span>
            <input type="file" aria-label="图层图片" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => {
              const file = event.target.files[0]; event.target.value = ""; if (file) upload(file, node.id);
            }} /></label>
          {asset && <><small title={asset.name}>{asset.name}</small><button className="icon-button" aria-label="移除图层图片" onClick={() => updateNode(node.id, { asset: null })}><Trash2 size={15} /></button></>}
        </div>}
        <div className="design-layer-actions">
          <button className="icon-button framed" title="上移图层" aria-label="上移图层" disabled={order >= page.nodes.length - 1} onClick={() => moveLayer(1)}><ArrowUp size={15} /></button>
          <button className="icon-button framed" title="下移图层" aria-label="下移图层" disabled={order <= 0} onClick={() => moveLayer(-1)}><ArrowDown size={15} /></button>
          <button className="icon-button framed" title="复制图层" aria-label="复制图层" disabled={page.nodes.length >= DESIGN_MAX_NODES} onClick={duplicate}><Copy size={15} /></button>
          <button className="icon-button framed" title="删除图层" aria-label="删除图层" onClick={() => remove(node.id)}><Trash2 size={15} /></button>
        </div>
        <button className="button" disabled={exporting || busy} onClick={onExportLayer}><Download size={15} /> 导出图层 PNG</button>
      </> : <p className="design-muted">选中画布或图层列表中的组件，调整位置、尺寸与样式。</p>}
    </section>;
  return <aside className="design-inspector" aria-label="原型属性">
    {node ? <>{layerControls}{pageControls}</> : <>{pageControls}{layerControls}</>}
  </aside>;
}
