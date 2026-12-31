#!/usr/bin/env python3
"""
Offline Character Pipeline for Koji-cho no Heya (Kōji-chō no Heya)
Uses Anny (CC0 MakeHuman parametric human + skeleton, CPU PyTorch) + bpy (Blender headless)
to generate skinned GLB models and 4-view studio preview PNGs (front, side, back, face).

Usage:
  python tools/characters/build_character.py --character sato --stage bare
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import torch

import anny
from anny.models.model_data import TopologyConfig

import bpy
from mathutils import Matrix, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
SPECS_DIR = REPO_ROOT / "tools" / "characters" / "specs"
DEFAULT_OUT_DIR = REPO_ROOT / "public" / "assets" / "models" / "characters"
DEFAULT_PREVIEW_DIR = REPO_ROOT / "tools" / "characters" / "previews"


def clear_blender_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def compute_facing_axis(bone_labels: list[str], heads: np.ndarray) -> Vector:
    """
    Detect forward facing horizontal direction (+Y or -Y) directly from the skeleton
    (eye.L/eye.R relative to head bone) so camera framing is always front-facing.
    """
    head_idx = next((i for i, n in enumerate(bone_labels) if n == "head"), None)
    eye_idx = next((i for i, n in enumerate(bone_labels) if n in ("eye.L", "eye.R")), None)
    if head_idx is not None and eye_idx is not None:
        delta = heads[eye_idx] - heads[head_idx]
        horiz = Vector((float(delta[0]), float(delta[1]), 0.0))
        if horiz.length > 1e-4:
            # Snap cleanly to +Y or -Y horizontal axis
            return Vector((0.0, 1.0 if horiz.y >= 0.0 else -1.0, 0.0))
    # Fallback: MakeHuman -> Blender world_transformation (+90 X) points face toward -Y
    return Vector((0.0, -1.0, 0.0))


def build_anny_bare_mesh_and_rig(spec: dict[str, Any], stage: str):
    """
    Instantiate free CC0 Anny model and evaluate body geometry + skeleton in rest pose.
    In 'bare' stage (Step 1), keeps baseline neutral phenotypes so base topology & rig
    can be inspected before character-specific facial/proportion tuning in Step 2.
    """
    topology = TopologyConfig(
        base_mesh="makehuman",
        nudity_edits=True,
        remove_unattached_vertices=True,
        triangulate_faces=True,
        eyes=True,
        tongue=False,
    )
    model = anny.Anny(
        rig="makehuman-notongue-nobreasts-nofacialexpression-pruned",
        topology=topology,
        local_changes="default",
        facial_actions="none",
        phenotypes="all",
        extrapolate_phenotypes=False,
    ).to(dtype=torch.float32)

    if stage == "bare":
        phenotype_kwargs = {k: 0.5 for k in model.phenotype_labels}
        local_changes_kwargs: dict[str, float] = {}
    else:
        props = spec.get("proportions", {})
        phenotype_kwargs = {
            k: float(props.get(k, 0.5)) for k in model.phenotype_labels
        }
        valid_lc = set(model.local_change_labels)
        raw_lc = spec.get("local_changes", {})
        local_changes_kwargs = {}
        for k, v in raw_lc.items():
            if k in valid_lc:
                local_changes_kwargs[k] = float(v)
            else:
                print(f"[warn] Unknown local_change ignored: {k}")

        # Fit Anny's 'height' phenotype parameter via binary search so actual mesh stature matches height_cm
        target_height_m = float(spec.get("height_cm", 170)) / 100.0
        if "height" in phenotype_kwargs:
            lo, hi = 0.0, 1.0
            with torch.no_grad():
                for _ in range(7):
                    mid = 0.5 * (lo + hi)
                    phenotype_kwargs["height"] = mid
                    probe = model(
                        phenotype_kwargs=phenotype_kwargs,
                        local_changes_kwargs=local_changes_kwargs,
                    )
                    vz = probe["vertices"].squeeze(0)[:, 2]
                    h_m = float(vz.max() - vz.min())
                    if h_m < target_height_m:
                        lo = mid
                    else:
                        hi = mid
                phenotype_kwargs["height"] = 0.5 * (lo + hi)

    with torch.no_grad():
        output = model(
            phenotype_kwargs=phenotype_kwargs,
            local_changes_kwargs=local_changes_kwargs,
            return_bone_ends=True,
        )

    verts = output["vertices"].squeeze(0).cpu().numpy().astype(np.float32)
    # Shift bottom of feet strictly to Z = 0
    min_z = float(verts[:, 2].min())
    verts[:, 2] -= min_z

    bone_heads = output["rest_bone_heads"].squeeze(0).cpu().numpy().astype(np.float32)
    bone_tails = output["rest_bone_tails"].squeeze(0).cpu().numpy().astype(np.float32)
    bone_poses = output["rest_bone_poses"].squeeze(0).cpu().numpy().astype(np.float32)
    bone_heads[:, 2] -= min_z
    bone_tails[:, 2] -= min_z

    faces = model.faces.detach().cpu().numpy().astype(np.int32)
    uvs = (
        model.texture_coordinates.detach().cpu().numpy().astype(np.float32)
        if model.texture_coordinates is not None
        else None
    )
    face_uv_idx = (
        model.face_texture_coordinate_indices.detach().cpu().numpy().astype(np.int32)
        if model.face_texture_coordinate_indices is not None
        else None
    )
    v_bone_idx = model.vertex_bone_indices.detach().cpu().numpy().astype(np.int32)
    v_bone_w = model.vertex_bone_weights.detach().cpu().numpy().astype(np.float32)

    return {
        "verts": verts,
        "faces": faces,
        "uvs": uvs,
        "face_uv_idx": face_uv_idx,
        "bone_labels": list(model.bone_labels),
        "bone_parents": [int(p) for p in model.bone_parents],
        "bone_heads": bone_heads,
        "bone_tails": bone_tails,
        "bone_poses": bone_poses,
        "v_bone_idx": v_bone_idx,
        "v_bone_w": v_bone_w,
    }


def create_blender_character(name: str, data: dict[str, Any]):
    """Build skinned Blender Armature + Mesh + UV layer + clay studio material."""
    # 1. Create Armature
    arm_data = bpy.data.armatures.new(f"{name}_Armature")
    arm_obj = bpy.data.objects.new(f"{name}_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    bone_labels = data["bone_labels"]
    bone_parents = data["bone_parents"]
    heads = data["bone_heads"]
    tails = data["bone_tails"]
    poses = data["bone_poses"]

    edit_bones = []
    for i, label in enumerate(bone_labels):
        eb = arm_data.edit_bones.new(label)
        h = Vector((float(heads[i, 0]), float(heads[i, 1]), float(heads[i, 2])))
        t = Vector((float(tails[i, 0]), float(tails[i, 1]), float(tails[i, 2])))
        if (t - h).length < 1e-4:
            t = h + Vector((0.0, 0.0, 0.04))
        eb.head = h
        eb.tail = t
        rot3 = Matrix(poses[i, :3, :3].tolist())
        eb.align_roll(rot3 @ Vector((0.0, 0.0, 1.0)))
        edit_bones.append(eb)

    for i, p_idx in enumerate(bone_parents):
        if p_idx >= 0:
            edit_bones[i].parent = edit_bones[p_idx]

    bpy.ops.object.mode_set(mode="OBJECT")

    # 2. Create Mesh
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    mesh.from_pydata(data["verts"].tolist(), [], data["faces"].tolist())
    mesh.update()

    # Smooth shading across body polygons
    for poly in mesh.polygons:
        poly.use_smooth = True

    # 3. Assign per-loop UVs from Anny's MakeHuman UV atlas
    if data["uvs"] is not None and data["face_uv_idx"] is not None:
        uv_layer = mesh.uv_layers.new(name="UVMap")
        uvs = data["uvs"]
        f_uv = data["face_uv_idx"]
        for poly_idx, poly in enumerate(mesh.polygons):
            if poly_idx >= len(f_uv):
                break
            uv_indices = f_uv[poly_idx]
            for local_i, loop_idx in enumerate(poly.loop_indices):
                u, v = uvs[uv_indices[local_i]]
                uv_layer.data[loop_idx].uv = (float(u), float(v))

    mesh_obj = bpy.data.objects.new(f"{name}_Body", mesh)
    bpy.context.scene.collection.objects.link(mesh_obj)

    # 4. Vertex skinning weights
    for label in bone_labels:
        mesh_obj.vertex_groups.new(name=label)

    v_idx = data["v_bone_idx"]
    v_w = data["v_bone_w"]
    num_verts = len(data["verts"])
    num_bones = len(bone_labels)
    for vi in range(num_verts):
        for k in range(v_idx.shape[1]):
            w = float(v_w[vi, k])
            bi = int(v_idx[vi, k])
            if w > 1e-5 and 0 <= bi < num_bones:
                mesh_obj.vertex_groups[bi].add([vi], w, "REPLACE")

    mesh_obj.parent = arm_obj
    arm_mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj

    # 5. Matte sculptor's clay PBR material for clear silhouette & facial plane inspection
    mat = bpy.data.materials.new(name=f"{name}_ClayMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (0.45, 0.36, 0.31, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.68
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.30
    mesh.materials.append(mat)

    return arm_obj, mesh_obj


def setup_studio_lighting_and_ground(height: float) -> None:
    scene = bpy.context.scene

    # Soft neutral studio backdrop
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs["Strength"].default_value = 0.65

    # Ground disc for contact shadow
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.25, fill_type="NGON", location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "StudioGround"
    gmat = bpy.data.materials.new("GroundMat")
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get("Principled BSDF")
    if gbsdf is not None:
        gbsdf.inputs["Base Color"].default_value = (0.16, 0.18, 0.21, 1.0)
        gbsdf.inputs["Roughness"].default_value = 0.88
    ground.data.materials.append(gmat)

    def add_area_light(name: str, loc: tuple[float, float, float], target: tuple[float, float, float], energy: float, color: tuple[float, float, float], size: float):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        direction = Vector(target) - lobj.location
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    mid_z = height * 0.54
    add_area_light("KeyLight", (2.1, -2.5, height * 1.42), (0.0, 0.0, mid_z), 210.0, (1.0, 0.94, 0.88), 1.4)
    add_area_light("FillLight", (-2.2, -2.0, height * 0.92), (0.0, 0.0, mid_z), 90.0, (0.82, 0.90, 1.0), 2.1)
    add_area_light("RimLight", (-0.8, 2.5, height * 1.35), (0.0, 0.0, mid_z), 195.0, (0.86, 0.93, 1.0), 1.3)


def configure_cycles_cpu(res_x: int = 768, res_y: int = 1024) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"


def render_preview_views(
    preview_dir: Path,
    verts: np.ndarray,
    bone_labels: list[str],
    bone_heads: np.ndarray,
    facing: Vector,
) -> None:
    preview_dir.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene

    min_z = float(verts[:, 2].min())
    max_z = float(verts[:, 2].max())
    height = max(0.5, max_z - min_z)
    center_x = float((verts[:, 0].min() + verts[:, 0].max()) * 0.5)
    center_y = float((verts[:, 1].min() + verts[:, 1].max()) * 0.5)

    # Head center from head bone (centers cleanly between chin and crown)
    head_idx = next((i for i, n in enumerate(bone_labels) if n == "head"), None)
    if head_idx is not None:
        head_z = float(bone_heads[head_idx, 2]) + height * 0.012
    else:
        head_z = min_z + height * 0.89

    cam_data = bpy.data.cameras.new("PreviewCamera")
    cam_data.lens = 58.0
    cam_obj = bpy.data.objects.new("PreviewCamera", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    right = Vector((0.0, 0.0, 1.0)).cross(facing).normalized()
    dist_full = height * 1.95
    dist_face = height * 0.52

    shots = {
        "front": (
            Vector((center_x, center_y, min_z + height * 0.50)) + facing * dist_full,
            Vector((center_x, center_y, min_z + height * 0.50)),
            58.0,
        ),
        "side": (
            Vector((center_x, center_y, min_z + height * 0.50)) + right * dist_full,
            Vector((center_x, center_y, min_z + height * 0.50)),
            58.0,
        ),
        "back": (
            Vector((center_x, center_y, min_z + height * 0.50)) - facing * dist_full,
            Vector((center_x, center_y, min_z + height * 0.50)),
            58.0,
        ),
        "face": (
            Vector((center_x, center_y, head_z)) + facing * dist_face,
            Vector((center_x, center_y, head_z)),
            68.0,
        ),
    }

    for shot_name, (cam_pos, look_target, lens_mm) in shots.items():
        cam_data.lens = lens_mm
        cam_obj.location = cam_pos
        direction = look_target - cam_pos
        cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(preview_dir / f"{shot_name}.png")
        bpy.ops.render.render(write_still=True)


def export_glb(arm_obj, mesh_obj, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_skins=True,
        export_apply=False,
    )


def build_one(character: str, stage: str, out_dir: Path, preview_root: Path) -> None:
    spec_path = SPECS_DIR / f"{character}.json"
    if not spec_path.exists():
        raise FileNotFoundError(f"Character spec not found: {spec_path}")
    spec = json.loads(spec_path.read_text(encoding="utf-8"))

    data = build_anny_bare_mesh_and_rig(spec, stage=stage)
    verts = data["verts"]
    height = float(verts[:, 2].max() - verts[:, 2].min())
    tri_count = int(len(data["faces"]))
    bone_count = len(data["bone_labels"])
    facing = compute_facing_axis(data["bone_labels"], data["bone_heads"])

    print(
        f"[{character} | stage={stage}] vertices={len(verts)} tris={tri_count} bones={bone_count} height={height:.3f}m"
    )

    clear_blender_scene()
    arm_obj, mesh_obj = create_blender_character(character, data)

    out_glb = out_dir / f"{character}.glb"
    export_glb(arm_obj, mesh_obj, out_glb)
    print(f"Exported GLB -> {out_glb} ({out_glb.stat().st_size} bytes)")

    setup_studio_lighting_and_ground(height)
    configure_cycles_cpu(768, 1024)
    render_preview_views(
        preview_dir=preview_root / character,
        verts=verts,
        bone_labels=data["bone_labels"],
        bone_heads=data["bone_heads"],
        facing=facing,
    )
    print(f"Rendered preview PNGs (front, side, back, face) -> {preview_root / character}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build character GLBs and preview PNGs with Anny + bpy.")
    parser.add_argument("--character", default="sato", help="Character spec name (e.g. sato)")
    parser.add_argument(
        "--stage",
        default="bare",
        choices=["bare", "body", "clothes", "textured", "final"],
        help="Pipeline stage to run",
    )
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--preview-dir", type=Path, default=DEFAULT_PREVIEW_DIR)
    args = parser.parse_args()

    build_one(
        character=args.character,
        stage=args.stage,
        out_dir=args.out_dir,
        preview_root=args.preview_dir,
    )


if __name__ == "__main__":
    main()
