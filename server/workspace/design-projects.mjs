import { isDesignProjectId, isDesignTemplateId, validateDesignDocument } from "../../shared/domain/design.mjs";

export function initializeDesignProjects(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS idesign_projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL,
    page_count INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, mutation_id TEXT NOT NULL, document TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS idesign_trash (
    kind TEXT NOT NULL CHECK (kind IN ('design','template')), item_id TEXT NOT NULL, trashed_at TEXT NOT NULL,
    PRIMARY KEY (kind, item_id)
  )`);
}

const summaryColumns = "id, name, revision, updated_at AS updatedAt, page_count AS pageCount, width, height";
const activeDesign = "NOT EXISTS (SELECT 1 FROM idesign_trash WHERE kind='design' AND item_id=idesign_projects.id)";
const failure = (code, message) => Object.assign(new Error(message), { code });
const conflict = (message = "此设计已在另一个窗口更新。可另存副本或导出当前 JSON。") => failure("DESIGN_CHANGED", message);

function isTrashed(db, kind, id) {
  return Boolean(db.prepare("SELECT 1 FROM idesign_trash WHERE kind=? AND item_id=?").get(kind, id));
}

function listDesigns(db) {
  return db.prepare(`SELECT ${summaryColumns} FROM idesign_projects WHERE ${activeDesign} ORDER BY updated_at DESC, id`).all();
}

function setTrashed(db, item, trashed) {
  const { kind, id, revision } = item || {};
  if (kind === "design") {
    if (!isDesignProjectId(id) || !Number.isSafeInteger(revision) || revision < 1) throw new Error("设计项目标识或版本无效。");
    const current = db.prepare("SELECT revision FROM idesign_projects WHERE id=?").get(id);
    if (!current) throw new Error("此设计已无法读取，请刷新列表。");
    if (isTrashed(db, kind, id) === trashed) return true;
    if (current.revision !== revision) throw conflict("此设计已在另一个窗口更新，请核对最新版本后重试。");
    // Both transitions invalidate editor sessions based on the previous revision.
    db.prepare("UPDATE idesign_projects SET revision=revision+1 WHERE id=?").run(id);
  } else {
    if (kind !== "template" || !isDesignTemplateId(id)) throw new Error("原型模板标识无效。");
    if (isTrashed(db, kind, id) === trashed) return true;
  }
  if (trashed) db.prepare("INSERT INTO idesign_trash (kind, item_id, trashed_at) VALUES (?, ?, ?)").run(kind, id, new Date().toISOString());
  else db.prepare("DELETE FROM idesign_trash WHERE kind=? AND item_id=?").run(kind, id);
  return true;
}

export function callDesignProjects(db, operation, [value, options]) {
  if (operation === "list") return listDesigns(db);
  if (operation === "library") return {
    projects: listDesigns(db),
    trashedDesigns: db.prepare(`SELECT ${summaryColumns}, trashed_at AS trashedAt FROM idesign_projects
      JOIN idesign_trash ON kind='design' AND item_id=idesign_projects.id ORDER BY trashed_at DESC, id`).all(),
    trashedTemplates: db.prepare("SELECT item_id AS id, trashed_at AS trashedAt FROM idesign_trash WHERE kind='template' ORDER BY trashed_at DESC, item_id").all(),
  };
  if (operation === "get") {
    if (!isDesignProjectId(value)) throw new Error("设计项目标识无效。");
    const row = db.prepare(`SELECT ${summaryColumns}, document FROM idesign_projects WHERE id=? AND ${activeDesign}`).get(value);
    return row ? { ...row, document: JSON.parse(row.document) } : null;
  }
  if (operation === "trash" || operation === "restore") return setTrashed(db, value, operation === "trash");
  if (operation !== "save") throw new Error("设计项目操作不存在。");
  const { expectedVersion, mutationId, templateId } = options || {};
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || typeof mutationId !== "string" || !/^[\w-]{1,80}$/.test(mutationId))
    throw new Error("设计保存版本信息无效。");
  if (templateId !== undefined && (expectedVersion !== 0 || !isDesignTemplateId(templateId))) throw new Error("创建使用的原型模板无效。");
  const document = validateDesignDocument(value), body = JSON.stringify(document);
  if (isTrashed(db, "design", document.id)) throw failure("DESIGN_TRASHED", "此设计已移到回收站。可另存当前编辑，或恢复后重新打开。");
  const previous = db.prepare("SELECT revision, mutation_id AS mutationId FROM idesign_projects WHERE id=?").get(document.id);
  if (previous?.mutationId === mutationId) {
    const saved = db.prepare(`SELECT ${summaryColumns}, document FROM idesign_projects WHERE id=?`).get(document.id);
    if (saved.document !== body || saved.revision !== expectedVersion + 1) throw conflict();
    const { document: _, ...receipt } = saved;
    return receipt;
  }
  if ((previous?.revision || 0) !== expectedVersion) throw conflict();
  if (templateId && isTrashed(db, "template", templateId)) throw failure("DESIGN_TEMPLATE_TRASHED", "此模板已移到回收站，恢复后即可使用。");
  const { id, name, pages } = document, { width, height } = pages[0];
  const revision = expectedVersion + 1, updatedAt = new Date().toISOString(), pageCount = pages.length;
  db.prepare(`INSERT INTO idesign_projects (id, name, revision, updated_at, page_count, width, height, mutation_id, document)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, revision=excluded.revision,
    updated_at=excluded.updated_at, page_count=excluded.page_count, width=excluded.width, height=excluded.height,
    mutation_id=excluded.mutation_id, document=excluded.document`).run(id, name, revision, updatedAt, pageCount, width, height, mutationId, body);
  return { id, name, revision, updatedAt, pageCount, width, height };
}
