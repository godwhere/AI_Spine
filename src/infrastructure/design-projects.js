export function createDesignRepository(fetcher) {
  const call = async (operation, args) => {
    const response = await fetcher("/api/workspace/designs", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, args }) });
    if (!response.headers.get("Content-Type")?.includes("application/json"))
      throw Object.assign(new Error("iDesign 需要运行本机工作台服务。"), { code: "DESIGN_SERVICE_UNAVAILABLE" });
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error(body.error || "本机设计操作失败。"), { code: body.code || "DESIGN_REQUEST_FAILED" });
    if (!Object.hasOwn(body, "value")) throw new Error("无法确认设计操作响应。");
    return body.value;
  };
  return {
    list: () => call("list", []), library: () => call("library", []), get: (id) => call("get", [id]),
    trash: (item) => call("trash", [item]), restore: (item) => call("restore", [item]),
    save: (document, { expectedVersion, mutationId, templateId }) => call("save", [document, { expectedVersion, mutationId, templateId }]),
    version: (record) => record?.revision, usesMutationReceipts: () => true,
  };
}
