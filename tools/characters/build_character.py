#!/usr/bin/env python3
"""
Offline Character Pipeline for Koji-cho no Heya (Kōji-chō no Heya)
Uses Anny (CC0 MakeHuman parametric human + skeleton, CPU PyTorch) + bpy (Blender headless)
to generate skinned PS2-era low-poly GLB models and 4-view studio preview PNGs.

Stages:
  bare     - Neutral Anny baseline body + skeleton (Step 1)
  body     - Character-specific Anny face & proportions (Step 2)
  clothes  - Garments, shoes, glasses, layered hair cards, hidden skin deletion,
             and weighted PS2 decimation (5,000-8,000 tris) (Step 3)
  textured - Reference projection + baked 1024px atlas (Step 4)
  final    - Clips (idle, walk, talk) + production GLB export (Step 5)
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any

import bmesh
import bpy
import cv2
import numpy as np
import torch
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree
from PIL import Image, ImageDraw

import anny
from anny.face_segmentation import get_face_segmentation_mask
from anny.models.model_data import TopologyConfig


REPO_ROOT = Path(__file__).resolve().parents[2]
SPECS_DIR = REPO_ROOT / "tools" / "characters" / "specs"
DEFAULT_OUT_DIR = REPO_ROOT / "public" / "assets" / "models" / "characters"
DEFAULT_PREVIEW_DIR = REPO_ROOT / "tools" / "characters" / "previews"


def clear_blender_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def compute_facing_axis(bone_labels: list[str], heads: np.ndarray) -> Vector:
    head_idx = next((i for i, n in enumerate(bone_labels) if n == "head"), None)
    eye_idx = next((i for i, n in enumerate(bone_labels) if n in ("eye.L", "eye.R")), None)
    if head_idx is not None and eye_idx is not None:
        delta = heads[eye_idx] - heads[head_idx]
        horiz = Vector((float(delta[0]), float(delta[1]), 0.0))
        if horiz.length > 1e-4:
            return Vector((0.0, 1.0 if horiz.y >= 0.0 else -1.0, 0.0))
    return Vector((0.0, -1.0, 0.0))


def make_pbr_material(
    name: str,
    rgba: tuple[float, float, float, float],
    roughness: float = 0.72,
    metallic: float = 0.0,
    specular: float = 0.32,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
    return mat


def generate_hair_strand_texture(out_path: Path, base_rgb: tuple[int, int, int]) -> Path:
    """Create a 256x256 alpha-tapered layered hair strand card texture."""
    w, h = 256, 256
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(42)

    r0, g0, b0 = base_rgb
    # Paint dense combed strands from root (top y=0) to tapered tips (bottom y=255)
    for i in range(110):
        x_start = int(rng.uniform(14, w - 14))
        sway = float(rng.uniform(-7.0, 7.0))
        shade = float(rng.uniform(0.68, 1.32))
        cr = max(0, min(255, int(r0 * shade)))
        cg = max(0, min(255, int(g0 * shade)))
        cb = max(0, min(255, int(b0 * shade)))
        thick = int(rng.integers(2, 5))
        tip_y = int(rng.uniform(h * 0.72, h - 4))
        pts = [
            (x_start, 0),
            (x_start + sway * 0.4, tip_y * 0.45),
            (x_start + sway, tip_y),
        ]
        draw.line(pts, fill=(cr, cg, cb, 255), width=thick)

    # Smooth root & tip alpha envelope so cards layer naturally without hard edges
    arr = np.array(img, dtype=np.float32)
    yy = np.linspace(0.0, 1.0, h)[:, None]
    xx = np.linspace(0.0, 1.0, w)[None, :]
    side_fade = np.clip(1.0 - np.abs(xx - 0.5) * 2.05, 0.0, 1.0) ** 0.45
    root_fade = np.clip(yy / 0.08, 0.0, 1.0)
    tip_fade = np.clip((1.0 - yy) / 0.24, 0.0, 1.0) ** 0.75
    arr[:, :, 3] = np.clip(arr[:, :, 3] * side_fade * root_fade * tip_fade, 0, 255)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(arr.astype(np.uint8), "RGBA").save(out_path)
    return out_path


def make_hair_card_material(name: str, tex_path: Path) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex_node = nt.nodes.new("ShaderNodeTexImage")
    b_img = bpy.data.images.load(str(tex_path))
    b_img.colorspace_settings.name = "sRGB"
    tex_node.image = b_img
    if bsdf is not None:
        bsdf.inputs["Roughness"].default_value = 0.58
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.35
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    mat.use_backface_culling = False
    return mat


def build_anny_model_and_data(spec: dict[str, Any], stage: str) -> dict[str, Any]:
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
        phenotype_kwargs = {k: float(props.get(k, 0.5)) for k in model.phenotype_labels}
        valid_lc = set(model.local_change_labels)
        local_changes_kwargs = {
            k: float(v) for k, v in spec.get("local_changes", {}).items() if k in valid_lc
        }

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
                    if float(vz.max() - vz.min()) < target_height_m:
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

    part_masks: dict[str, np.ndarray] = {}
    for seg_name in (
        "head",
        "hand.L",
        "hand.R",
        "foot.L",
        "foot.R",
        "eye_front.L",
        "eye_front.R",
        "eye_back.L",
        "eye_back.R",
        "eye_cavity.L",
        "eye_cavity.R",
        "mouth_cavity",
    ):
        part_masks[seg_name] = (
            get_face_segmentation_mask(model, [seg_name]).detach().cpu().numpy().astype(bool)
        )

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
        "part_masks": part_masks,
    }


def create_armature_and_body(name: str, data: dict[str, Any]):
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

    mesh = bpy.data.meshes.new(f"{name}_BodyMesh")
    mesh.from_pydata(data["verts"].tolist(), [], data["faces"].tolist())
    mesh.update()
    for poly in mesh.polygons:
        poly.use_smooth = True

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

    body_obj = bpy.data.objects.new(f"{name}_Body", mesh)
    bpy.context.scene.collection.objects.link(body_obj)

    for label in bone_labels:
        body_obj.vertex_groups.new(name=label)

    v_idx = data["v_bone_idx"]
    v_w = data["v_bone_w"]
    num_bones = len(bone_labels)
    for vi in range(len(data["verts"])):
        for k in range(v_idx.shape[1]):
            w = float(v_w[vi, k])
            bi = int(v_idx[vi, k])
            if w > 1e-5 and 0 <= bi < num_bones:
                body_obj.vertex_groups[bi].add([vi], w, "REPLACE")

    body_obj.parent = arm_obj
    arm_mod = body_obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = arm_obj

    return arm_obj, body_obj


def build_body_kdtree(verts: np.ndarray) -> KDTree:
    kd = KDTree(len(verts))
    for i, v in enumerate(verts):
        kd.insert((float(v[0]), float(v[1]), float(v[2])), i)
    kd.balance()
    return kd


def transfer_weights_kdtree(
    target_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    kd: KDTree,
    data: dict[str, Any],
) -> None:
    bone_labels = data["bone_labels"]
    v_idx = data["v_bone_idx"]
    v_w = data["v_bone_w"]
    num_bones = len(bone_labels)

    for label in bone_labels:
        if label not in target_obj.vertex_groups:
            target_obj.vertex_groups.new(name=label)

    for vi, v in enumerate(target_obj.data.vertices):
        neighbors = kd.find_n(v.co, 3)
        acc: dict[int, float] = {}
        w_sum = 0.0
        for _co, bvi, dist in neighbors:
            inv_d = 1.0 / max(1e-4, dist)
            w_sum += inv_d
            for k in range(v_idx.shape[1]):
                bw = float(v_w[bvi, k])
                bi = int(v_idx[bvi, k])
                if bw > 1e-5 and 0 <= bi < num_bones:
                    acc[bi] = acc.get(bi, 0.0) + bw * inv_d
        if w_sum > 0:
            for bi, tot in acc.items():
                target_obj.vertex_groups[bi].add([vi], tot / w_sum, "REPLACE")

    target_obj.parent = arm_obj
    if "Armature" not in target_obj.modifiers:
        mod = target_obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj


def assign_rigid_weight(
    obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    bone_name: str,
) -> None:
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    obj.parent = arm_obj
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj


def extract_garment_shell(
    name: str,
    src_obj: bpy.types.Object,
    face_mask: np.ndarray,
    offset_m: float | Any,
    mat: bpy.types.Material,
    smooth_iters: int = 2,
    solidify_m: float = 0.004,
    rim_only: bool = True,
) -> bpy.types.Object:
    """Duplicate selected faces from base mesh, offset outward along normals, smooth, and solidify."""
    bm = bmesh.new()
    bm.from_mesh(src_obj.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()

    faces_to_del = [bm.faces[i] for i, keep in enumerate(face_mask) if not keep]
    bmesh.ops.delete(bm, geom=faces_to_del, context="FACES")

    orphan_verts = [v for v in bm.verts if not v.link_faces]
    if orphan_verts:
        bmesh.ops.delete(bm, geom=orphan_verts, context="VERTS")

    bm.normal_update()
    for v in bm.verts:
        off = offset_m(v.co) if callable(offset_m) else float(offset_m)
        v.co += v.normal * off

    if smooth_iters > 0 and len(bm.verts) > 0:
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for _ in range(smooth_iters - 1):
            bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.28, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    new_mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(new_mesh)
    bm.free()
    for p in new_mesh.polygons:
        p.use_smooth = True
    new_mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, new_mesh)
    bpy.context.scene.collection.objects.link(obj)

    if solidify_m > 0.0:
        bpy.context.view_layer.objects.active = obj
        sol = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
        sol.thickness = solidify_m
        sol.offset = 0.0 if not rim_only else -1.0
        sol.use_rim = True
        if hasattr(sol, "use_rim_only"):
            sol.use_rim_only = rim_only
        bpy.ops.object.modifier_apply(modifier=sol.name)

    return obj


def build_sato_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Build Sato's layered clothes, house slippers, wire glasses, hair cards, and cull hidden skin."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck02").z
    shoulder_z = bhead("clavicle.L").z
    chest_z = bhead("spine04").z
    waist_z = bhead("spine02").z
    crotch_z = min(bhead("upperleg01.L").z, bhead("upperleg01.R").z) - 0.045
    hip_hem_z = waist_z - 0.145
    ankle_z = max(bhead("foot.L").z, bhead("foot.R").z) + 0.04
    wrist_l = bhead("wrist.L")
    wrist_r = bhead("wrist.R")
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    spine_center = bhead("spine03")

    # Identify per-vertex dominant bone region for sharp garment boundaries
    is_arm_vert = np.zeros(len(verts), dtype=bool)
    arm_bones = {
        i
        for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    for vi in range(len(verts)):
        top_bi = int(data["v_bone_idx"][vi, 0])
        if top_bi in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35:
            is_arm_vert[vi] = True

    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_head_eyes = (
        masks["head"]
        | masks["eye_front.L"]
        | masks["eye_front.R"]
        | masks["eye_back.L"]
        | masks["eye_back.R"]
        | masks["eye_cavity.L"]
        | masks["eye_cavity.R"]
        | masks["mouth_cavity"]
    )
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)

    # Materials matching Sato turnaround palette cleanly before Step 4 atlas bake
    mat_skin = make_pbr_material(f"{name}_SkinClay", (0.64, 0.49, 0.40, 1.0), roughness=0.62)
    mat_eye_sclera = make_pbr_material(f"{name}_EyeSclera", (0.88, 0.87, 0.85, 1.0), roughness=0.14, specular=0.65)
    mat_shirt = make_pbr_material(f"{name}_ShirtMat", (0.37, 0.35, 0.27, 1.0), roughness=0.84)
    mat_cardigan = make_pbr_material(f"{name}_CardiganMat", (0.49, 0.44, 0.34, 1.0), roughness=0.92)
    mat_cardigan_trim = make_pbr_material(f"{name}_CardiganTrim", (0.38, 0.33, 0.25, 1.0), roughness=0.94)
    mat_button = make_pbr_material(f"{name}_ButtonMat", (0.09, 0.07, 0.05, 1.0), roughness=0.35)
    mat_trousers = make_pbr_material(f"{name}_TrouserMat", (0.18, 0.14, 0.11, 1.0), roughness=0.82)
    mat_sock = make_pbr_material(f"{name}_SockMat", (0.58, 0.54, 0.44, 1.0), roughness=0.90)
    mat_slipper = make_pbr_material(f"{name}_SlipperMat", (0.24, 0.15, 0.10, 1.0), roughness=0.72)
    mat_metal = make_pbr_material(f"{name}_GlassMetal", (0.55, 0.58, 0.62, 1.0), roughness=0.22, metallic=0.90)
    mat_lens = make_pbr_material(f"{name}_GlassLens", (0.78, 0.84, 0.90, 0.25), roughness=0.06, specular=0.8)
    if "Alpha" in mat_lens.node_tree.nodes.get("Principled BSDF").inputs:
        mat_lens.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.20
    if hasattr(mat_lens, "blend_method"):
        mat_lens.blend_method = "BLEND"
    mat_lens.use_backface_culling = False

    # Assign skin + sclera materials cleanly to body faces
    body_obj.data.materials.clear()
    body_obj.data.materials.append(mat_skin)
    body_obj.data.materials.append(mat_eye_sclera)
    f_eyes = masks["eye_front.L"] | masks["eye_front.R"] | masks["eye_back.L"] | masks["eye_back.R"]
    for fi, poly in enumerate(body_obj.data.polygons):
        if fi < len(f_eyes) and f_eyes[fi]:
            poly.material_index = 1
        else:
            poly.material_index = 0

    created_objs: list[bpy.types.Object] = []

    # 1. TAUPE-BROWN PLEATED TROUSERS
    f_trouser = (
        (f_cent[:, 2] <= waist_z + 0.03)
        & (f_cent[:, 2] >= ankle_z - 0.015)
        & (~f_foot)
        & (~f_arm)
        & (~f_hand)
    )

    def trouser_offset(co: Vector) -> float:
        # Looser straight-leg slack drape around calves/ankles and softly eased hips
        t_knee = max(0.0, min(1.0, (waist_z - co.z) / max(0.2, waist_z - ankle_z)))
        return 0.013 + t_knee * 0.014

    trouser_obj = extract_garment_shell(
        f"{name}_Trousers", body_obj, f_trouser, trouser_offset, mat_trousers, smooth_iters=3, solidify_m=0.004
    )
    transfer_weights_kdtree(trouser_obj, arm_obj, kd, data)
    created_objs.append(trouser_obj)

    def decimate_obj(obj: bpy.types.Object, ratio: float, protect_group: str | None = None):
        bpy.context.view_layer.objects.active = obj
        dec = obj.modifiers.new(name="Decimate", type="DECIMATE")
        dec.ratio = ratio
        if protect_group and protect_group in obj.vertex_groups:
            dec.vertex_group = protect_group
            dec.invert_vertex_group = True
            dec.vertex_group_factor = 0.85
        bpy.ops.object.modifier_apply(modifier=dec.name)

    # 2. OLIVE-BEIGE COLLARED DRESS SHIRT (visible inside V-neck + neck collar)
    f_shirt = (
        (f_cent[:, 2] >= waist_z - 0.04)
        & (f_cent[:, 2] <= neck_z + 0.01)
        & (~f_arm)
        & (~f_head_eyes)
    )
    shirt_obj = extract_garment_shell(
        f"{name}_Shirt", body_obj, f_shirt, 0.007, mat_shirt, smooth_iters=1, solidify_m=0.0025, rim_only=True
    )
    decimate_obj(shirt_obj, 0.28)

    # Add sculpted folded shirt collar ring + lapel tips around neck opening (after shirt decimation so collar stays crisp)
    bm_c = bmesh.new()
    neck_r = 0.063
    col_cx = float(bhead("neck01").x)
    col_cy = float(bhead("neck01").y)
    col_z1 = neck_z + 0.025
    segs = 18
    inner_ring = []
    outer_ring = []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        fx, fy = math.sin(ang), math.cos(ang)
        p_in = Vector((col_cx + fx * neck_r, col_cy + fy * neck_r, col_z1))
        front_dot = Vector((fx, fy, 0.0)).dot(facing)
        flare = 0.016 + (0.012 if front_dot > 0.4 else 0.0)
        drop = 0.028 + (0.022 if front_dot > 0.55 else 0.0)
        p_out = Vector((col_cx + fx * (neck_r + flare), col_cy + fy * (neck_r + flare), col_z1 - drop))
        if front_dot > 0.90:
            p_in.z -= 0.018
            p_out.z -= 0.025
        inner_ring.append(bm_c.verts.new(p_in))
        outer_ring.append(bm_c.verts.new(p_out))
    for i in range(segs):
        j = (i + 1) % segs
        v_mid = (inner_ring[i].co + inner_ring[j].co) * 0.5 - Vector((col_cx, col_cy, col_z1))
        v_mid.z = 0.0
        if v_mid.normalized().dot(facing) > 0.94:
            continue
        bm_c.faces.new([inner_ring[i], inner_ring[j], outer_ring[j], outer_ring[i]])
    bm_c.normal_update()
    col_mesh = bpy.data.meshes.new(f"{name}_CollarMesh")
    bm_c.to_mesh(col_mesh)
    bm_c.free()
    col_mesh.materials.append(mat_shirt)
    collar_obj = bpy.data.objects.new(f"{name}_ShirtCollar", col_mesh)
    bpy.context.scene.collection.objects.link(collar_obj)
    sol_col = collar_obj.modifiers.new("Solidify", type="SOLIDIFY")
    sol_col.thickness = 0.004
    bpy.context.view_layer.objects.active = collar_obj
    bpy.ops.object.modifier_apply(modifier=sol_col.name)

    # Merge collar into shirt then weight transfer
    bpy.ops.object.select_all(action="DESELECT")
    shirt_obj.select_set(True)
    collar_obj.select_set(True)
    bpy.context.view_layer.objects.active = shirt_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(shirt_obj, arm_obj, kd, data)
    created_objs.append(shirt_obj)

    # 3. OATMEAL-BEIGE V-NECK KNIT CARDIGAN + SLEEVES + RIBBED CUFFS + 4 BUTTONS + 2 WELT POCKETS
    v_apex_z = chest_z - 0.065
    v_top_z = neck_z + 0.005
    front_dir_2d = np.array([facing.x, facing.y], dtype=np.float32)

    in_cardigan = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if f_head_eyes[fi] or f_hand[fi] or f_foot[fi]:
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        if f_arm[fi]:
            d_wl = (Vector((cx, cy, cz)) - wrist_l).length
            d_wr = (Vector((cx, cy, cz)) - wrist_r).length
            if cz > waist_z - 0.1 and d_wl > 0.025 and d_wr > 0.025:
                in_cardigan[fi] = True
            continue
        if hip_hem_z <= cz <= v_top_z:
            rel_xy = np.array([cx - spine_center.x, cy - spine_center.y], dtype=np.float32)
            fwd = float(np.dot(rel_xy, front_dir_2d))
            if fwd > 0.045 and cz > v_apex_z:
                t_v = (cz - v_apex_z) / max(0.05, v_top_z - v_apex_z)
                v_half_w = 0.008 + t_v * 0.072
                if abs(cx - spine_center.x) < v_half_w:
                    continue
            in_cardigan[fi] = True

    def cardigan_offset(co: Vector) -> float:
        return 0.0155 if co.z < shoulder_z else 0.014

    card_obj = extract_garment_shell(
        f"{name}_Cardigan", body_obj, in_cardigan, cardigan_offset, mat_cardigan, smooth_iters=2, solidify_m=0.0055, rim_only=True
    )

    # Color ribbed hem / cuffs slightly darker oatmeal BEFORE adding crisp low-poly buttons & pockets
    card_obj.data.materials.append(mat_cardigan_trim)
    for poly in card_obj.data.polygons:
        pc = card_obj.matrix_world @ poly.center
        if pc.z < hip_hem_z + 0.048 or (pc - wrist_l).length < 0.075 or (pc - wrist_r).length < 0.075:
            poly.material_index = 1

    # Decimate cardigan shell FIRST so buttons and pockets remain sharp and un-mangled!
    decimate_obj(card_obj, 0.28)

    # Place 4 horn buttons & 2 welt pockets projected flush onto decimated cardigan front
    kd_card = KDTree(len(card_obj.data.vertices))
    for i, v in enumerate(card_obj.data.vertices):
        kd_card.insert(v.co, i)
    kd_card.balance()

    # 4 buttons from V-apex down onto ribbed waistband hem (matching Sato ref)
    btn_z_vals = np.linspace(v_apex_z - 0.015, hip_hem_z + 0.022, 4)
    button_objs: list[bpy.types.Object] = []
    for bi, bz in enumerate(btn_z_vals):
        probe = Vector((spine_center.x, spine_center.y + facing.y * 0.35, float(bz)))
        co, _idx, _dist = kd_card.find(probe)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=8, radius=0.010, depth=0.005, location=co + facing * 0.0025
        )
        btn = bpy.context.active_object
        btn.name = f"{name}_Button_{bi}"
        btn.rotation_euler = facing.to_track_quat("Z", "Y").to_euler()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        btn.data.materials.append(mat_button)
        button_objs.append(btn)

    # 2 welt pockets on lower front cardigan hips
    pocket_z = hip_hem_z + 0.085
    for side_x in (-0.092, 0.092):
        probe = Vector((spine_center.x + side_x, spine_center.y + facing.y * 0.35, pocket_z))
        co, _idx, _dist = kd_card.find(probe)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=co + facing * 0.002)
        pkt = bpy.context.active_object
        pkt.name = f"{name}_Pocket_{side_x:.2f}"
        pkt.scale = (0.068, 0.012, 0.015)
        pkt.rotation_euler = (0.0, 0.0, -side_x * 1.4)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        pkt.data.materials.append(mat_cardigan_trim)
        button_objs.append(pkt)

    bpy.ops.object.select_all(action="DESELECT")
    card_obj.select_set(True)
    for b in button_objs:
        b.select_set(True)
    bpy.context.view_layer.objects.active = card_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(card_obj, arm_obj, kd, data)
    created_objs.append(card_obj)

    # 4. BEIGE SOCKS & BROWN JAPANESE HOUSE SLIPPERS
    f_sock = (f_foot | ((f_cent[:, 2] <= ankle_z + 0.04) & (~f_arm) & (~f_hand)))
    sock_obj = extract_garment_shell(
        f"{name}_Socks", body_obj, f_sock, 0.0025, mat_sock, smooth_iters=1, solidify_m=0.002, rim_only=True
    )
    transfer_weights_kdtree(sock_obj, arm_obj, kd, data)
    created_objs.append(sock_obj)

    foot_mid_y = float(np.median(verts[faces[f_foot]][:, :, 1]))
    f_slipper = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if not f_foot[fi]:
            continue
        cz = float(f_cent[fi, 2])
        cy = float(f_cent[fi, 1])
        in_vamp = (cy - foot_mid_y) * facing.y > -0.025 and cz < ankle_z * 0.85
        in_sole_rim = cz < 0.032
        if in_vamp or in_sole_rim:
            f_slipper[fi] = True

    slipper_obj = extract_garment_shell(
        f"{name}_Slippers", body_obj, f_slipper, 0.0095, mat_slipper, smooth_iters=2, solidify_m=0.006, rim_only=True
    )
    for v in slipper_obj.data.vertices:
        if v.co.z < 0.006:
            v.co.z = 0.0
    slipper_obj.data.update()
    transfer_weights_kdtree(slipper_obj, arm_obj, kd, data)
    created_objs.append(slipper_obj)

    # 5. WIRE-RIM GLASSES ANCHORED TO EYES (Head bone weighted)
    glass_parts: list[bpy.types.Object] = []
    lens_front = facing * 0.025
    el_pos = eye_l + lens_front
    er_pos = eye_r + lens_front
    rim_r = 0.0185
    for tag, epos in (("L", el_pos), ("R", er_pos)):
        # Round-oval thin metal wire rim (low-poly clean segment count)
        bpy.ops.curve.primitive_bezier_circle_add(radius=rim_r, location=epos)
        curve_obj = bpy.context.active_object
        curve_obj.data.resolution_u = 5
        curve_obj.data.bevel_depth = 0.0012
        curve_obj.data.bevel_resolution = 1
        curve_obj.scale = (1.08, 0.88, 1.0)
        curve_obj.rotation_euler = facing.to_track_quat("Z", "Y").to_euler()
        bpy.ops.object.convert(target="MESH")
        rim_mesh = bpy.context.active_object
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        rim_mesh.name = f"{name}_Rim_{tag}"
        rim_mesh.data.materials.append(mat_metal)
        glass_parts.append(rim_mesh)

        # Thin subtle lens disc
        bpy.ops.mesh.primitive_circle_add(vertices=14, radius=rim_r * 0.96, fill_type="NGON", location=epos)
        lens = bpy.context.active_object
        lens.scale = (1.06, 0.86, 1.0)
        lens.rotation_euler = facing.to_track_quat("Z", "Y").to_euler()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        lens.data.materials.append(mat_lens)
        glass_parts.append(lens)

        # Delicate temple arm sweeping smoothly back above ear
        sign_x = 1.0 if epos.x >= spine_center.x else -1.0
        arm_start = epos + Vector((sign_x * rim_r * 1.05, 0.0, 0.002))
        arm_end = arm_start - facing * 0.115 + Vector((sign_x * 0.008, 0.0, -0.004))
        arm_dir = arm_end - arm_start
        arm_mid = (arm_start + arm_end) * 0.5
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=arm_mid)
        t_arm = bpy.context.active_object
        t_arm.scale = (0.002, arm_dir.length, 0.0025)
        t_arm.rotation_euler = arm_dir.to_track_quat("Y", "Z").to_euler()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        t_arm.data.materials.append(mat_metal)
        glass_parts.append(t_arm)

    # Nose bridge connecting inner rims
    bridge_pos = (el_pos + er_pos) * 0.5 + Vector((0.0, 0.0, 0.004))
    bridge_len = max(0.01, (el_pos - er_pos).length - rim_r * 1.9)
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.0012, depth=bridge_len, location=bridge_pos)
    bridge = bpy.context.active_object
    bridge.rotation_euler = (0.0, math.pi * 0.5, 0.0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bridge.data.materials.append(mat_metal)
    glass_parts.append(bridge)

    bpy.ops.object.select_all(action="DESELECT")
    for gp in glass_parts:
        gp.select_set(True)
    bpy.context.view_layer.objects.active = glass_parts[0]
    bpy.ops.object.join()
    glasses_obj = bpy.context.active_object
    glasses_obj.name = f"{name}_Glasses"
    assign_rigid_weight(glasses_obj, arm_obj, "head")
    created_objs.append(glasses_obj)

    # 6. RECEDING COMBED SILVER-GREY HAIR (Fitted Under-Cap + Layered Alpha Strand Cards)
    hair_tex_path = generate_hair_strand_texture(preview_dir / f"{name}_hair_strands.png", (128, 130, 134))
    mat_hair_cap = make_pbr_material(f"{name}_HairCap", (0.28, 0.29, 0.30, 1.0), roughness=0.78)
    mat_hair_card = make_hair_card_material(f"{name}_HairCardMat", hair_tex_path)

    head_pos = bhead("head")
    eye_z = 0.5 * (eye_l.z + eye_r.z)
    head_verts = verts[np.unique(faces[masks["head"]])]
    kd_head = build_body_kdtree(head_verts)
    crown_z = float(head_verts[:, 2].max())

    # Extract scalp faces behind Sato's receding forehead line (leaves face & ears uncovered!)
    f_scalp = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if not masks["head"][fi]:
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        fwd = (Vector((cx, cy, 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(facing)
        lat = abs(cx - head_pos.x)
        # Keep receding forehead open above eyes; allow subtle temple/sideburn tuck above ear line
        in_temple = cz >= eye_z - 0.004 and fwd <= 0.016 and lat >= 0.055
        in_crown_back = cz >= eye_z + 0.044 and fwd <= 0.020
        in_nape = cz >= eye_z - 0.050 and fwd <= -0.025
        if in_temple or in_crown_back or in_nape:
            f_scalp[fi] = True

    hair_cap_obj = extract_garment_shell(
        f"{name}_HairCap", body_obj, f_scalp, 0.0035, mat_hair_cap, smooth_iters=1, solidify_m=0.0, rim_only=False
    )

    # Layer 18 tapered curved UV hair cards sweeping neatly back along crown & temples
    bm_h = bmesh.new()
    uv_layer = bm_h.loops.layers.uv.new("UVMap")

    card_specs = []
    # Top neatly parted / combed-back silver hair locks starting behind receding hairline
    for i in range(8):
        t_ang = -0.62 + (i / 7.0) * 1.24
        card_specs.append((t_ang, crown_z - 0.016, 0.085, 0.040))
    # Side temple + back nape layered cards keeping ears/cheeks clear
    for i in range(10):
        t_ang = -1.28 + (i / 9.0) * 2.56
        card_specs.append((t_ang, eye_z + 0.045, 0.072, 0.038))

    back_dir = -facing
    for yaw_off, start_z, length_m, width_m in card_specs:
        ca, sa = math.cos(yaw_off), math.sin(yaw_off)
        rad_dir = Vector((
            back_dir.x * ca - back_dir.y * sa,
            back_dir.x * sa + back_dir.y * ca,
            0.0,
        )).normalized()
        tan_dir = Vector((0.0, 0.0, 1.0)).cross(rad_dir).normalized()

        rows = 4
        cols = 2
        grid_v = []
        for r in range(rows + 1):
            vt = r / rows
            z_cur = start_z - vt * length_m
            probe = Vector((head_pos.x, head_pos.y, z_cur)) + rad_dir * 0.16
            h_co, _idx, _d = kd_head.find(probe)
            out_dir = (h_co - Vector((head_pos.x, head_pos.y, z_cur))).normalized()
            base_pt = h_co + out_dir * (0.0055 + 0.003 * math.sin(vt * math.pi))
            row_v = []
            for c in range(cols + 1):
                uc = c / cols
                w_off = (uc - 0.5) * width_m * (1.0 - 0.25 * vt)
                pt = base_pt + tan_dir * w_off
                row_v.append(bm_h.verts.new(pt))
            grid_v.append(row_v)

        for r in range(rows):
            for c in range(cols):
                v00, v10 = grid_v[r][c], grid_v[r][c + 1]
                v01, v11 = grid_v[r + 1][c], grid_v[r + 1][c + 1]
                f = bm_h.faces.new([v00, v10, v11, v01])
                uvs_f = [
                    (c / cols, 1.0 - r / rows),
                    ((c + 1) / cols, 1.0 - r / rows),
                    ((c + 1) / cols, 1.0 - (r + 1) / rows),
                    (c / cols, 1.0 - (r + 1) / rows),
                ]
                for loop, uv_val in zip(f.loops, uvs_f):
                    loop[uv_layer].uv = uv_val

    bm_h.normal_update()
    hair_cards_mesh = bpy.data.meshes.new(f"{name}_HairCardsMesh")
    bm_h.to_mesh(hair_cards_mesh)
    bm_h.free()
    hair_cards_mesh.materials.append(mat_hair_card)
    hair_cards_obj = bpy.data.objects.new(f"{name}_HairCards", hair_cards_mesh)
    bpy.context.scene.collection.objects.link(hair_cards_obj)

    decimate_obj(hair_cap_obj, 0.35)

    bpy.ops.object.select_all(action="DESELECT")
    hair_cap_obj.select_set(True)
    hair_cards_obj.select_set(True)
    bpy.context.view_layer.objects.active = hair_cards_obj
    bpy.ops.object.join()
    hair_obj = bpy.context.active_object
    hair_obj.name = f"{name}_Hair"
    assign_rigid_weight(hair_obj, arm_obj, "head")
    created_objs.append(hair_obj)

    # 7. DELETE HIDDEN SKIN FACES ON BODY UNDERNEATH CLOTHES
    bm_b = bmesh.new()
    bm_b.from_mesh(body_obj.data)
    bm_b.faces.ensure_lookup_table()
    keep_skin = np.zeros(len(bm_b.faces), dtype=bool)
    for fi in range(len(bm_b.faces)):
        if f_head_eyes[fi] or f_hand[fi]:
            keep_skin[fi] = True
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        if cz >= neck_z - 0.025 and not f_arm[fi]:
            keep_skin[fi] = True
            continue
        if f_arm[fi] and ((Vector((cx, cy, cz)) - wrist_l).length < 0.045 or (Vector((cx, cy, cz)) - wrist_r).length < 0.045):
            keep_skin[fi] = True

    faces_del = [bm_b.faces[i] for i, k in enumerate(keep_skin) if not k]
    bmesh.ops.delete(bm_b, geom=faces_del, context="FACES")
    orphan = [v for v in bm_b.verts if not v.link_faces]
    if orphan:
        bmesh.ops.delete(bm_b, geom=orphan, context="VERTS")
    bm_b.to_mesh(body_obj.data)
    bm_b.free()
    body_obj.data.update()

    # 8. LOW-POLY PS2 DECIMATION (~5,000 - 8,000 TRIS TOTAL, KEEPING DETAIL IN FACE & HANDS)
    vg_keep = body_obj.vertex_groups.new(name="KeepDetail")
    head_pos_v = bhead("head")
    keep_idxs = []
    for vi, v in enumerate(body_obj.data.vertices):
        is_hand_pt = (v.co - wrist_l).length < 0.22 or (v.co - wrist_r).length < 0.22
        is_face_pt = v.co.z >= neck_z - 0.01 and (v.co - head_pos_v).dot(facing) > -0.04
        if is_hand_pt or is_face_pt:
            keep_idxs.append(vi)
    if keep_idxs:
        vg_keep.add(keep_idxs, 1.0, "REPLACE")

    decimate_obj(body_obj, 0.36, protect_group="KeepDetail")
    decimate_obj(trouser_obj, 0.30)
    decimate_obj(sock_obj, 0.38)
    decimate_obj(slipper_obj, 0.40)

    # Remove temporary KeepDetail helper group so only bone vertex groups remain
    if "KeepDetail" in body_obj.vertex_groups:
        body_obj.vertex_groups.remove(body_obj.vertex_groups["KeepDetail"])

    all_objs = [body_obj] + created_objs
    total_tris = count_total_triangles(all_objs)
    if total_tris > 7800:
        scale_r = max(0.55, 7400.0 / total_tris)
        for g_obj in (trouser_obj, sock_obj, slipper_obj):
            decimate_obj(g_obj, scale_r)

    return all_objs


def _unwrap_into_tile(
    obj: bpy.types.Object,
    tile_uv: tuple[float, float, float, float],
    keep_existing_uv: bool = False,
    only_material_idx: int | None = None,
) -> None:
    """Unwrap an object (or material subset) and affine-fit its UVs cleanly into (u0, v0, u1, v1)."""
    mesh = obj.data
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    mesh.uv_layers.active = mesh.uv_layers["UVMap"]

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    if not keep_existing_uv:
        if only_material_idx is not None:
            for p in mesh.polygons:
                p.select = (p.material_index == only_material_idx)
        bpy.ops.object.mode_set(mode="EDIT")
        if only_material_idx is None:
            bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015)
        bpy.ops.object.mode_set(mode="OBJECT")
    else:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(margin=0.018)
        bpy.ops.object.mode_set(mode="OBJECT")

    uv_data = mesh.uv_layers.active.data
    sel_loops: list[int] = []
    for p in mesh.polygons:
        if only_material_idx is not None and p.material_index != only_material_idx:
            continue
        for li in p.loop_indices:
            sel_loops.append(li)
    if not sel_loops:
        return

    coords = np.array([[uv_data[li].uv[0], uv_data[li].uv[1]] for li in sel_loops], dtype=np.float32)
    umin, vmin = coords.min(axis=0)
    umax, vmax = coords.max(axis=0)
    du = max(1e-5, float(umax - umin))
    dv = max(1e-5, float(vmax - vmin))

    u0, v0, u1, v1 = tile_uv
    tw, th = (u1 - u0), (v1 - v0)
    for li, (u, v) in zip(sel_loops, coords):
        nu = u0 + ((float(u) - float(umin)) / du) * tw
        nv = v0 + ((float(v) - float(vmin)) / dv) * th
        uv_data[li].uv = (nu, nv)


def _analyze_front_reference(ref_path: Path) -> dict[str, Any]:
    """Segment foreground, bleed colors outward cleanly, and locate body/limb landmarks in 2D image space."""
    bgr = cv2.imread(str(ref_path), cv2.IMREAD_COLOR)
    if bgr is None:
        raise FileNotFoundError(f"Could not read reference image: {ref_path}")
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32)
    h, w = rgb.shape[:2]

    # Sample background studio grey from border strips
    borders = np.concatenate([
        rgb[:16, :, :].reshape(-1, 3),
        rgb[:, :16, :].reshape(-1, 3),
        rgb[:, -16:, :].reshape(-1, 3),
    ], axis=0)
    bg_rgb = np.median(borders, axis=0)
    dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)
    raw_fg = (dist > 16.0).astype(np.uint8)

    # Largest connected component = full character silhouette
    num_cc, labels, stats, _ = cv2.connectedComponentsWithStats(raw_fg, connectivity=8)
    if num_cc > 1:
        best_id = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = (labels == best_id).astype(np.uint8)
    else:
        fg = raw_fg

    # Core foreground eroded 2px prevents studio background bleed; dilate RGB outward by 14px for clean borders
    kernel3 = np.ones((3, 3), np.uint8)
    core_fg = cv2.erode(fg, kernel3, iterations=2)
    filled = rgb.copy()
    valid = core_fg > 0
    for _ in range(14):
        if valid.all():
            break
        # 3x3 average of currently valid neighbors into invalid frontier pixels
        v_f = valid.astype(np.float32)
        num = cv2.boxFilter(filled * v_f[:, :, None], ddepth=-1, ksize=(3, 3), normalize=False)
        den = cv2.boxFilter(v_f, ddepth=-1, ksize=(3, 3), normalize=False)
        grow = (~valid) & (den > 0.5)
        filled[grow] = num[grow] / den[grow, None]
        valid = valid | grow

    ys, xs = np.where(fg > 0)
    y_crown = float(ys.min())
    y_feet = float(ys.max())
    body_h = max(100.0, y_feet - y_crown)

    # Torso centerline & widths
    waist_y0 = int(y_crown + body_h * 0.34)
    waist_y1 = int(y_crown + body_h * 0.44)
    mid_band_xs = np.where(fg[waist_y0:waist_y1] > 0)[1]
    img_cx = float(np.median(mid_band_xs)) if len(mid_band_xs) else w * 0.5

    # Neck pinch (narrowest silhouette width between y_crown+12% and y_crown+22%)
    neck_y0, neck_y1 = int(y_crown + body_h * 0.13), int(y_crown + body_h * 0.22)
    y_neck = float(neck_y0 + neck_y1) * 0.5
    min_nw = 1e9
    for ry in range(neck_y0, neck_y1):
        rxs = np.where(fg[ry] > 0)[0]
        if len(rxs) > 10:
            span = float(rxs[-1] - rxs[0])
            if span < min_nw:
                min_nw = span
                y_neck = float(ry)

    # Crotch gap (first row below y_crown+46% where center column drops out)
    y_crotch = y_crown + body_h * 0.52
    c_x0, c_x1 = max(0, int(img_cx - 4)), min(w, int(img_cx + 5))
    for ry in range(int(y_crown + body_h * 0.45), int(y_crown + body_h * 0.62)):
        if np.mean(fg[ry, c_x0:c_x1]) < 0.25:
            y_crotch = float(ry)
            break

    # Head half-width at eye height & torso half-width at chest
    eye_row = int(y_crown + (y_neck - y_crown) * 0.48)
    eye_xs = np.where(fg[eye_row] > 0)[0]
    ref_head_hw = float(eye_xs[-1] - eye_xs[0]) * 0.5 if len(eye_xs) > 10 else body_h * 0.055

    chest_row = int(y_neck + (y_crotch - y_neck) * 0.36)
    # Estimate central torso half-width by walking outward from img_cx until background/arm gap or ~15% body_h
    max_scan = int(body_h * 0.15)
    l_hw = max_scan
    for dx in range(1, max_scan):
        if int(img_cx) - dx >= 0 and fg[waist_y0 + 10, int(img_cx) - dx] == 0:
            l_hw = dx
            break
    r_hw = max_scan
    for dx in range(1, max_scan):
        if int(img_cx) + dx < w and fg[waist_y0 + 10, int(img_cx) + dx] == 0:
            r_hw = dx
            break
    ref_torso_hw = max(body_h * 0.085, 0.5 * (l_hw + r_hw))

    # 2D arm line detection (Screen Left = Right Arm, Screen Right = Left Arm)
    arm_y0, arm_y1 = int(y_crown + body_h * 0.24), int(y_crown + body_h * 0.66)
    arm_slice = fg[arm_y0:arm_y1]
    ay, ax = np.where(arm_slice > 0)
    ay = ay + arm_y0
    # Leftmost & rightmost extreme clusters correspond to fingertips
    r_mask = ax < (img_cx - ref_torso_hw * 1.15)
    l_mask = ax > (img_cx + ref_torso_hw * 1.15)

    def arm_endpoints(mask_pts: np.ndarray, side_sign: float) -> tuple[tuple[float, float], tuple[float, float]]:
        sh_x = img_cx + side_sign * ref_torso_hw * 0.92
        sh_y = y_neck + (y_crotch - y_neck) * 0.16
        if mask_pts.sum() < 20:
            return (sh_x, sh_y), (sh_x + side_sign * body_h * 0.14, sh_y + body_h * 0.34)
        pts_x = ax[mask_pts].astype(np.float32)
        pts_y = ay[mask_pts].astype(np.float32)
        # Fingertips are lowest-highest-outward extreme points
        score = pts_y + side_sign * pts_x * 0.85
        top_k = np.argsort(score)[-max(15, len(score) // 18):]
        return (sh_x, sh_y), (float(np.median(pts_x[top_k])), float(np.median(pts_y[top_k])))

    sh_r_2d, hand_r_2d = arm_endpoints(r_mask, -1.0)
    sh_l_2d, hand_l_2d = arm_endpoints(l_mask, +1.0)

    # Sample photographic material patches for seamless back/side infill
    def sample_patch(yc: float, xc: float, half: int = 24) -> tuple[np.ndarray, np.ndarray]:
        y0 = max(0, min(h - half * 2, int(yc - half)))
        x0 = max(0, min(w - half * 2, int(xc - half)))
        patch = filled[y0 : y0 + half * 2, x0 : x0 + half * 2]
        blur = cv2.GaussianBlur(patch, (15, 15), 0)
        detail = patch - blur
        base = np.median(patch.reshape(-1, 3), axis=0)
        return base, detail

    # Cheek skin base + cheek detail
    cheek_y = y_crown + (y_neck - y_crown) * 0.62
    skin_base, skin_detail = sample_patch(cheek_y, img_cx - ref_head_hw * 0.32, half=14)
    # Hair RGB from upper hairline
    hair_y = int(y_crown + max(6.0, (y_neck - y_crown) * 0.08))
    hair_base, _ = sample_patch(hair_y, img_cx, half=10)
    # Cardigan knit patch (mid-left chest)
    card_y = y_neck + (y_crotch - y_neck) * 0.45
    card_base, card_detail = sample_patch(card_y, img_cx - ref_torso_hw * 0.55, half=24)
    # Trouser fabric patch (mid-thigh)
    tr_y = y_crotch + (y_feet - y_crotch) * 0.28
    tr_base, tr_detail = sample_patch(tr_y, img_cx - ref_torso_hw * 0.42, half=24)
    # Shirt base (front collar chest center)
    sh_y = y_neck + (y_crotch - y_neck) * 0.14
    shirt_base, shirt_detail = sample_patch(sh_y, img_cx, half=14)
    # Slipper suede patch
    sl_y = y_feet - body_h * 0.03
    sl_base, sl_detail = sample_patch(sl_y, img_cx - ref_torso_hw * 0.52, half=12)

    return {
        "rgb": filled,
        "w": w,
        "h": h,
        "y_crown": y_crown,
        "y_neck": y_neck,
        "y_crotch": y_crotch,
        "y_feet": y_feet,
        "img_cx": img_cx,
        "ref_head_hw": ref_head_hw,
        "ref_torso_hw": ref_torso_hw,
        "sh_l_2d": np.array(sh_l_2d, dtype=np.float32),
        "hand_l_2d": np.array(hand_l_2d, dtype=np.float32),
        "sh_r_2d": np.array(sh_r_2d, dtype=np.float32),
        "hand_r_2d": np.array(hand_r_2d, dtype=np.float32),
        "skin_base": skin_base,
        "skin_detail": skin_detail,
        "hair_base": hair_base,
        "card_base": card_base,
        "card_detail": card_detail,
        "tr_base": tr_base,
        "tr_detail": tr_detail,
        "shirt_base": shirt_base,
        "shirt_detail": shirt_detail,
        "sl_base": sl_base,
        "sl_detail": sl_detail,
    }


def _draw_hair_strip_in_atlas(
    atlas: np.ndarray,
    hair_rgb: np.ndarray,
    rect_uv: tuple[float, float, float, float],
) -> None:
    """Paint high-detail silver-grey combed hair strand alpha cutout into dedicated top strip of 1024 atlas."""
    ah, aw = atlas.shape[:2]
    u0, v0, u1, v1 = rect_uv
    px0 = max(0, int(round(u0 * (aw - 1))))
    px1 = min(aw, int(round(u1 * (aw - 1))) + 1)
    # Remember PNG y=0 is top (v=1.0)
    py0 = max(0, int(round((1.0 - v1) * (ah - 1))))
    py1 = min(ah, int(round((1.0 - v0) * (ah - 1))) + 1)
    tw, th = max(8, px1 - px0), max(8, py1 - py0)

    strip = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    draw = ImageDraw.Draw(strip)
    rng = np.random.default_rng(77)
    r0, g0, b0 = int(hair_rgb[0]), int(hair_rgb[1]), int(hair_rgb[2])

    for _ in range(360):
        x_start = int(rng.uniform(12, tw - 12))
        sway = float(rng.uniform(-16.0, 16.0))
        shade = float(rng.uniform(0.72, 1.32))
        cr = max(0, min(255, int(r0 * shade)))
        cg = max(0, min(255, int(g0 * shade)))
        cb = max(0, min(255, int(b0 * shade)))
        thick = int(rng.integers(2, 6))
        tip_y = int(rng.uniform(th * 0.72, th - 3))
        pts = [
            (x_start, 0),
            (x_start + sway * 0.4, tip_y * 0.45),
            (x_start + sway, tip_y),
        ]
        draw.line(pts, fill=(cr, cg, cb, 255), width=thick)

    arr = np.array(strip, dtype=np.float32)
    yy = np.linspace(0.0, 1.0, th)[:, None]
    xx = np.linspace(0.0, 1.0, tw)[None, :]
    side_fade = np.clip(1.0 - np.abs(xx - 0.5) * 2.04, 0.0, 1.0) ** 0.40
    root_fade = np.clip(yy / 0.08, 0.0, 1.0)
    tip_fade = np.clip((1.0 - yy) / 0.22, 0.0, 1.0) ** 0.70
    arr[:, :, 3] = np.clip(arr[:, :, 3] * side_fade * root_fade * tip_fade, 0, 255)
    atlas[py0:py1, px0:px1] = arr.astype(np.uint8)


def bake_reference_atlas_1024(
    character: str,
    spec: dict[str, Any],
    mesh_objs: list[bpy.types.Object],
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> Path:
    """Project reference image(s) with normal weighting + back infill into one 1024x1024 RGBA atlas."""
    refs = spec.get("references", [])
    front_rel = refs[0] if isinstance(refs, list) and refs else (refs.get("front") if isinstance(refs, dict) else None)
    if not front_rel:
        raise FileNotFoundError(f"No reference image listed in spec for {character}")
    ref_path = REPO_ROOT / front_rel
    ref = _analyze_front_reference(ref_path)

    # 1. Assign non-overlapping UV atlas tiles across all parts (single 1024x1024 layout!)
    tile_map = {
        f"{character}_Body": ((0.01, 0.01, 0.55, 0.55), True),
        f"{character}_Cardigan": ((0.56, 0.01, 0.99, 0.55), False),
        f"{character}_Trousers": ((0.01, 0.56, 0.45, 0.805), False),
        f"{character}_Shirt": ((0.46, 0.56, 0.72, 0.805), False),
        f"{character}_Slippers": ((0.73, 0.56, 0.86, 0.68), False),
        f"{character}_Socks": ((0.87, 0.56, 0.99, 0.68), False),
        f"{character}_Glasses": ((0.73, 0.69, 0.85, 0.805), False),
    }
    hair_cap_tile = (0.86, 0.69, 0.99, 0.805)
    hair_cards_tile = (0.01, 0.82, 0.99, 0.99)

    for obj in mesh_objs:
        if obj.name == f"{character}_Hair":
            _unwrap_into_tile(obj, hair_cap_tile, keep_existing_uv=False, only_material_idx=0)
            # Remap HairCards (mat idx 1) preserving rectangular strand UVs into hair_cards_tile
            uv_data = obj.data.uv_layers["UVMap"].data
            u0, v0, u1, v1 = hair_cards_tile
            for p in obj.data.polygons:
                if p.material_index != 1:
                    continue
                for li in p.loop_indices:
                    u, v = uv_data[li].uv
                    uv_data[li].uv = (u0 + float(u) * (u1 - u0), v0 + float(v) * (v1 - v0))
        elif obj.name in tile_map:
            rect, keep_uv = tile_map[obj.name]
            _unwrap_into_tile(obj, rect, keep_existing_uv=keep_uv)

    # 2. Measure 3D landmarks for exact anatomical projection
    verts_all = data["verts"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    tails = data["bone_tails"]

    def bh(lbl: str) -> np.ndarray:
        return heads[bone_labels.index(lbl)].astype(np.float32)

    def bt(lbl: str) -> np.ndarray:
        return tails[bone_labels.index(lbl)].astype(np.float32)

    height_3d = float(verts_all[:, 2].max() - verts_all[:, 2].min())
    neck_z = float(bh("neck02")[2])
    crotch_z = float(min(bh("upperleg01.L")[2], bh("upperleg01.R")[2]) - 0.04)
    eye_l_3d = bh("eye.L")
    eye_r_3d = bh("eye.R")

    # Mesh head & torso half-widths
    head_verts = verts_all[verts_all[:, 2] >= neck_z + 0.02]
    mesh_head_hw = max(0.065, float(np.percentile(np.abs(head_verts[:, 0]), 96)))
    torso_verts = verts_all[(verts_all[:, 2] >= crotch_z + 0.05) & (verts_all[:, 2] <= bh("spine03")[2]) & (np.abs(verts_all[:, 0]) < 0.24)]
    mesh_torso_hw = max(0.12, float(np.percentile(np.abs(torso_verts[:, 0]), 95))) if len(torso_verts) else 0.16

    # 3D arm frame (Shoulder -> Fingertip)
    sh_l_3d = bh("upperarm01.L")
    sh_r_3d = bh("upperarm01.R")
    hand_l_verts = verts_all[verts_all[:, 0] > 0.25]
    hand_r_verts = verts_all[verts_all[:, 0] < -0.25]
    tip_l_3d = hand_l_verts[np.argmax(np.linalg.norm(hand_l_verts - sh_l_3d[None, :], axis=1))] if len(hand_l_verts) else bt("wrist.L")
    tip_r_3d = hand_r_3d[np.argmax(np.linalg.norm(hand_r_verts - sh_r_3d[None, :], axis=1))] if len(hand_r_verts) else bt("wrist.R")

    scale_head_x = ref["ref_head_hw"] / mesh_head_hw
    scale_body_x = ref["ref_torso_hw"] / mesh_torso_hw
    cx_3d = float((verts_all[:, 0].min() + verts_all[:, 0].max()) * 0.5)
    face_vec = np.array([facing.x, facing.y, facing.z], dtype=np.float32)

    # 3. Rasterize every opaque UV triangle into 1024x1024 RGBA atlas buffer
    S = 1024
    atlas = np.zeros((S, S, 4), dtype=np.uint8)
    hit_mask = np.zeros((S, S), dtype=bool)
    ref_rgb = ref["rgb"]
    rh, rw = ref["h"], ref["w"]

    def z_to_ref_y(z: np.ndarray) -> np.ndarray:
        return np.interp(
            z,
            [0.0, crotch_z, neck_z, height_3d],
            [ref["y_feet"], ref["y_crotch"], ref["y_neck"], ref["y_crown"]],
        )

    def sample_bilinear(px: np.ndarray, py: np.ndarray) -> np.ndarray:
        x0 = np.clip(np.floor(px).astype(np.int32), 0, rw - 2)
        y0 = np.clip(np.floor(py).astype(np.int32), 0, rh - 2)
        fx = np.clip(px - x0, 0.0, 1.0)[:, None]
        fy = np.clip(py - y0, 0.0, 1.0)[:, None]
        c00 = ref_rgb[y0, x0]
        c10 = ref_rgb[y0, x0 + 1]
        c01 = ref_rgb[y0 + 1, x0]
        c11 = ref_rgb[y0 + 1, x0 + 1]
        return (c00 * (1 - fx) * (1 - fy) + c10 * fx * (1 - fy) + c01 * (1 - fx) * fy + c11 * fx * fy)

    def tile_detail(detail_patch: np.ndarray, px: np.ndarray, py: np.ndarray) -> np.ndarray:
        dh, dw = detail_patch.shape[:2]
        ix = np.mod(np.round(px).astype(np.int32), dw)
        iy = np.mod(np.round(py).astype(np.int32), dh)
        return detail_patch[iy, ix]

    def shade_texels(P: np.ndarray, N: np.ndarray, part: str, u_arr: np.ndarray, v_arr: np.ndarray) -> np.ndarray:
        n_len = np.maximum(1e-6, np.linalg.norm(N, axis=1, keepdims=True))
        Nn = N / n_len
        dot_f = np.sum(Nn * face_vec[None, :], axis=1)
        w_front = np.clip((dot_f + 0.08) / 0.42, 0.0, 1.0)
        w_front = w_front * w_front * (3.0 - 2.0 * w_front)

        if part == "eye":
            # Crisp realistic brown iris, pupil, catchlight, and soft off-white sclera
            is_left = P[:, 0] > cx_3d
            ec = np.where(is_left[:, None], eye_l_3d[None, :], eye_r_3d[None, :])
            dx = P[:, 0] - ec[:, 0]
            dz = P[:, 2] - ec[:, 2]
            r = np.sqrt(dx * dx + dz * dz)
            col = np.full((len(P), 3), [224.0, 218.0, 212.0], dtype=np.float32)
            # Soft ambient sclera corner shadow
            col *= np.clip(0.84 + 0.16 * np.maximum(0.0, dot_f), 0.72, 1.0)[:, None]
            iris = (r < 0.0062) & (dot_f > 0.3)
            col[iris] = np.array([50.0, 34.0, 25.0], dtype=np.float32)
            limbal = (r >= 0.0050) & (r < 0.0062) & (dot_f > 0.3)
            col[limbal] = np.array([28.0, 19.0, 14.0], dtype=np.float32)
            pupil = (r < 0.0024) & (dot_f > 0.3)
            col[pupil] = np.array([12.0, 10.0, 10.0], dtype=np.float32)
            catch = ((dx - 0.0014) ** 2 + (dz - 0.0014) ** 2 < 0.0011 ** 2) & (dot_f > 0.3)
            col[catch] = np.array([245.0, 242.0, 236.0], dtype=np.float32)
            return np.clip(col, 0, 255)

        if part == "button":
            return np.full((len(P), 3), [52.0, 39.0, 30.0], dtype=np.float32)

        if part == "haircap":
            # Blend subtle scalp gradient into Sato's silver-grey crown RGB
            py_s = np.clip((u_arr + v_arr) * 40.0, 0, 200)
            det = tile_detail(ref["card_detail"], py_s, u_arr * 80.0)
            return np.clip(ref["hair_base"][None, :] * 0.88 + det * 0.35, 0, 255)

        # Compute base body-core projected coordinates first so arms blend continuously from shoulder joint!
        py = z_to_ref_y(P[:, 2])
        sx = np.where(P[:, 2] >= neck_z, scale_head_x, scale_body_x)
        px = ref["img_cx"] + (P[:, 0] - cx_3d) * sx

        sh_l_2d_exact = np.array([
            ref["img_cx"] + (sh_l_3d[0] - cx_3d) * scale_body_x,
            float(z_to_ref_y(np.array([sh_l_3d[2]], dtype=np.float32))[0]),
        ], dtype=np.float32)
        sh_r_2d_exact = np.array([
            ref["img_cx"] + (sh_r_3d[0] - cx_3d) * scale_body_x,
            float(z_to_ref_y(np.array([sh_r_3d[2]], dtype=np.float32))[0]),
        ], dtype=np.float32)

        is_l_arm = (P[:, 0] > cx_3d + 0.16) & (P[:, 2] < neck_z - 0.02) & (P[:, 2] > crotch_z - 0.18)
        is_r_arm = (P[:, 0] < cx_3d - 0.16) & (P[:, 2] < neck_z - 0.02) & (P[:, 2] > crotch_z - 0.18)

        for arm_mask, sh3, tip3, sh2, tip2 in (
            (is_l_arm, sh_l_3d, tip_l_3d, sh_l_2d_exact, ref["hand_l_2d"]),
            (is_r_arm, sh_r_3d, tip_r_3d, sh_r_2d_exact, ref["hand_r_2d"]),
        ):
            if not arm_mask.any():
                continue
            Pa = P[arm_mask]
            a3 = np.array([tip3[0] - sh3[0], tip3[2] - sh3[2]], dtype=np.float32)
            a3_len = max(1e-4, float(np.linalg.norm(a3)))
            u3 = a3 / a3_len
            p3 = np.array([-u3[1], u3[0]], dtype=np.float32)
            rel = np.stack([Pa[:, 0] - sh3[0], Pa[:, 2] - sh3[2]], axis=1)
            t_along = (rel @ u3) / a3_len
            d_perp = rel @ p3

            # Smooth blend from body_core (t=0 at shoulder) into exact arm-aligned projection (t>=0.20)
            valid_a = t_along > 0.0
            if not valid_a.any():
                continue
            a2 = tip2 - sh2
            a2_len = max(1.0, float(np.linalg.norm(a2)))
            u2 = a2 / a2_len
            p2 = np.array([-u2[1], u2[0]], dtype=np.float32)
            mapped = sh2[None, :] + t_along[:, None] * a2[None, :] + (d_perp * scale_body_x * 0.92)[:, None] * p2[None, :]
            blend = np.clip(t_along / 0.22, 0.0, 1.0)
            blend = blend * blend * (3.0 - 2.0 * blend)
            px[arm_mask] = np.where(valid_a, (1.0 - blend) * px[arm_mask] + blend * mapped[:, 0], px[arm_mask])
            py[arm_mask] = np.where(valid_a, (1.0 - blend) * py[arm_mask] + blend * mapped[:, 1], py[arm_mask])

        front_col = sample_bilinear(px, py)

        # Seamless back & hidden-crevice infill from local photographic material patches
        if part == "skin_head" or part == "skin_hand":
            back_col = ref["skin_base"][None, :] + tile_detail(ref["skin_detail"], px + 17.0, py) * 0.85
            # Darken back/side neck & ear hollows gently
            back_col *= np.clip(0.86 + 0.14 * Nn[:, 2], 0.72, 1.04)[:, None]
        elif part == "cardigan" or part == "cardigan_trim":
            # Pull vertical tonal variation from front + knit texture patch so back knit matches front sweater warmth
            seam_x = np.clip(px, ref["img_cx"] - ref["ref_torso_hw"] * 0.65, ref["img_cx"] + ref["ref_torso_hw"] * 0.65)
            back_col = sample_bilinear(seam_x, py) * 0.45 + ref["card_base"][None, :] * 0.55
            back_col += tile_detail(ref["card_detail"], px * 1.1 + 30.0, py * 1.1) * 1.05
            if part == "cardigan_trim":
                back_col *= 0.88
        elif part == "trousers":
            seam_x = np.clip(px, ref["img_cx"] - ref["ref_torso_hw"] * 0.6, ref["img_cx"] + ref["ref_torso_hw"] * 0.6)
            back_col = sample_bilinear(seam_x, py) * 0.40 + ref["tr_base"][None, :] * 0.60
            back_col += tile_detail(ref["tr_detail"], px * 1.1 + 25.0, py * 1.1)
        elif part == "shirt":
            back_col = ref["shirt_base"][None, :] + tile_detail(ref["shirt_detail"], px, py)
        elif part == "socks":
            back_col = ref["card_base"][None, :] * 1.08 + tile_detail(ref["card_detail"], px, py) * 0.4
        elif part == "slippers":
            back_col = ref["sl_base"][None, :] + tile_detail(ref["sl_detail"], px, py)
        else:
            back_col = front_col

        blended = w_front[:, None] * front_col + (1.0 - w_front[:, None]) * back_col
        return np.clip(blended, 0, 255)

    for obj in mesh_objs:
        if obj.name == f"{character}_Glasses":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        uv_data = mesh.uv_layers["UVMap"].data
        verts_m = mesh.vertices
        vnorms_m = mesh.vertex_normals
        mw = obj.matrix_world
        rot_mw = mw.to_3x3()

        for lt in mesh.loop_triangles:
            if obj.name == f"{character}_Hair" and lt.material_index == 1:
                continue

            if obj.name == f"{character}_Body":
                part = "eye" if lt.material_index == 1 else "skin_head"
            elif obj.name == f"{character}_Cardigan":
                part = "button" if lt.material_index == 2 else ("cardigan_trim" if lt.material_index == 1 else "cardigan")
            elif obj.name == f"{character}_Trousers":
                part = "trousers"
            elif obj.name == f"{character}_Shirt":
                part = "shirt"
            elif obj.name == f"{character}_Socks":
                part = "socks"
            elif obj.name == f"{character}_Slippers":
                part = "slippers"
            elif obj.name == f"{character}_Hair":
                part = "haircap"
            else:
                part = "cardigan"

            u_tri = np.array([uv_data[li].uv[0] for li in lt.loops], dtype=np.float32)
            v_tri = np.array([uv_data[li].uv[1] for li in lt.loops], dtype=np.float32)
            px_tri = u_tri * (S - 1)
            py_tri = (1.0 - v_tri) * (S - 1)

            x0 = max(0, int(math.floor(float(px_tri.min()))))
            x1 = min(S - 1, int(math.ceil(float(px_tri.max()))))
            y0 = max(0, int(math.floor(float(py_tri.min()))))
            y1 = min(S - 1, int(math.ceil(float(py_tri.max()))))
            if x1 < x0 or y1 < y0:
                continue

            gx, gy = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float32), np.arange(y0, y1 + 1, dtype=np.float32))
            ax0, ay0 = float(px_tri[0]), float(py_tri[0])
            bx1, by1 = float(px_tri[1]), float(py_tri[1])
            cx2, cy2 = float(px_tri[2]), float(py_tri[2])
            denom = (by1 - cy2) * (ax0 - cx2) + (cx2 - bx1) * (ay0 - cy2)
            if abs(denom) < 1e-6:
                continue

            w0 = ((by1 - cy2) * (gx - cx2) + (cx2 - bx1) * (gy - cy2)) / denom
            w1 = ((cy2 - ay0) * (gx - cx2) + (ax0 - cx2) * (gy - cy2)) / denom
            w2 = 1.0 - w0 - w1
            inside = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
            if not inside.any():
                continue

            ww0, ww1, ww2 = w0[inside], w1[inside], w2[inside]
            p_cos = np.array([mw @ verts_m[vi].co for vi in lt.vertices], dtype=np.float32)
            n_cos = np.array([(rot_mw @ vnorms_m[vi].vector).normalized() for vi in lt.vertices], dtype=np.float32)
            P = ww0[:, None] * p_cos[0] + ww1[:, None] * p_cos[1] + ww2[:, None] * p_cos[2]
            N = ww0[:, None] * n_cos[0] + ww1[:, None] * n_cos[1] + ww2[:, None] * n_cos[2]

            if part == "skin_head":
                # Tag forearm/hand vertices cleanly if below neck
                if float(P[:, 2].mean()) < neck_z - 0.03:
                    part_tri = "skin_hand"
                else:
                    part_tri = "skin_head"
            else:
                part_tri = part

            uu = ww0 * u_tri[0] + ww1 * u_tri[1] + ww2 * u_tri[2]
            vv = ww0 * v_tri[0] + ww1 * v_tri[1] + ww2 * v_tri[2]
            rgb_out = shade_texels(P, N, part_tri, uu, vv)

            iy_idx = gy[inside].astype(np.int32)
            ix_idx = gx[inside].astype(np.int32)
            atlas[iy_idx, ix_idx, :3] = rgb_out.astype(np.uint8)
            atlas[iy_idx, ix_idx, 3] = 255
            hit_mask[iy_idx, ix_idx] = True

    # 4. Dilate UV island borders outward by 8px inside opaque UV zone (v <= 0.81) to eliminate mipmap seams
    opaque_zone_end = int((1.0 - 0.812) * (S - 1))
    rgb_f = atlas[:, :, :3].astype(np.float32)
    valid_dil = hit_mask.copy()
    valid_dil[:opaque_zone_end, :] = False
    for _ in range(8):
        v_f = valid_dil.astype(np.float32)
        num = cv2.boxFilter(rgb_f * v_f[:, :, None], ddepth=-1, ksize=(3, 3), normalize=False)
        den = cv2.boxFilter(v_f, ddepth=-1, ksize=(3, 3), normalize=False)
        grow = (~valid_dil) & (den > 0.5)
        grow[:opaque_zone_end, :] = False
        rgb_f[grow] = num[grow] / den[grow, None]
        valid_dil = valid_dil | grow
    atlas[:, :, :3] = np.clip(rgb_f, 0, 255).astype(np.uint8)
    atlas[valid_dil, 3] = 255

    # 5. Draw silver-grey combed hair strand alpha cutout strip inside [0.01, 0.99] x [0.82, 0.99]
    _draw_hair_strip_in_atlas(atlas, ref["hair_base"], hair_cards_tile)

    preview_dir.mkdir(parents=True, exist_ok=True)
    atlas_path = preview_dir / f"{character}_atlas_1024.png"
    Image.fromarray(atlas, "RGBA").save(atlas_path)

    # 6. Bind the single packed 1024x1024 atlas image to all character meshes
    b_img = bpy.data.images.load(str(atlas_path))
    b_img.colorspace_settings.name = "sRGB"
    b_img.pack()

    def make_atlas_mat(mname: str, roughness: float, specular: float, alpha_clip: bool = False) -> bpy.types.Material:
        mat = bpy.data.materials.new(name=mname)
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = b_img
        if bsdf is not None:
            bsdf.inputs["Roughness"].default_value = roughness
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = specular
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            if alpha_clip:
                nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if alpha_clip:
            if hasattr(mat, "blend_method"):
                mat.blend_method = "CLIP"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.42
            mat.use_backface_culling = False
        return mat

    mat_skin_a = make_atlas_mat(f"{character}_AtlasSkin", 0.56, 0.35)
    mat_eye_a = make_atlas_mat(f"{character}_AtlasEyes", 0.12, 0.72)
    mat_cloth_a = make_atlas_mat(f"{character}_AtlasCloth", 0.86, 0.22)
    mat_slipper_a = make_atlas_mat(f"{character}_AtlasSlippers", 0.68, 0.28)
    mat_hair_cards_a = make_atlas_mat(f"{character}_AtlasHairCards", 0.58, 0.35, alpha_clip=True)

    for obj in mesh_objs:
        if obj.name == f"{character}_Glasses":
            continue
        elif obj.name == f"{character}_Body":
            # Remap slot 0 -> skin, slot 1 -> eye
            saved_idx = [p.material_index for p in obj.data.polygons]
            obj.data.materials.clear()
            obj.data.materials.append(mat_skin_a)
            obj.data.materials.append(mat_eye_a)
            for p, idx in zip(obj.data.polygons, saved_idx):
                p.material_index = 1 if idx == 1 else 0
        elif obj.name == f"{character}_Hair":
            saved_idx = [p.material_index for p in obj.data.polygons]
            obj.data.materials.clear()
            obj.data.materials.append(mat_cloth_a)
            obj.data.materials.append(mat_hair_cards_a)
            for p, idx in zip(obj.data.polygons, saved_idx):
                p.material_index = 1 if idx == 1 else 0
        elif obj.name == f"{character}_Slippers":
            obj.data.materials.clear()
            obj.data.materials.append(mat_slipper_a)
            for p in obj.data.polygons:
                p.material_index = 0
        else:
            obj.data.materials.clear()
            obj.data.materials.append(mat_cloth_a)
            for p in obj.data.polygons:
                p.material_index = 0

    return atlas_path


def setup_studio_lighting_and_ground(height: float) -> None:
    scene = bpy.context.scene
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.14, 0.16, 0.19, 1.0)
        bg.inputs["Strength"].default_value = 0.65

    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=1.25, fill_type="NGON", location=(0, 0, 0))
    ground = bpy.context.active_object
    ground.name = "StudioGround"
    ground.data.materials.append(make_pbr_material("GroundMat", (0.16, 0.18, 0.21, 1.0), roughness=0.88))

    def add_area_light(lname: str, loc: tuple[float, float, float], target: tuple[float, float, float], energy: float, color: tuple[float, float, float], size: float):
        ldata = bpy.data.lights.new(name=lname, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        lobj.rotation_euler = (Vector(target) - lobj.location).to_track_quat("-Z", "Y").to_euler()

    mid_z = height * 0.54
    add_area_light("KeyLight", (2.1, -2.5, height * 1.42), (0.0, 0.0, mid_z), 215.0, (1.0, 0.94, 0.88), 1.4)
    add_area_light("FillLight", (-2.2, -2.0, height * 0.92), (0.0, 0.0, mid_z), 95.0, (0.82, 0.90, 1.0), 2.1)
    add_area_light("RimLight", (-0.8, 2.5, height * 1.35), (0.0, 0.0, mid_z), 195.0, (0.86, 0.93, 1.0), 1.3)


def configure_cycles_cpu(res_x: int = 768, res_y: int = 1024) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.transparent_max_bounces = 8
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

    head_idx = next((i for i, n in enumerate(bone_labels) if n == "head"), None)
    head_z = float(bone_heads[head_idx, 2]) + height * 0.012 if head_idx is not None else min_z + height * 0.89

    cam_data = bpy.data.cameras.new("PreviewCamera")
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
        cam_obj.rotation_euler = (look_target - cam_pos).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(preview_dir / f"{shot_name}.png")
        bpy.ops.render.render(write_still=True)


def _world_rot_to_bone_quat(
    arm_obj: bpy.types.Object,
    bone_name: str,
    rotations_world: list[tuple[Vector, float]],
) -> Quaternion:
    """Convert chained world-space (axis, angle_rad) rotations cleanly into pose-bone local Quaternion."""
    bone = arm_obj.data.bones.get(bone_name)
    if bone is None:
        return Quaternion((1.0, 0.0, 0.0, 0.0))
    m_inv = bone.matrix_local.to_3x3().inverted()
    q_total = Quaternion((1.0, 0.0, 0.0, 0.0))
    for w_axis, ang in rotations_world:
        if abs(ang) < 1e-6 or w_axis.length < 1e-6:
            continue
        loc_axis = (m_inv @ w_axis.normalized()).normalized()
        q_step = Quaternion(loc_axis, ang)
        q_total = q_step @ q_total
    return q_total


def add_character_animations(
    arm_obj: bpy.types.Object,
    facing: Vector,
) -> list[str]:
    """Create clean looping NLA tracks: idle, walk, talk, offer_key for glTF export."""
    arm_obj.animation_data_create()
    right_vec = Vector((0.0, 0.0, 1.0)).cross(facing).normalized()
    up_vec = Vector((0.0, 0.0, 1.0))
    # Pitch forward (bend torso/head forward toward facing) axis = right_vec? Let's verify:
    # For facing=(0,-1,0), up=(0,0,1): up x facing = (1,0,0) = right_vec.
    # Rotate +Z toward -Y by +theta around +X (right_vec): right_vec rotates head/torso forward!
    # For hanging limb (-Z) swinging forward toward -Y: axis = -right_vec.
    # For lowering left arm (+X -> -Z): +X x -Z = (1,0,0) x (0,0,-1) = +Y = -facing!
    fwd_pitch_torso = right_vec
    fwd_swing_limb = -right_vec
    lower_left_arm_axis = -facing

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Base relaxed Sato stoop + arms lowered neatly alongside hips from Anny A-pose
    base_stoop = {
        "spine01": [(fwd_pitch_torso, 0.025)],
        "spine02": [(fwd_pitch_torso, 0.028)],
        "spine03": [(fwd_pitch_torso, 0.025)],
        "neck01": [(fwd_pitch_torso, 0.035)],
        "head": [(fwd_pitch_torso, -0.045)],
    }

    def merge_dicts(*dicts: dict[str, list[tuple[Vector, float]]]) -> dict[str, list[tuple[Vector, float]]]:
        out: dict[str, list[tuple[Vector, float]]] = {}
        for d in dicts:
            for k, v in d.items():
                out[k] = out.get(k, []) + list(v)
        return out

    def write_clip(name: str, fps: int, frame_count: int, eval_pose_fn) -> None:
        bpy.context.scene.render.fps = fps
        act = bpy.data.actions.new(name=name)
        arm_obj.animation_data.action = act

        for f in range(0, frame_count + 1, 2):
            if f > frame_count:
                f = frame_count
            t_norm = f / float(frame_count)
            bpy.context.scene.frame_set(f)
            pelvis_dz, bone_rots = eval_pose_fn(t_norm)

            # Apply pelvis vertical displacement in world Z
            pb_pelvis = arm_obj.pose.bones.get("pelvis")
            if pb_pelvis is not None:
                m_inv = arm_obj.data.bones["pelvis"].matrix_local.to_3x3().inverted()
                pb_pelvis.location = m_inv @ Vector((0.0, 0.0, pelvis_dz))
                pb_pelvis.keyframe_insert(data_path="location", frame=f)

            for pb in arm_obj.pose.bones:
                rots = bone_rots.get(pb.name, [])
                pb.rotation_quaternion = _world_rot_to_bone_quat(arm_obj, pb.name, rots)
                pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

        # Ensure smooth loop interpolation on last keyframe matching frame 0
        if frame_count % 2 != 0:
            bpy.context.scene.frame_set(frame_count)
            pelvis_dz, bone_rots = eval_pose_fn(0.0)
            pb_pelvis = arm_obj.pose.bones.get("pelvis")
            if pb_pelvis is not None:
                m_inv = arm_obj.data.bones["pelvis"].matrix_local.to_3x3().inverted()
                pb_pelvis.location = m_inv @ Vector((0.0, 0.0, pelvis_dz))
                pb_pelvis.keyframe_insert(data_path="location", frame=frame_count)
            for pb in arm_obj.pose.bones:
                pb.rotation_quaternion = _world_rot_to_bone_quat(arm_obj, pb.name, bone_rots.get(pb.name, []))
                pb.keyframe_insert(data_path="rotation_quaternion", frame=frame_count)

        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, act)
        strip.name = name
        arm_obj.animation_data.action = None

    # 1. IDLE CLIP (4.0s @ 24fps = 96 frames)
    def eval_idle(u: float):
        ang = u * math.pi * 2.0
        breath = math.sin(ang)
        sway = math.sin(ang * 0.5)
        rots = merge_dicts(base_stoop, {
            "pelvis": [(lower_left_arm_axis, sway * 0.015)],
            "spine03": [(fwd_pitch_torso, breath * 0.015)],
            "clavicle.L": [(lower_left_arm_axis, -breath * 0.018)],
            "clavicle.R": [(lower_left_arm_axis, breath * 0.018)],
            "upperarm01.L": [(lower_left_arm_axis, 0.50), (fwd_swing_limb, 0.04 + breath * 0.012)],
            "upperarm01.R": [(lower_left_arm_axis, -0.50), (fwd_swing_limb, 0.04 + breath * 0.012)],
            "lowerarm01.L": [(fwd_swing_limb, 0.22)],
            "lowerarm01.R": [(fwd_swing_limb, 0.22)],
            "head": [(up_vec, math.sin(ang) * 0.03), (fwd_pitch_torso, breath * 0.01)],
        })
        return breath * 0.003, rots

    # 2. WALK CLIP (1.2s @ 24fps = 28 frames)
    def eval_walk(u: float):
        ang = u * math.pi * 2.0
        s = math.sin(ang)
        c = math.cos(ang)
        bob = abs(s) * 0.018 - 0.009
        knee_l = max(0.04, -c * 0.45 + 0.18)
        knee_r = max(0.04, c * 0.45 + 0.18)
        rots = merge_dicts(base_stoop, {
            "pelvis": [(up_vec, s * 0.06), (lower_left_arm_axis, c * 0.03)],
            "spine02": [(up_vec, -s * 0.05)],
            "upperleg01.L": [(fwd_swing_limb, s * 0.38)],
            "upperleg01.R": [(fwd_swing_limb, -s * 0.38)],
            "lowerleg01.L": [(fwd_pitch_torso, knee_l)],
            "lowerleg01.R": [(fwd_pitch_torso, knee_r)],
            "foot.L": [(fwd_swing_limb, -s * 0.14)],
            "foot.R": [(fwd_swing_limb, s * 0.14)],
            "upperarm01.L": [(lower_left_arm_axis, 0.50), (fwd_swing_limb, -s * 0.30)],
            "upperarm01.R": [(lower_left_arm_axis, -0.50), (fwd_swing_limb, s * 0.30)],
            "lowerarm01.L": [(fwd_swing_limb, 0.28 + max(0.0, -s) * 0.12)],
            "lowerarm01.R": [(fwd_swing_limb, 0.28 + max(0.0, s) * 0.12)],
        })
        return bob, rots

    # 3. TALK CLIP (2.4s @ 24fps = 56 frames)
    def eval_talk(u: float):
        ang = u * math.pi * 2.0
        g1 = math.sin(ang)
        g2 = math.sin(ang * 2.0)
        rots = merge_dicts(base_stoop, {
            "spine03": [(fwd_pitch_torso, g1 * 0.022)],
            "head": [(fwd_pitch_torso, g2 * 0.045), (up_vec, g1 * 0.055)],
            "upperarm01.L": [(lower_left_arm_axis, 0.50), (fwd_swing_limb, 0.08 + g1 * 0.04)],
            "lowerarm01.L": [(fwd_swing_limb, 0.28 + max(0.0, g1) * 0.15)],
            "upperarm01.R": [(lower_left_arm_axis, -0.46), (fwd_swing_limb, 0.24 + g1 * 0.10)],
            "lowerarm01.R": [(fwd_swing_limb, 0.62 + g2 * 0.16), (up_vec, -0.18)],
        })
        return g1 * 0.004, rots

    # 4. OFFER_KEY CLIP (3.0s @ 24fps = 72 frames)
    def eval_offer_key(u: float):
        ang = u * math.pi * 2.0
        breath = math.sin(ang)
        rots = merge_dicts(base_stoop, {
            "spine03": [(fwd_pitch_torso, breath * 0.015), (up_vec, 0.05)],
            "head": [(up_vec, -0.05), (fwd_pitch_torso, -0.02 + breath * 0.012)],
            "upperarm01.L": [(lower_left_arm_axis, 0.50), (fwd_swing_limb, 0.06)],
            "lowerarm01.L": [(fwd_swing_limb, 0.25)],
            "upperarm01.R": [(lower_left_arm_axis, -0.48), (fwd_swing_limb, 0.48 + breath * 0.02)],
            "lowerarm01.R": [(fwd_swing_limb, 0.85 + breath * 0.025), (up_vec, -0.18)],
            "wrist.R": [(lower_left_arm_axis, -0.35), (fwd_swing_limb, -0.12)],
        })
        return breath * 0.003, rots

    clip_names = ["idle", "walk", "talk", "offer_key"]
    write_clip("idle", 24, 96, eval_idle)
    write_clip("walk", 24, 28, eval_walk)
    write_clip("talk", 24, 56, eval_talk)
    write_clip("offer_key", 24, 72, eval_offer_key)

    # Reset pose bones cleanly to rest pose before studio render / glTF bind
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.scene.frame_set(0)
    return clip_names


def export_glb(
    arm_obj: bpy.types.Object,
    mesh_objs: list[bpy.types.Object],
    out_path: Path,
    with_animations: bool = False,
) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for m in mesh_objs:
        m.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    kwargs: dict[str, Any] = {
        "filepath": str(out_path),
        "export_format": "GLB",
        "use_selection": True,
        "export_yup": True,
        "export_skins": True,
        "export_apply": False,
        "export_animations": with_animations,
    }
    if with_animations:
        kwargs["export_animation_mode"] = "NLA_TRACKS"
        kwargs["export_optimize_animation_size"] = True
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError:
        kwargs.pop("export_animation_mode", None)
        kwargs.pop("export_optimize_animation_size", None)
        bpy.ops.export_scene.gltf(**kwargs)


def count_total_triangles(objs: list[bpy.types.Object]) -> int:
    total = 0
    for obj in objs:
        for p in obj.data.polygons:
            total += max(1, len(p.vertices) - 2)
    return total


def build_one(character: str, stage: str, out_dir: Path, preview_root: Path) -> None:
    spec_path = SPECS_DIR / f"{character}.json"
    if not spec_path.exists():
        raise FileNotFoundError(f"Character spec not found: {spec_path}")
    spec = json.loads(spec_path.read_text(encoding="utf-8"))

    data = build_anny_model_and_data(spec, stage=stage)
    verts = data["verts"]
    height = float(verts[:, 2].max() - verts[:, 2].min())
    facing = compute_facing_axis(data["bone_labels"], data["bone_heads"])

    clear_blender_scene()
    arm_obj, body_obj = create_armature_and_body(character, data)

    if stage in ("bare", "body"):
        body_obj.data.materials.append(
            make_pbr_material(f"{character}_ClayMat", (0.45, 0.36, 0.31, 1.0), roughness=0.68, specular=0.30)
        )
        mesh_objs = [body_obj]
    else:
        mesh_objs = build_sato_wardrobe_and_hair(
            character,
            arm_obj,
            body_obj,
            data,
            facing,
            preview_dir=preview_root / character,
        )
        if stage in ("textured", "final"):
            atlas_path = bake_reference_atlas_1024(
                character,
                spec,
                mesh_objs,
                data,
                facing,
                preview_dir=preview_root / character,
            )
            print(f"[{character} | stage={stage}] Baked 1024px atlas -> {atlas_path}")

    clip_names: list[str] = []
    if stage == "final":
        clip_names = add_character_animations(arm_obj, facing)

    tri_count = count_total_triangles(mesh_objs)
    print(
        f"[{character} | stage={stage}] parts={len(mesh_objs)} tris={tri_count} "
        f"bones={len(data['bone_labels'])} clips={clip_names} height={height:.3f}m"
    )

    out_glb = out_dir / f"{character}.glb"
    export_glb(arm_obj, mesh_objs, out_glb, with_animations=(stage == "final"))
    print(f"Exported GLB -> {out_glb} ({out_glb.stat().st_size} bytes)")

    # Mute NLA tracks before studio turnaround preview renders so rest pose stays clean
    if arm_obj.animation_data is not None:
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = True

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
        default="final",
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
