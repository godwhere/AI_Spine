import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, FileUp, FolderOpen, LayoutTemplate, LoaderCircle, Plus } from "lucide-react";
import { DESIGN_PRESETS, newDesignPage } from "../../application/design-project.js";
import { DesignEditor } from "./DesignEditor.jsx";
import { DesignSheet } from "./DesignCanvas.jsx";
import "./design.css";

const STARTERS = ["lobby", "character", "battle"].map((id) => {
  let index = 0;
  return { id, name: DESIGN_PRESETS[id].name, page: newDesignPage(id, () => `preview-${++index}`) };
});

export default function DesignStudio({ design, exitRef, connectionStatus, openConnection }) {
  const [project, setProject] = useState(null), [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const action = useRef(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setProjects(await design.repository.list()); setError(""); }
    catch (error) { setError(error.message); }
    finally { setLoading(false); }
  }, [design]);
  useEffect(() => {
    if (project) return;
    void load(); window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [project, load]);
  async function open(run) {
    if (action.current) return;
    action.current = true; setBusy(true); setError("");
    try {
      const record = await run();
      if (!record) { await load(); throw new Error("设计项目已无法读取，请刷新列表。"); }
      setProject(record);
    } catch (error) { setError(error.message); }
    finally { action.current = false; setBusy(false); }
  }
  return <main className="design-studio">
    {project ? <DesignEditor key={project.id} record={project} design={design} exitRef={exitRef} onClose={() => setProject(null)} onCopy={setProject}
      connectionStatus={connectionStatus} openConnection={openConnection} /> : <div className="design-hub">
      <div className="design-hub-content">
        <header className="design-hub-heading"><div><h1>iDesign</h1><p>搭建游戏界面原型，用布局和风格参考生成 UI 效果图。</p></div>
          <div className="design-hub-actions"><label className={`button design-file-button${busy ? " is-busy" : ""}`}><FileUp size={16} /><span>导入 JSON</span>
            <input type="file" aria-label="导入 iDesign JSON" accept=".json,application/json" disabled={busy} onChange={(event) => {
              const file = event.target.files[0]; event.target.value = ""; if (file) void open(() => design.importFile(file));
            }} /></label>
            <button className="button primary" disabled={busy || loading} onClick={() => void open(() => design.create())}>{busy ? <LoaderCircle size={16} className="design-spin" /> : <Plus size={16} />} 新建设计</button></div>
        </header>
        {error && <div className="design-notice" role="alert">{error} <button className="button design-quiet" onClick={() => void load()}>刷新列表</button></div>}
        <section className="design-hub-section" aria-labelledby="design-projects-title">
          <div className="design-section-heading"><h2 id="design-projects-title">我的设计</h2>{projects.length > 0 && <small>{projects.length} 个项目</small>}</div>
          {loading ? <p className="design-muted">正在读取本机设计…</p> : projects.length ? <div className="design-project-grid">{projects.map((item) => <button key={item.id}
            className="design-project-card" disabled={busy} onClick={() => void open(() => design.repository.get(item.id))}>
            <span className="design-project-icon"><FolderOpen size={21} /></span><span><strong>{item.name}</strong><small>{item.pageCount} 页 · {item.width} × {item.height}</small></span><ArrowUpRight size={17} /></button>)}</div>
            : <div className="design-project-empty"><FolderOpen size={23} /><div><strong>还没有设计</strong><p>新建空白项目，或选一个模板开始。</p></div></div>}
        </section>
        <section className="design-hub-section" aria-labelledby="design-starters-title">
          <div className="design-section-heading"><h2 id="design-starters-title">原型模板</h2><LayoutTemplate size={18} /></div>
          <div className="design-template-grid">{STARTERS.map(({ id, name, page }) => <button className="design-template-card" key={id} aria-label={`使用模板 ${name}`}
            disabled={busy || loading} onClick={() => void open(() => design.create(id))}>
            <div className="design-template-preview"><DesignSheet page={page} media={design.media} /></div>
            <div className="design-template-caption"><div><strong>{name}</strong><small>{page.width} × {page.height} px</small></div><ArrowUpRight size={17} /></div>
          </button>)}</div>
        </section>
      </div>
    </div>}
  </main>;
}
