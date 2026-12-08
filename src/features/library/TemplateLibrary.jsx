import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Bookmark, FolderOpen, Grid3X3, Layers, List, LoaderCircle, Plus, Search, Upload, X } from "lucide-react";
import { SpineViewer } from "../../components/SpineViewer.jsx";
import { PreviewTransport } from "../../components/PreviewTransport.jsx";
import { ResourceThumbnail } from "../../components/ResourceThumbnail.jsx";

function FavoriteButton({ item, name, favorites, onToggle }) {
  const saved = favorites.has(String(item.id));
  return <button type="button" className="icon-button template-favorite" aria-label={`收藏模板 ${name}`}
    title={saved ? "取消收藏" : "收藏模板"} aria-pressed={saved} onClick={() => onToggle(item.id)}>
    <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
  </button>;
}

export function TemplateLibrary({
  countRegions, catalog, total, visibleTemplates, selectedTemplate, onSelect,
  filters, onFiltersChange, onResetFilters, favorites, favoritesOnly, onToggleFavorite, onBrowseTemplates,
  bundle, ready, loading, previewError, onRetry, clock, animation, skin, playing, onAnimation, onTogglePlay,
  onCreate, onImport, projects, onOpen, onDeleteTemplate,
}) {
  const [view, setView] = useState("images");
  const [mobileTemplateId, setMobileTemplateId] = useState(null);
  const [regionCounts, setRegionCounts] = useState({});
  const backButton = useRef(null), searchInput = useRef(null), rows = useRef(null), lastRow = useRef(null);
  const showPreview = Boolean(selectedTemplate && selectedTemplate.id === mobileTemplateId);
  const { type, category, search } = filters;
  const title = favoritesOnly ? "我的收藏" : "模板库";
  const categories = [...new Set(catalog.filter((item) => type === "全部" || item.type === (type === "角色" ? "role" : "effect"))
    .flatMap((item) => item.categories || []))].filter((value) => value !== "全部" && value !== "我创建的");
  const duplicateNames = useMemo(() => {
    const names = new Map();
    for (const item of catalog) names.set(item.name, (names.get(item.name) || 0) + 1);
    return new Set([...names].filter(([, count]) => count > 1).map(([name]) => name));
  }, [catalog]);

  useEffect(() => { setMobileTemplateId(null); }, [favoritesOnly]);
  useEffect(() => {
    if (showPreview && backButton.current?.getClientRects().length) backButton.current.focus();
  }, [showPreview]);
  useLayoutEffect(() => {
    const list = rows.current;
    const selected = list?.querySelector('[aria-current="true"]');
    if (!selected || !list.clientHeight) return;
    const viewport = list.getBoundingClientRect(), row = selected.getBoundingClientRect();
    if (row.top < viewport.top) list.scrollTop += row.top - viewport.top;
    else if (row.bottom > viewport.bottom) list.scrollTop += row.bottom - viewport.bottom;
  }, [view, selectedTemplate?.id, showPreview, favoritesOnly]);

  useEffect(() => {
    if (view !== "list") return;
    const controller = new AbortController();
    for (const item of visibleTemplates) {
      if (item.source === "custom" || Number.isInteger(item.regionCount)) continue;
      void countRegions(item, { signal: controller.signal }).then((count) => {
        if (controller.signal.aborted || count === undefined) return;
        setRegionCounts((previous) => previous[item.id] === count ? previous : { ...previous, [item.id]: count });
      }).catch(() => { /* An unavailable Atlas count stays unknown. */ });
    }
    return () => controller.abort();
  }, [view, visibleTemplates, countRegions]);

  const regionCount = (item) => item?.regionCount ?? regionCounts[item?.id];
  const selectedRegions = bundle?.parts.length ?? regionCount(selectedTemplate);
  const related = selectedTemplate ? projects.filter((project) => String(project.templateId) === String(selectedTemplate.id)) : [];
  const identifier = (item) => item.source === "custom" ? `我的模板 #${String(item.id).slice(-8)}` : `#${item.id}`;
  const templateName = (item) => duplicateNames.has(item.name) || item.source === "custom" ? `${item.name}（${identifier(item)}）` : item.name;
  const selectTemplate = (item, event) => {
    lastRow.current = event.currentTarget;
    onSelect(item.id);
    setMobileTemplateId(item.id);
  };
  const returnToList = () => {
    setMobileTemplateId(null);
    requestAnimationFrame(() => (lastRow.current?.isConnected ? lastRow.current : searchInput.current)?.focus());
  };
  const emptyFavorites = favoritesOnly && total === 0;

  return <section className={`explorer template-explorer${showPreview ? " preview-open" : ""}`} aria-label={title}>
    <div className="explorer-workspace">
      <div className="explorer-list-pane template-browser">
        <div className="template-browser-header">
          <div className="template-browser-heading">
            <h2>{title}</h2>
            <div className="explorer-view-toggle" role="group" aria-label="模板显示方式">
              <button className="icon-button" aria-label="列表视图" title="1 列 · 列表" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={17} /></button>
              <button className="icon-button" aria-label="三列图片视图" title="3 列 · 仅显示图片" aria-pressed={view === "images"} onClick={() => setView("images")}><Grid3X3 size={17} /></button>
            </div>
          </div>
          <div className="explorer-search">
            <Search size={16} aria-hidden="true" />
            <input ref={searchInput} aria-label="搜索模板" placeholder="搜索模板…" value={search} onChange={(event) => onFiltersChange({ search: event.target.value })} />
            {!!search && <button className="icon-button" aria-label="清除搜索" onClick={() => { onFiltersChange({ search: "" }); searchInput.current.focus(); }}><X size={14} /></button>}
          </div>
        </div>

        <div className="template-categories" aria-label="模板分类筛选">
          <div role="group" aria-label="模板类型"><strong>类型</strong>{["全部", "角色", "特效"].map((value) => <button key={value}
            aria-pressed={type === value} onClick={() => onFiltersChange({ type: value, category: "全部" })}>{value}</button>)}</div>
          <div role="group" aria-label="模板分类"><strong>分类</strong>{["全部", "我创建的", ...categories].map((value) => <button key={value}
            aria-pressed={category === value} onClick={() => onFiltersChange({ category: value })}>{value}</button>)}</div>
        </div>

        {view === "list" && visibleTemplates.length > 0 && <div className="explorer-columns" aria-hidden="true"><span>名称</span><span>动作</span><span title="Atlas 纹理区域数量">区域</span></div>}
        <div ref={rows} className={`explorer-rows${view === "images" ? " is-images" : ""}`} role="list" aria-label="模板列表">
          {visibleTemplates.map((item) => {
            const selected = item.id === selectedTemplate?.id;
            const name = templateName(item);
            const regions = selected && bundle ? bundle.parts.length : regionCount(item);
            return <div key={item.id} className="template-row" role="listitem" aria-label={`选择模板 ${name}`}>
              <button type="button" className={`explorer-row${selected ? " selected" : ""}`} aria-label={`预览模板 ${name}`}
                aria-current={selected ? "true" : undefined} title={name} onClick={(event) => selectTemplate(item, event)}>
                <span className="explorer-thumbnail">{item.source === "custom" ? <ResourceThumbnail src={item.thumbnail} /> : <img src={item.thumbnail} alt="" loading="lazy" />}</span>
                <span className="explorer-row-name"><strong>{item.name}{duplicateNames.has(item.name) && <small className="template-identifier"> {identifier(item)}</small>}</strong>
                  <small>{item.source === "custom" ? "我创建的 · " : item.type === "effect" ? "特效 · " : ""}{item.categories.join(" / ")}</small></span>
                <span className="explorer-cell" title={`${item.animationCount} 个动作`}>{selected && bundle ? bundle.animations.length : item.animationCount}</span>
                <span className="explorer-cell" title={regions == null ? "Atlas 纹理区域数未知" : `${regions} 个 Atlas 纹理区域`}>{regions ?? "—"}</span>
              </button>
              <FavoriteButton item={item} name={name} favorites={favorites} onToggle={onToggleFavorite} />
            </div>;
          })}
          {!visibleTemplates.length && <div className="empty-state template-empty">
            {!ready ? <p role="status"><LoaderCircle className="spin" size={18} />正在读取模板…</p> : <>
              {emptyFavorites ? <Bookmark size={26} /> : <Layers size={26} />}
              <h3>{emptyFavorites ? "还没有收藏的模板" : "没有匹配的模板"}</h3>
              <button className="button" onClick={emptyFavorites ? onBrowseTemplates : onResetFilters}>{emptyFavorites ? "浏览模板" : "清除筛选"}</button>
            </>}
          </div>}
        </div>
        <div className="explorer-list-footer template-browser-footer">
          <span>{visibleTemplates.length} 个模板{visibleTemplates.length !== total && ` / 共 ${total} 个`}</span>
          <button className="button subtle" onClick={onImport}><Upload size={15} />导入工程</button>
        </div>
      </div>

      <section className="explorer-stage template-stage" aria-label="模板动画预览">
        <div className="explorer-stage-heading template-stage-heading">
          <button ref={backButton} className="button subtle explorer-mobile-back" onClick={returnToList}><ArrowLeft size={16} />返回列表</button>
          <div className="template-stage-title">
            <h3 title={selectedTemplate?.name}>{selectedTemplate?.name || "动画预览"}</h3>
            {selectedTemplate && <dl className="template-facts">
              <div><dt>动作</dt><dd>{bundle?.animations.length ?? selectedTemplate.animationCount ?? "—"}</dd></div>
              <div><dt title="Atlas 纹理区域数量">纹理区域</dt><dd>{selectedRegions ?? "—"}</dd></div>
              {bundle?.skins.length > 1 && <div><dt>皮肤</dt><dd>{bundle.skins.length}</dd></div>}
            </dl>}
          </div>
          {selectedTemplate && <div className="template-stage-actions">
            <FavoriteButton item={selectedTemplate} name={templateName(selectedTemplate)} favorites={favorites} onToggle={onToggleFavorite} />
            {selectedTemplate.creationEnabled === false ? <span className="muted">仅预览</span>
              : <button className="button primary" disabled={!bundle} onClick={onCreate}><Plus size={17} />{selectedTemplate.type === "effect" ? "创建特效" : "创建角色"}</button>}
          </div>}
        </div>
        {bundle && <PreviewTransport clock={clock} duration={bundle.durations?.[animation] || 1}
          animation={animation} animations={bundle.animations} onAnimation={onAnimation} onTogglePlay={onTogglePlay} playing={playing} label="模板" />}
        <div className="explorer-canvas">{bundle
          ? <SpineViewer bundle={bundle} clock={clock} animation={animation} skin={skin} label="模板预览" />
          : <div className="viewer-message template-preview-message">
            {loading ? <span role="status"><LoaderCircle size={20} className="spin" />正在加载模板…</span>
              : previewError ? <><span role="alert"><AlertCircle size={18} />{previewError}</span><button className="button" onClick={onRetry}>重新加载模板</button></>
                : "选择模板以预览动画"}
          </div>}
        </div>
      </section>

      <section className="template-related" aria-label="同模板资源">
        <div className="template-related-heading">
          <h3>同模板资源 {selectedTemplate && <span>{related.length}</span>}</h3>
          {selectedTemplate?.source === "custom" && <button className="button danger" disabled={loading} onClick={() => onDeleteTemplate(selectedTemplate)}>删除模板</button>}
        </div>
        {related.length ? <div className="template-related-grid">
          {related.map((project) => (
            <button className="template-related-row" key={project.id} aria-label={`打开资源 ${project.name}`} title={project.name} onClick={() => onOpen(project)}>
              <span className="template-related-thumb">{project.thumbnail ? <img src={project.thumbnail} alt="" loading="lazy" /> : <FolderOpen size={17} />}</span>
              <span>{project.name}</span><ArrowRight size={14} />
            </button>
          ))}
        </div> : <p>{selectedTemplate ? "还没有从此模板创建的资源" : "选择模板以查看相关资源"}</p>}
      </section>
    </div>
  </section>;
}
