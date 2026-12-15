// All coordinates use the same unrolled model canvas as the body mesh.
// A small standing weight shift must not extend a nearly straight knee.
const mix = (a, b, t) => a + (b - a) * t;
const ramp = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);

export function createSupportLeg({ hip, knee, ankle, toe }) {
  if (![hip, knee, ankle, toe].every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) ||
      !(hip[1] < knee[1] && knee[1] < ankle[1] && ankle[1] < toe[1])) throw new Error("请按髋、膝、踝和脚底标定站立腿。");
  const a0 = angle(knee, hip), span = ankle[1] - hip[1], band = Math.min(knee[1] - hip[1], ankle[1] - knee[1]) * .14;
  let shinC = 1, shinS = 0, thighC = 1, thighS = 0;
  const tip = [...hip], pivot = [...knee];

  function solve(x, y) {
    // Project onto the two fixed-length segments, with most correction above the knee.
    // The hip underlap absorbs the residual vertical offset of a breathing torso.
    const shin = Math.atan2((x - hip[0]) * .45, span);
    shinC = Math.cos(shin);
    shinS = Math.sin(shin);
    pivot[0] = ankle[0] + (knee[0] - ankle[0]) * shinC - (knee[1] - ankle[1]) * shinS;
    pivot[1] = ankle[1] + (knee[0] - ankle[0]) * shinS + (knee[1] - ankle[1]) * shinC;
    const thigh = angle(pivot, [x, y]) - a0;
    thighC = Math.cos(thigh);
    thighS = Math.sin(thigh);
    tip[0] = pivot[0] + (hip[0] - knee[0]) * thighC - (hip[1] - knee[1]) * thighS;
    tip[1] = pivot[1] + (hip[0] - knee[0]) * thighS + (hip[1] - knee[1]) * thighC;
  }

  function deform(x, y, out) {
    if (y >= ankle[1]) { out[0] = x; out[1] = y; return; }
    const t = ramp(.5 + (y - knee[1]) / (2 * band));
    const fixed = ramp(1 + (y - ankle[1]) / band);
    const dx = x - knee[0], dy = y - knee[1];
    const c = mix(thighC, shinC, t), s = mix(thighS, shinS, t);
    out[0] = mix(pivot[0] + dx * c - dy * s, x, fixed);
    out[1] = mix(pivot[1] + dx * s + dy * c, y, fixed);
  }
  return { solve, deform, joints: [tip, pivot, [...ankle], [...toe]] };
}

// Use the player's current torso and motion meshes. Both the renderer and the
// overlay read these very same joints. Cloth, lifted feet and facial layers are untouched.
export function bindForgeSupport(engine, legs) {
  const targets = new Map(engine.getMotionParts().map((p) => [p.L.name, p]));
  const seen = new Set();
  const controls = legs.map((spec) => {
    const part = targets.get(spec.layer);
    if (!part || part.L.dressHem || part.L.path !== "下装/脚" || part.deformMesh || seen.has(part))
      throw new Error(`需要独立的站立腿网格 ${spec.layer}`);
    seen.add(part);
    return { part, spec, rig: createSupportLeg(spec), old: part.deform };
  });
  for (const { part, spec, rig } of controls) {
    // One solve per mesh update. Forge iterates a grid in rest vertex order.
    const target = [0, 0];
    part.deform = (x, y, out) => {
      if (x === part.mesh.rest[0] && y === part.mesh.rest[1]) {
        engine.head.bodyT(spec.hip[0], spec.hip[1], target);
        rig.solve(target[0], target[1]);
      }
      rig.deform(x, y, out);
    };
  }
  return {
    chains: controls.map(({ spec, rig }) => ({ layer: spec.layer, joints: rig.joints })),
    dispose() { for (const { part, old } of controls) part.deform = old; }
  };
}
