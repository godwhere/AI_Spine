import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Copy, FilePlus2, Layers, LoaderCircle, Plus, Search, X } from "lucide-react";
import { PANEL_GUIDES, PANEL_SOURCES } from "../../application/design-panels.js";
import { PANEL_COUNT, PANEL_GROUPS, PANEL_PRINCIPLES, addPanelBrief, findPanels, panelExample, panelNotes, suggestedPanel } from "../../application/design-panel-library.js";
import { DesignSheet } from "./DesignCanvas.jsx";
import "./panel-guide.css";

const fromLink = () => {
  const [, key, index] = /^#panels(?:\/([a-z-]+)(?:\/(\d+))?)?$/.exec(location.hash) || [];
  const panel = PANEL_GUIDES.find((item) => item.id === key);
  if (!panel && location.hash !== "#panels") return null;
  return { id: panel?.id || "home", index: panel?.pages[index] ? Number(index) : 0 };
};

export function PanelGuideButton({ design, project, page, onApply, onCreate, disabled }) {
  const [open, setOpen] = useState(() => page ? null : fromLink());
  useEffect(() => {
    if (page) return;
    const navigate = () => setOpen(fromLink());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [page]);
  function close() {
    setOpen(null);
    if (!page && fromLink()) history.replaceState(history.state, "", location.pathname + location.search);
  }
  function show() {
    const item = suggestedPanel(project, page);
    setOpen({ id: item.id, index: Math.max(0, item.pages.indexOf(page?.name)) });
  }
  return <>
    <button type="button" className={page ? "pg-trigger" : "button pg-trigger"} onClick={show} disabled={disabled} aria-haspopup="dialog">
      <BookOpen size={16} /> 面板经验
    </button>
    {open && <PanelGuide key={open.id + open.index} initial={open} page={page} design={design} onClose={close}
      onCreate={onCreate} onApply={onApply} />}
  </>;
}

// Read only the selected local project. Rapid changes cannot replace a new preview with an older reply.
function useExample(design, item, state) {
  const [library, setLibrary] = useState(null), [record, setRecord] = useState(null);
  const [preview, setPreview] = useState(null), [error, setError] = useState(""), [loadError, setLoadError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    setLoadError("");
    design.repository.library().then((value) => { if (live) setLibrary(value.projects); },
      (failure) => { if (live) setLoadError(failure.message); });
    return () => { live = false; };
  }, [design, attempt]);

  const source = library?.find((p) => p.name === item?.project);
  useEffect(() => {
    setError("");
    if (!source || record?.id === source.id && record.revision === source.revision) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const value = await design.repository.get(source.id);
        if (live) setRecord({ id: source.id, revision: source.revision, doc: value?.document });
      } catch (failure) {
        if (live) setError(failure.message);
      }
    }, 90);
    return () => { live = false; clearTimeout(timer); };
  }, [design, source, record, attempt]);

  const doc = source && record?.id === source.id && record.revision === source.revision ? record.doc : null;
  const example = useMemo(() => {
    if (!library || !item || source && doc === null) return null;
    return panelExample(item, state, doc, design.createId);
  }, [library, item, state, source, doc, design]);
  useEffect(() => {
    let live = true;
    if (example) setError("");
    if (example) design.media.loadImages(example.assets).then((images) => {
      if (live) setPreview({ example, images });
    }, (failure) => { if (live) setError(failure.message); });
    return () => { live = false; };
  }, [design, example, attempt]);
  return { ready: preview?.example === example ? preview : null, error: loadError || error,
    retry: () => { setRecord(null); setLibrary(null); retry((v) => v + 1); } };
}

function PanelGuide({ initial, design, page, onClose, onApply, onCreate }) {
  const dialog = useRef(null), selected = useRef(null), list = useRef(null);
  const [group, setGroup] = useState(""), [query, setQuery] = useState("");
  const [choice, setChoice] = useState(initial);
  const [status, setStatus] = useState(""), [working, setWorking] = useState(false);
  const results = useMemo(() => findPanels(query, group), [query, group]);
  const item = results.find((g) => g.id === choice.id) || results[0];
  const index = item?.id === choice.id ? choice.index : 0;
  const state = item?.pages[index], meta = PANEL_SOURCES[item?.panel];
  const { ready, error, retry } = useExample(design, item, state);
  const missing = ready && !ready.example.pages[0].nodes.length;
  const next = page && item ? addPanelBrief(page.prompt, item) : "";
  const applied = page && next === page.prompt;
  const tooLong = next.length > 4000;
  const choose = (id, index = 0) => setChoice({ id, index });
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    if (window.matchMedia("(pointer: fine)").matches) element.querySelector("input")?.focus();
    return () => element.close();
  }, []);
  useEffect(() => {
    setStatus("");
    if (item && !page) history.replaceState(history.state, "", "#panels/" + item.id + "/" + index);
  }, [item, page, index]);
  useEffect(() => {
    const reveal = () => {
      const row = selected.current, nav = list.current;
      if (!row || !nav) return;
      const box = nav.getBoundingClientRect(), target = row.getBoundingClientRect();
      nav.scrollTop += Math.min(0, target.top - box.top) + Math.max(0, target.bottom - box.bottom);
      nav.scrollLeft += Math.min(0, target.left - box.left) + Math.max(0, target.right - box.right);
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(list.current);
    reveal();
    return () => observer.disconnect();
  }, [item, results]);
  function clear() {
    setQuery(""); setGroup(""); list.current.scrollTop = 0;
  }
  async function copy() {
    try { await navigator.clipboard.writeText(panelNotes(item)); setStatus("已复制"); }
    catch { setStatus("请选中文字复制"); }
  }
  async function use() {
    if (page) { onApply(next); onClose(); return; }
    setWorking(true);
    try {
      const created = await design.copy(ready.example);
      onClose();
      onCreate(created);
    } catch (failure) { setStatus(failure.message); setWorking(false); }
  }
  return <dialog ref={dialog} className="panel-guide" aria-labelledby="pg-title"
    onKeyDown={(e) => e.stopPropagation()} onCancel={(e) => { e.preventDefault(); if (!working) onClose(); }}
    onClick={(e) => { if (e.target === dialog.current && !working) onClose(); }}>
    <div className="pg-body">
      <header className="pg-header">
        <BookOpen size={21} /><h2 id="pg-title">面板经验</h2>
        <span>奇点回响 · {PANEL_COUNT} 个面板 · {PANEL_GUIDES.length} 个场景</span>
        <button className="icon-button" aria-label="关闭面板经验" onClick={onClose} disabled={working}><X size={19} /></button>
      </header>
      <div className="pg-layout" inert={working}>
        <aside className="pg-index" aria-label="面板目录">
          <label className="pg-search"><Search size={16} />
            <input aria-label="搜索面板经验" value={query} placeholder="搜索面板、操作或组件" type="search"
              onChange={(e) => { setQuery(e.target.value); list.current.scrollTop = 0; }} />
          </label>
          <select aria-label="面板分类" value={group} onChange={(e) => { setGroup(e.target.value); setChoice({ id: "", index: 0 }); list.current.scrollTop = 0; }}>
            <option value="">全部分类</option>
            {PANEL_GROUPS.map((g) => <option key={g}>{g}</option>)}
          </select>
          <nav ref={list} aria-label="经验场景" className="pg-list">
            {results.map((g, n) => <div key={g.id}>
              {g.group !== results[n - 1]?.group && <h3>{g.group}</h3>}
              <button type="button" ref={g === item ? selected : null} aria-pressed={g === item} onClick={() => choose(g.id)}>
                {g.title}{g === item && <ChevronRight size={15} />}
              </button>
            </div>)}
            {!results.length && <p>没有找到匹配的场景</p>}
          </nav>
          <div className="pg-count"><span aria-live="polite">{results.length} 个场景</span>
            {(group || query) && <button onClick={clear}>清空筛选</button>}</div>
        </aside>
        {!item ? <div className="pg-empty"><Search size={30} />换个关键词，或查看全部场景。
          <button className="button" onClick={clear}><ArrowLeft size={16} /> 全部场景</button></div> : <>
          <section className="pg-preview" aria-label="原型参考">
            <div className="pg-surface">
              {error ? <div className="pg-empty" role="alert">{error}<button className="button" onClick={retry}>重新读取</button></div>
                : !ready ? <LoaderCircle size={22} className="design-spin" aria-label="读取参考原型" />
                  : missing ? <div className="pg-empty"><Layers size={29} />本机没有对应原型，可使用经验和空白画布。</div>
                    : <DesignSheet media={design.media} page={ready.example.pages[0]} images={ready.images} label={item.title + "原型参考"} />}
            </div>
            <div className="pg-variants">
              <button className="icon-button" disabled={!index} aria-label="上一状态" onClick={() => choose(item.id, index - 1)}><ChevronLeft size={18} /></button>
              <select value={index} aria-label="原型状态" onChange={(e) => choose(item.id, Number(e.target.value))}>
                {item.pages.map((s, n) => <option key={s} value={n}>{item.pages.length === 1 ? item.title : (n + 1) + " / " + item.pages.length + "　" + s}</option>)}
              </select>
              <button className="icon-button" disabled={index >= item.pages.length - 1} aria-label="下一状态" onClick={() => choose(item.id, index + 1)}><ChevronRight size={18} /></button>
            </div>
          </section>
          <section className="pg-guide" key={item.id} aria-label="设计经验">
            <div className="pg-copy">
              <small>{item.group}</small><h2>{item.title}</h2><p className="pg-intro">{item.goal}</p>
              {[["布局", item.layout], ["交互", item.interaction], ["适配与边界", item.check]].map(([title, content]) =>
                <div className="pg-note" key={title}><h3>{title}</h3><p>{content}</p></div>)}
              <details><summary>通用设计与动效</summary>{PANEL_PRINCIPLES.map(([label, text]) =>
                <p key={label}><b>{label}</b>　{text}</p>)}</details>
              <details><summary>来源与可复用组件</summary>
                <p>本机原型　{item.project} · {state}</p>
                <p>编辑源　{meta.source}.prefab</p>
                <p>登记面板　{item.panel}</p>
                {meta.parts && <p>内部区域　{meta.parts.join("、")}</p>}
                {meta.children && <p>子组件　{meta.children.join("、")}</p>}
                <p>原型用于对照布局，旧版本的入口和状态以现行交互说明为准。</p>
              </details>
            </div>
            <div className="pg-footer">
              <p role="status">{status || (tooLong ? "追加后超过 4000 字，请先缩短本页要求。" : page ? "保留原文，追加到本页生成要求，可撤销。" :
                ready && !missing ? ready.example.pages[0].nodes.length + " 个可编辑图层 · 新建设计会保留原稿" : "新设计将带入此场景的生成要求。")}</p>
              <div><button className="button" onClick={copy} disabled={working}>{status === "已复制" ? <Check size={15} /> : <Copy size={15} />} 复制经验</button>
                <button className="button primary" onClick={use} disabled={working || (page ? tooLong || applied : !ready || Boolean(error))}>
                  {page ? <Plus size={16} /> : <FilePlus2 size={16} />}{page ? (applied ? "本页已应用" : "应用到本页") : missing ? "用经验新建" : "以此页新建"}
                </button></div>
            </div>
          </section>
        </>}
      </div>
    </div>
  </dialog>;
}

