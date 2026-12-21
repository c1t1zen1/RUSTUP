# Robbie dance retarget

Turns a dance captured as an SMPL-X BVH (the ExMR outputs of the babyslow and gangster videos) into the
compact clip files Robbie plays on the site: `docs/assets/models/dance-*.json`. No Blender needed.

```
npm install three@0.169.0
node bake.mjs ../../docs/assets/models/robbie.glb babyslow-robot-dance.bvh ../../docs/assets/models/dance-babyslow.json babyslow
node bake.mjs ../../docs/assets/models/robbie.glb gangster-robbie.bvh ../../docs/assets/models/dance-gangster.json gangster
```

How it works: each SMPL joint's world rotation (relative to the T-pose) is applied to the matching `DEF_` bone,
after lining up the two rest poses bone by bone (Robbie stands with his arms down). The dancer's average heading
is removed so Robbie faces the student, his travel is centred and kept within about 12 cm, and the pelvis is
raised or lowered each frame so the lower tread stays on the floor. The pistons and struts are aimed at runtime
in `robbie3d.js`, like the aim constraints in the .blend. Set `DBG=30` to also write per-frame joint positions
for checking the retarget against the dancer.
