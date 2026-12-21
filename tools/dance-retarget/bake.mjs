// Retarget an SMPL-X BVH dance onto Robbie's DEF_ bones and write a compact clip file.
// usage: node bake.mjs robbie.glb dance.bvh out.json [label]
import fs from "fs";
import * as THREE from "three";
import { BVHLoader } from "three/examples/jsm/loaders/BVHLoader.js";

const [glbPath, bvhPath, outPath, label = "dance"] = process.argv.slice(2);
const san = n => THREE.PropertyBinding.sanitizeNodeName(n);

// ---- Robbie's node tree, rest pose ----
const b = fs.readFileSync(glbPath);
const gj = JSON.parse(b.slice(20, 20 + b.readUInt32LE(12)).toString());
const objs = gj.nodes.map(n => {
  const o = new THREE.Object3D(); o.name = san(n.name || "");
  if (n.translation) o.position.fromArray(n.translation);
  if (n.rotation) o.quaternion.fromArray(n.rotation);
  if (n.scale) o.scale.fromArray(n.scale);
  return o;
});
gj.nodes.forEach((n, i) => (n.children || []).forEach(c => objs[i].add(objs[c])));
const R = new THREE.Group(); gj.scenes[0].nodes.forEach(i => R.add(objs[i]));
R.updateMatrixWorld(true);
const rb = n => { const o = R.getObjectByName(san(n)); if (!o) throw new Error("no node " + n); return o; };
const wpos = o => o.getWorldPosition(new THREE.Vector3());
const wq = o => o.getWorldQuaternion(new THREE.Quaternion());

// ---- the dancer ----
const bvh = new BVHLoader().parse(fs.readFileSync(bvhPath, "utf8"));
const S = new THREE.Group(); S.add(bvh.skeleton.bones[0]); S.updateMatrixWorld(true);
const sb = n => { const o = S.getObjectByName(n); if (!o) throw new Error("no bvh joint " + n); return o; };
const smplRest = {}; S.traverse(o => { if (o.isBone) smplRest[o.name] = { p: wpos(o), q: wq(o) }; });
const mixer = new THREE.AnimationMixer(S); mixer.clipAction(bvh.clip).play();
const FPS = 30, N = Math.round(bvh.clip.duration * FPS) + 1;

// Robbie bone <- SMPL joint, with the child points used to line the two rest poses up.
const MAP = [
  ["DEF_pelvis", "pelvis", null, null],
  ["DEF_spine", "spine2", null, null],
  ["DEF_chest", "spine3", null, null],
  ["DEF_neck", "neck", "DEF_head", "head"],
  ["DEF_head", "head", null, null],
];
for (const [s, r] of [["left", "L"], ["right", "R"]]) MAP.push(
  [`DEF_clavicle.${r}`, `${s}_collar`, `DEF_upperarm.${r}`, `${s}_shoulder`],
  [`DEF_upperarm.${r}`, `${s}_shoulder`, `DEF_forearm.${r}`, `${s}_elbow`],
  [`DEF_forearm.${r}`, `${s}_elbow`, `DEF_hand.${r}`, `${s}_wrist`],
  [`DEF_hand.${r}`, `${s}_wrist`, `DEF_middle_1.${r}`, `${s}_middle1`],
  [`DEF_thigh.${r}`, `${s}_hip`, `DEF_shin.${r}`, `${s}_knee`],
  [`DEF_shin.${r}`, `${s}_knee`, `DEF_foot.${r}`, `${s}_ankle`],
  [`DEF_foot.${r}`, `${s}_ankle`, `DEF_toe.${r}`, `${s}_foot`],
);
const bones = MAP.map(([rn, sn, rc, sc]) => {
  const o = rb(rn), j = sb(sn);
  const restW = wq(o), restL = o.quaternion.clone();
  let A = new THREE.Quaternion();
  if (rc) {
    const dr = wpos(rb(rc)).sub(wpos(o)).normalize();
    const ds = smplRest[sc].p.clone().sub(smplRest[sn].p).normalize();
    A.setFromUnitVectors(dr, ds);
  }
  // world target = H * (Qsmpl * QsmplRest^-1) * A * restW
  return { name: rn, o, j, restW, restL, A, sRestInv: smplRest[sn].q.clone().invert(), depth: (() => { let d = 0, p = o; while ((p = p.parent)) d++; return d; })() };
}).sort((a, b) => a.depth - b.depth);

// ---- sample the dancer ----
const pel = sb("pelvis");
const samples = [];
for (let f = 0; f < N; f++) {
  mixer.setTime(Math.min(f / FPS, bvh.clip.duration)); S.updateMatrixWorld(true);
  samples.push({ q: bones.map(bn => wq(bn.j).multiply(bn.sRestInv)), p: wpos(pel) });
}
// face Robbie the way the dancer faces on average, so he keeps facing the student
let sx = 0, sz = 0;
for (const s of samples) { const fw = new THREE.Vector3(0, 0, 1).applyQuaternion(s.q[0]); sx += fw.x; sz += fw.z; }
const H = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(sx, sz));
// travel: centred, scaled to Robbie's legs, kept inside his little window
const sHip = smplRest.pelvis.p.y - Math.min(smplRest.left_foot.p.y, smplRest.right_foot.p.y);
const rPel = rb("DEF_pelvis"), rPelRest = wpos(rPel);
const scale = (rPelRest.y - 0.055) / sHip;
const mean = samples.reduce((m, s) => m.add(s.p), new THREE.Vector3()).divideScalar(N);
const feet = ["DEF_toe.L", "DEF_toe.R", "DEF_foot.L", "DEF_foot.R"].map(rb);
const floorRest = Math.min(...feet.map(o => wpos(o).y));
const clampXZ = 0.12;

const out = { label, fps: FPS, frames: N, nodes: bones.map(b => b.o.name), q: [], p: [] };
const qf = new Int16Array(N * bones.length * 4), pf = new Float32Array(N * 3);
const prev = bones.map(() => null); const dbg = [];
for (let f = 0; f < N; f++) {
  const s = samples[f];
  bones.forEach((bn, k) => {
    const target = H.clone().multiply(s.q[k]).multiply(bn.A).multiply(bn.restW);
    const parentW = wq(bn.o.parent);
    const loc = parentW.invert().multiply(target).normalize();
    if (prev[k] && prev[k].dot(loc) < 0) loc.set(-loc.x, -loc.y, -loc.z, -loc.w);
    prev[k] = loc.clone();
    bn.o.quaternion.copy(loc); bn.o.updateMatrixWorld(true);
  });
  // pelvis travel in world, then drop or lift so the lower tread sits on the floor
  const d = s.p.clone().sub(mean).applyQuaternion(H).multiplyScalar(scale * 0.5);
  d.x = THREE.MathUtils.clamp(d.x, -clampXZ, clampXZ); d.z = THREE.MathUtils.clamp(d.z, -clampXZ, clampXZ); d.y = 0;
  const want = rPelRest.clone().add(d);
  const setPel = w => { rPel.position.copy(rPel.parent.worldToLocal(w.clone())); rPel.updateMatrixWorld(true); };
  setPel(want);
  want.y += floorRest - Math.min(...feet.map(o => wpos(o).y));
  setPel(want);
  pf.set(rPel.position.toArray(), f * 3);
  if (process.env.DBG && f % Number(process.env.DBG) === 0) {
    mixer.setTime(Math.min(f / FPS, bvh.clip.duration)); S.updateMatrixWorld(true);
    const RN = ["DEF_pelvis","DEF_spine","DEF_chest","DEF_neck","DEF_head","DEF_clavicle.L","DEF_upperarm.L","DEF_forearm.L","DEF_hand.L","DEF_middle_1.L","DEF_clavicle.R","DEF_upperarm.R","DEF_forearm.R","DEF_hand.R","DEF_middle_1.R","DEF_thigh.L","DEF_shin.L","DEF_foot.L","DEF_toe.L","DEF_thigh.R","DEF_shin.R","DEF_foot.R","DEF_toe.R","DEF_lens"];
    const SN = ["pelvis","spine2","spine3","neck","head","left_collar","left_shoulder","left_elbow","left_wrist","left_middle1","right_collar","right_shoulder","right_elbow","right_wrist","right_middle1","left_hip","left_knee","left_ankle","left_foot","right_hip","right_knee","right_ankle","right_foot","head"];
    dbg.push({ f, r: RN.map(n => wpos(rb(n)).toArray()), s: SN.map(n => wpos(sb(n)).applyQuaternion(H).toArray()) });
  }
  bones.forEach((bn, k) => { const q = bn.o.quaternion; qf.set([q.x, q.y, q.z, q.w].map(v => Math.round(v * 32767)), (f * bones.length + k) * 4); });
}
// smooth the pelvis height a touch so a foot swap doesn't pop
const sm = Float32Array.from(pf);
for (let f = 1; f < N - 1; f++) for (let c = 0; c < 3; c++) sm[f * 3 + c] = (pf[(f - 1) * 3 + c] + 2 * pf[f * 3 + c] + pf[(f + 1) * 3 + c]) / 4;
out.pelvis = san("DEF_pelvis");
out.q = Buffer.from(qf.buffer).toString("base64");
out.p = Buffer.from(sm.buffer).toString("base64");
fs.writeFileSync(outPath, JSON.stringify(out)); if (process.env.DBG) fs.writeFileSync(outPath + ".dbg.json", JSON.stringify(dbg));
console.log(label, "frames", N, "dur", (N - 1) / FPS, "bones", bones.length, "scale", scale.toFixed(3), "heading", (Math.atan2(sx, sz) * 57.3).toFixed(1), "bytes", fs.statSync(outPath).size);
// sanity: range of pelvis travel and lowest foot
let mn = [9, 9, 9], mx = [-9, -9, -9];
for (let f = 0; f < N; f++) for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], sm[f * 3 + c]); mx[c] = Math.max(mx[c], sm[f * 3 + c]); }
console.log("pelvis local range", mn.map(v => v.toFixed(3)), mx.map(v => v.toFixed(3)));
