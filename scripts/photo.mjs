export const meta = {
  purpose:
    "Place one photo (or one frame that would not track) from 6 or more marked points with the drawing's positions: where the camera stood, its height, how far each mark misses. Optionally draws the model over it. Borrow the lens from a clip off the same phone that tracked well.",
  params: {
    photo: 'the photo (JPEG or PNG); "example" for the kit\'s example photo and its marks',
    marks: "a marks.json path or object; every mark in the photo's own pixels, key \"1\"",
    lens: "a clip or track.json off the same phone that tracked, optional",
    model: "a model to draw over it (.blend, .glb, .obj, .ply, .stl), optional",
  },
  returns: "{placed, frames: {'1': {camera: [x, y, z], focal_px, median_miss_px, marks: [{name, miss_px}]}}, notes, overlay?: {sheets}}",
  example: 'await scripts.run("photo", { photo: "example", model: "example" })',
};

export default async function ({ footage }, { photo, marks, lens, model } = {}) {
  const ex = photo === "example" || !photo;
  const p = ex ? footage.example.photo : photo;
  const r = await footage.photo(p, { marks: marks ?? (ex ? footage.example.photoMarks : undefined), ...(lens ? { lens: lens === "example" ? footage.example.clip : lens } : {}) });
  const { said, ...rest } = r;
  if (model && r.placed) rest.overlay = await footage.overlay(p, { model: model === "example" ? footage.example.model : model, frames: [1] });
  return rest;
}
