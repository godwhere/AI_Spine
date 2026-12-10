import { useCallback, useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Images, Layers, LoaderCircle, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { DesignSheet } from "./DesignCanvas.jsx";

const ACTIVE = new Set(["queued", "connecting", "generating", "validating"]);
const STATUSES = { queued: "排队中", connecting: "正在连接", generating: "正在生成", validating: "正在检查", completed: "已完成", failed: "失败", cancelled: "已取消" };

export function DesignGeneration({ design, project, page, images, updatePage, upload, uploading, flush, connectionStatus, openConnection, importLayers, openLayerPage }) {
  const [jobs, setJobs] = useState([]), [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(""), [historyError, setHistoryError] = useState("");
  const mounted = useRef(false), sequence = useRef(0), action = useRef(false);
  const running = jobs.find((job) => ACTIVE.has(job.status));
  const pageJobs = jobs.filter((job) => job.design.pageId === page.id), selected = pageJobs.find((job) => job.id === selectedId) || pageJobs[0];
  const savedLayout = selected?.design.references.find((reference) => reference.role === "layout");
  const savedStyle = selected?.design.references.find((reference) => reference.role === "style");
  const result = selected?.images[0], style = project.assets.find((asset) => asset.id === page.styleAsset);
  const templateReferences = project.assets.filter(({ id }) => project.referenceAssets?.includes(id));
  const pageReference = templateReferences.find(({ id }) => id === page.templateReference);
  const templatePreview = !selected && (pageReference || (templateReferences.includes(style) ? style : null));
  const layered = result && project.pages.find((item) => item.layerSource?.jobId === selected.id && item.layerSource.imageId === result.id);
  const refresh = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const values = await design.listJobs(project.id);
      if (mounted.current && request === sequence.current) {
        setJobs(values.filter((value) => value.projectId === project.id && value.kind === "design" && value.design));
        setHistoryError("");
      }
    } catch (error) { if (mounted.current && request === sequence.current) setHistoryError(error.message); }
    finally { if (mounted.current && request === sequence.current) setLoading(false); }
  }, [design, project.id]);
  useEffect(() => {
    mounted.current = true; void refresh(); window.addEventListener("focus", refresh);
    return () => { mounted.current = false; sequence.current++; window.removeEventListener("focus", refresh); };
  }, [refresh]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(refresh, 1250);
    return () => clearInterval(timer);
  }, [running?.id, refresh]);

  async function operate(run, { show = false, refreshOnFailure = false } = {}) {
    if (action.current) return;
    action.current = true; setBusy(true); setError("");
    try {
      const update = await run();
      if (!mounted.current || !update?.id) return;
      sequence.current++;
      setJobs((values) => [update, ...values.filter((value) => value.id !== update.id)]);
      if (show) setSelectedId(update.id);
    } catch (error) {
      if (mounted.current) { setError(error.message); if (refreshOnFailure) await refresh(); }
    } finally { action.current = false; if (mounted.current) setBusy(false); }
  }
  const generate = () => operate(async () => { await flush(); return design.generate(project, page, connectionStatus); }, { show: true, refreshOnFailure: true });
  return <div className="design-generation">
    <section className="design-review" aria-label="原型与效果图对照">
      <div className="design-review-grid">
        <figure><figcaption>{savedLayout ? "本次生成的原型" : "当前原型"}<small>{selected ? `${selected.design.width} × ${selected.design.height}` : `${page.width} × ${page.height}`}</small></figcaption>
          <div className="design-review-image">{savedLayout ? <img src={savedLayout.url} alt="生成时提交的原型" /> : <DesignSheet page={page} media={design.media} images={images} label="当前原型" />}</div>
        </figure>
        <figure><figcaption>{templatePreview ? "模板成品参考" : "UI 效果图"}<small>{templatePreview?.name || (result ? `${result.width} × ${result.height}` : selected && STATUSES[selected.status])}</small></figcaption>
          <div className="design-review-image">{result ? <img src={result.url} alt="生成的 UI 效果图" /> : templatePreview ? <img src={templatePreview.source} alt="模板成品参考图" /> : <div className="design-no-result">
            {selected && ACTIVE.has(selected.status) ? <LoaderCircle className="design-spin" size={25} /> : <Images size={25} />}
            <p>{selected ? selected.error || STATUSES[selected.status] : "生成后在这里查看效果图"}</p>
          </div>}</div>
        </figure>
      </div>
      {selected && <div className="design-result-toolbar">
        <div className="design-result-source">{savedStyle && <img src={savedStyle.url} alt="生成时提交的风格图" />}
          <div><strong>{selected.provider.label}</strong><small title={selected.prompt}>{selected.prompt}</small></div></div>
        {result && <div className="design-result-actions">
          <button className="button" disabled={busy} onClick={() => void operate(() => design.saveResult(selected, result))}><Download size={15} /> 下载效果图</button>
          <label className={`button design-file-button${uploading ? " is-busy" : ""}`}><Layers size={15} /><span>导入分层页</span>
            <input type="file" aria-label="导入分层页" accept=".json,application/json" disabled={busy || uploading} onChange={(event) => {
              const file = event.target.files[0]; event.target.value = ""; if (file) importLayers(file, selected, result);
            }} /></label>
          {layered && <button className="button" onClick={() => openLayerPage(layered.id)}>打开分层页</button>}
        </div>}
        {["failed", "cancelled"].includes(selected.status) && <button className="button" disabled={busy || Boolean(running)}
          onClick={() => void operate(() => design.retryJob(selected.id), { show: true, refreshOnFailure: true })}><RotateCcw size={15} /> 用原参考重试</button>}
      </div>}
    </section>
    <aside className="design-inspector design-generation-inspector" aria-label="效果图设置">
      <section className="design-controls">
        <h3>参考与生成</h3>
        <div className="design-provider"><Sparkles size={17} /><span>{connectionStatus?.connected ? connectionStatus.label : "选择 AI 连接"}</span>
          <button className="button design-quiet" onClick={openConnection}>{connectionStatus?.connected ? "设置" : "连接"}</button></div>
        <div className="design-style-preview">{style ? <img src={style.source} alt="当前风格参考图" /> : <ImagePlus size={23} />}
          <div><strong>风格参考图</strong><small title={style?.name}>{style?.name || "可选 · PNG / JPEG / WebP"}</small></div>
          {style && <button className="icon-button" aria-label="移除风格图" onClick={() => updatePage({ styleAsset: null })}><Trash2 size={15} /></button>}
        </div>
        {templateReferences.length > 0 && <div className="design-reference-picker" role="group" aria-label="模板风格图">
          <strong>模板风格图</strong>
          <div>{templateReferences.map((asset) => <button key={asset.id} type="button" title={asset.name} aria-label={`选用 ${asset.name}`}
            aria-pressed={style?.id === asset.id} disabled={uploading} onClick={() => updatePage({ styleAsset: asset.id })}>
            <img src={asset.source} alt="" loading="lazy" />
          </button>)}</div>
        </div>}
        <label className={`button design-file-button${uploading ? " is-busy" : ""}`}><ImagePlus size={15} /><span>{style ? "替换风格图" : "导入风格图"}</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="风格参考图" disabled={uploading} onChange={(event) => {
            const file = event.target.files[0]; event.target.value = ""; if (file) upload(file);
          }} /></label>
        <label className="design-field"><span>生成要求</span><textarea aria-label="生成要求" rows={5} maxLength={4000} value={page.prompt}
          placeholder="例如：深海幻想风，保留按钮、属性区和底部导航的位置。" onChange={(event) => updatePage({ prompt: event.target.value }, `prompt-${page.id}`)} /></label>
        <button className="button primary design-generate-button" disabled={loading || busy || uploading || Boolean(running) || !connectionStatus?.connected || !page.prompt.trim()}
          onClick={() => void generate()}>{busy || running ? <LoaderCircle size={16} className="design-spin" /> : <Sparkles size={16} />}{running ? "正在生成…" : "生成 UI 效果图"}</button>
        {running && <div className="design-running"><small>{running.design.name} · {STATUSES[running.status]}</small>
          <button className="button design-quiet" disabled={busy} onClick={() => void operate(() => design.cancelJob(running.id))}>取消生成</button></div>}
        {error && <p className="design-notice" role="alert">{error}</p>}
      </section>
      <section className="design-controls">
        <div className="design-section-heading"><h3>本页生成记录</h3>{pageJobs.length > 0 && <small>{pageJobs.length}</small>}</div>
        {historyError && <div className="design-notice" role="alert">{historyError} <button className="button design-quiet" onClick={() => void refresh()}>重试</button></div>}
        {!pageJobs.length && <p className="design-muted">{loading ? "正在读取记录…" : "还没有记录"}</p>}
        <div className="design-history-list">{pageJobs.map((job) => <button key={job.id} aria-pressed={job.id === selected?.id} onClick={() => setSelectedId(job.id)}>
          <span>{new Date(job.createdAt).toLocaleString("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
          <small>{STATUSES[job.status]}</small></button>)}</div>
      </section>
    </aside>
  </div>;
}
