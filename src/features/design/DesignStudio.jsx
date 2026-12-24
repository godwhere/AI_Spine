import { useCallback, useEffect, useRef, useState } from "react";
import { PanelGuideButton } from "./DesignPanelGuide.jsx";
import { ArrowLeft, ArrowUpRight, FileUp, FolderOpen, LayoutTemplate, LoaderCircle, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DESIGN_TEMPLATES, newDesignPage } from "../../application/design-project.js";
import { DesignEditor } from "./DesignEditor.jsx";
import { DesignSheet } from "./DesignCanvas.jsx";
import "./design.css";

const STARTERS = Object.entries(DESIGN_TEMPLATES).map(([id, { name, pages }]) => {
  let index = 0;
  const page = newDesignPage(id, () => `preview-${++index}`);
  const cover = pages[0].reference;
  const details = cover ? `${pages.length} 页 · 逐页对照成品` : `${page.width} × ${page.height} px`;
  return { id, name, page, details, cover };
});
const EMPTY_LIBRARY = { projects: [], trashedDesigns: [], trashedTemplates: [] };

function TrashItems({ kind, heading, items, busy, restore }) {
  if (!items.length) return null;
  const Icon = kind === "design" ? FolderOpen : LayoutTemplate;
  const kindName = kind === "design" ? "设计" : "模板";
  return <section className="design-trash-group" aria-label={heading}>
    <h3>{heading}</h3>
    <ul className="design-trash-list">{items.map((item) => <li key={item.id}>
      <span className="design-project-icon"><Icon size={20} aria-hidden="true" /></span>
      <div className="design-trash-name"><strong title={item.name}>{item.name}</strong>
        {kind === "design" && <small>{item.pageCount} 页 · {item.width} × {item.height}</small>}
      </div>
      <button className="button" aria-label={`恢复${kindName} ${item.name}`} disabled={busy}
        onClick={() => void restore(kind, item)}><RotateCcw size={15} /> 恢复</button>
    </li>)}</ul>
  </section>;
}

export default function DesignStudio({ design, exitRef, connectionStatus, openConnection }) {
  const [project, setProject] = useState(null), [library, setLibrary] = useState(EMPTY_LIBRARY);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [showTrash, setShowTrash] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const action = useRef(false), readSequence = useRef(0), trashNavigation = useRef(null);
  const load = useCallback(async () => {
    const sequence = ++readSequence.current;
    try {
      const result = await design.repository.library();
      if (sequence === readSequence.current) { setLibrary(result); setError(""); }
    } catch (failure) { if (sequence === readSequence.current) setError(failure.message); }
    finally { if (sequence === readSequence.current) setLoading(false); }
  }, [design]);
  useEffect(() => {
    if (project) return;
    void load(); window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [project, load]);
  useEffect(() => {
    if (notice) trashNavigation.current?.focus({ preventScroll: true });
  }, [notice]);
  async function operate(run) {
    if (action.current) return;
    action.current = true; setBusy(true); setError(""); setNotice("");
    try { await run(); }
    catch (failure) {
      if (["DESIGN_CHANGED", "DESIGN_TEMPLATE_TRASHED"].includes(failure.code)) await load();
      setError(failure.message);
    } finally { action.current = false; setBusy(false); }
  }
  function open(run) {
    return operate(async () => {
      const record = await run();
      if (!record) { await load(); throw new Error("设计项目已无法读取，请刷新列表。"); }
      setProject(record);
    });
  }
  function move(kind, item, restoring = false) {
    return operate(async () => {
      const command = restoring ? "restore" : "trash";
      await design.repository[command]({ kind, id: item.id, revision: item.revision });
      await load();
      setNotice(restoring ? `已恢复「${item.name}」。` : `已将「${item.name}」移到回收站。`);
    });
  }
  const { projects, trashedDesigns, trashedTemplates } = library;
  const trashedTemplateIds = new Set(trashedTemplates.map(({ id }) => id));
  const starters = STARTERS.filter(({ id }) => !trashedTemplateIds.has(id));
  const templateTrash = STARTERS.filter(({ id }) => trashedTemplateIds.has(id));
  const totalTrash = trashedDesigns.length + templateTrash.length;

  return <main className="design-studio">
    {project ? <DesignEditor key={project.id} record={project} design={design} exitRef={exitRef} onClose={() => setProject(null)} onCopy={setProject}
      connectionStatus={connectionStatus} openConnection={openConnection} /> : <div className="design-hub">
      <div className="design-hub-content">
        <header className="design-hub-heading"><div><h1>iDesign</h1><p>搭建游戏界面原型，用布局和风格参考生成 UI 效果图。</p></div>
          <div className="design-hub-actions">
            {!showTrash && <PanelGuideButton design={design} onCreate={setProject} disabled={busy} />}
            <button className="button" ref={trashNavigation} disabled={busy} onClick={() => {
              setShowTrash(!showTrash); setNotice(""); void load();
            }}>
              {showTrash ? <><ArrowLeft size={16} /> 返回设计库</> : <><Trash2 size={16} /> 回收站</>}
            </button>
            {!showTrash && <>
              <label className={`button design-file-button${busy ? " is-busy" : ""}`}><FileUp size={16} /><span>导入 JSON</span>
                <input type="file" aria-label="导入 iDesign JSON" accept=".json,application/json" disabled={busy || loading} onChange={(event) => {
                  const file = event.target.files[0]; event.target.value = ""; if (file) void open(() => design.importFile(file));
                }} />
              </label>
              <button className="button primary" disabled={busy || loading} onClick={() => void open(() => design.create())}>
                {busy ? <LoaderCircle size={16} className="design-spin" /> : <Plus size={16} />} 新建设计
              </button>
            </>}
          </div>
        </header>
        {error && <div className="design-notice" role="alert">{error} <button className="button design-quiet" disabled={busy} onClick={() => void load()}>刷新列表</button></div>}
        {notice && <p className="design-hub-status" role="status">{notice}</p>}
        {showTrash ? <section className="design-hub-section" aria-labelledby="design-trash-title">
          <div className="design-section-heading"><h2 id="design-trash-title">回收站</h2>{totalTrash > 0 && <small>{totalTrash} 项</small>}</div>
          {loading ? <p className="design-muted">正在读取回收站…</p> : totalTrash ? <>
            <TrashItems kind="design" heading="设计" items={trashedDesigns} busy={busy} restore={(kind, item) => move(kind, item, true)} />
            <TrashItems kind="template" heading="原型模板" items={templateTrash} busy={busy} restore={(kind, item) => move(kind, item, true)} />
          </> : <div className="design-project-empty"><Trash2 size={23} /><strong>回收站为空</strong></div>}
        </section> : <>
          <section className="design-hub-section" aria-labelledby="design-projects-title">
            <div className="design-section-heading"><h2 id="design-projects-title">我的设计</h2>{projects.length > 0 && <small>{projects.length} 个项目</small>}</div>
            {loading ? <p className="design-muted">正在读取本机设计…</p> : projects.length ? <div className="design-project-grid">{projects.map((item) =>
              <div className="design-gallery-item" key={item.id}>
                <button className="design-project-card" disabled={busy} onClick={() => void open(() => design.repository.get(item.id))}>
                  <span className="design-project-icon"><FolderOpen size={21} /></span>
                  <span><strong>{item.name}</strong><small>{item.pageCount} 页 · {item.width} × {item.height}</small></span><ArrowUpRight size={17} />
                </button>
                <button className="icon-button design-card-remove" aria-label={`删除设计 ${item.name}`} title="移到回收站" disabled={busy}
                  onClick={() => void move("design", item)}><Trash2 size={17} /></button>
              </div>)}</div> : <div className="design-project-empty"><FolderOpen size={23} /><div><strong>还没有设计</strong><p>新建空白项目，或选一个模板开始。</p></div></div>}
          </section>
          <section className="design-hub-section" aria-labelledby="design-starters-title">
            <div className="design-section-heading"><h2 id="design-starters-title">原型模板</h2><LayoutTemplate size={18} /></div>
            {starters.length ? <div className="design-template-grid">{starters.map((item) => <div className="design-gallery-item" key={item.id}>
              <button className="design-template-card" aria-label={`使用模板 ${item.name}`} disabled={busy || loading}
                onClick={() => void open(() => design.create(item.id))}>
                <div className={`design-template-preview${item.cover ? " has-reference" : ""}`}>
                  <DesignSheet page={item.page} media={design.media} />
                  {item.cover && <img src={item.cover.url} alt={item.cover.name} loading="lazy" />}
                </div>
                <div className="design-template-caption"><div><strong>{item.name}</strong><small title={item.details}>{item.details}</small></div><ArrowUpRight size={17} /></div>
              </button>
              <button className="icon-button design-card-remove" aria-label={`删除模板 ${item.name}`} title="移到回收站" disabled={busy || loading}
                onClick={() => void move("template", item)}><Trash2 size={17} /></button>
            </div>)}</div> : <div className="design-project-empty"><LayoutTemplate size={23} /><div><strong>模板库为空</strong><p>可从回收站恢复模板。</p></div></div>}
          </section>
        </>}
      </div>
    </div>}
  </main>;
}
