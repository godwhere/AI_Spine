import { isDesignProjectId, validateDesignDocument } from "../../shared/domain/design.mjs";

export function initializeDesignProjects(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS idesign_projects (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL,
    page_count INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, mutation_id TEXT NOT NULL, document TEXT NOT NULL
  )`);
}

const summaryColumns = "id, name, revision, updated_at AS updatedAt, page_count AS pageCount, width, height";
const conflict = () => Object.assign(new Error("此设计已在另一个窗口更新。可导出当前 JSON，再导入为新设计。"), { code: "DESIGN_CHANGED" });

export function callDesignProjects(db, operation, [value, options]) {
  if (operation === "list") return db.prepare(`SELECT ${summaryColumns} FROM idesign_projects ORDER BY updated_at DESC, id`).all();
  if (operation === "get") {
    if (!isDesignProjectId(value)) throw new Error("设计项目标识无效。");
    const row = db.prepare(`SELECT ${summaryColumns}, document FROM idesign_projects WHERE id=?`).get(value);
    return row ? { ...row, document: JSON.parse(row.document) } : null;
  }
  if (operation !== "save") throw new Error("设计项目操作不存在。");
  const { expectedVersion, mutationId } = options || {};
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0 || typeof mutationId !== "string" || !/^[\w-]{1,80}$/.test(mutationId))
    throw new Error("设计保存版本信息无效。");
  const document = validateDesignDocument(value), body = JSON.stringify(document);
  const previous = db.prepare("SELECT revision, mutation_id AS mutationId FROM idesign_projects WHERE id=?").get(document.id);
  if (previous?.mutationId === mutationId) {
    const saved = db.prepare(`SELECT ${summaryColumns}, document FROM idesign_projects WHERE id=?`).get(document.id);
    if (saved.document !== body || saved.revision !== expectedVersion + 1) throw conflict();
    const { document: _, ...receipt } = saved;
    return receipt;
  }
  if ((previous?.revision || 0) !== expectedVersion) throw conflict();
  const { id, name, pages } = document, { width, height } = pages[0];
  const revision = expectedVersion + 1, updatedAt = new Date().toISOString(), pageCount = pages.length;
  db.prepare(`INSERT INTO idesign_projects (id, name, revision, updated_at, page_count, width, height, mutation_id, document)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, revision=excluded.revision,
    updated_at=excluded.updated_at, page_count=excluded.page_count, width=excluded.width, height=excluded.height,
    mutation_id=excluded.mutation_id, document=excluded.document`).run(id, name, revision, updatedAt, pageCount, width, height, mutationId, body);
  return { id, name, revision, updatedAt, pageCount, width, height };
}
