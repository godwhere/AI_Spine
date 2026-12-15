// Follow explicit influences up the tree. Generic root and pelvis bones are neutral.
function role(id) {
  if (/^(left|right)?(thigh|shin|foot|toe|leg|calf|ankle|knee)$/i.test(id) || /^leg_(near|far|viewer_left|viewer_right)$/i.test(id)) return "leg";
  if (/^(left|right)?(skirt|hem|train)(front|rear|back)?$/i.test(id) || /^skirt_(rear|front)$/i.test(id)) return "cloth";
}

// Only the home-idle tool acts on this diagnostic. Existing animations and custom rigs stay editable.
export function idleBindingConflicts({ joints, parts }) {
  const parents = new Map(joints.map(({ id, parent }) => [id, parent]));
  return parts.filter((part) => {
    const used = part.binding === "rigid" ? [part.bone] : part.mesh?.weights
      ? part.mesh.weights.flatMap((row) => row.filter((v) => v.weight > 0).map((v) => v.joint))
      : part.influences ?? [part.bone];
    const domains = new Set([role(part.id)]);
    const seen = new Set();
    for (let id of used) {
      while (id && !seen.has(id)) {
        domains.add(role(id));
        seen.add(id);
        id = parents.get(id);
      }
    }
    return domains.has("leg") && domains.has("cloth");
  }).map((part) => part.label || part.id);
}

export function idleBindingWarning(doc) {
  const names = idleBindingConflicts(doc);
  return names.length ? `腿部与裙摆共用驱动（${names.join("、")}）。请分开髋膝踝与裙摆的关节链和权重，再生成首页待机。` : "";
}
