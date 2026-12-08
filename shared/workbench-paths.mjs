export const WORKBENCH_PATHS = Object.freeze({
  studio: "/ai-studio",
  ispine: "/ai-studio/ispine",
  idesign: "/ai-studio/idesign",
});

export function workbenchPage(pathname) {
  if (pathname === "/") return "ispine";
  const path = pathname.replace(/\/$/, "");
  return Object.keys(WORKBENCH_PATHS).find((key) => WORKBENCH_PATHS[key] === path);
}
