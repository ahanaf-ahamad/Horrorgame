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
import faulthandler
import json
import math
import sys
import traceback
from pathlib import Path
from typing import Any

faulthandler.enable()
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(line_buffering=True)

import bpy
import bmesh
from mathutils import Matrix, Quaternion, Vector
from mathutils.kdtree import KDTree
import cv2
import numpy as np
import torch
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
    """Create a 256x256 alpha-tapered layered hair strand card texture with natural curved locks."""
    w, h = 256, 256
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    rng = np.random.default_rng(42)

    r0, g0, b0 = float(base_rgb[0]), float(base_rgb[1]), float(base_rgb[2])
    # Solid soft under-wash so overlapping cards never look like sparse barcode strips
    for y in range(h):
        vt = y / max(1.0, float(h - 1))
        root_sh = 0.72 + 0.28 * min(1.0, vt / 0.28)
        alpha_b = int(235 * (1.0 - max(0.0, (vt - 0.58) / 0.42) ** 1.3))
        cr = max(0, min(255, int(r0 * root_sh * 0.90)))
        cg = max(0, min(255, int(g0 * root_sh * 0.90)))
        cb = max(0, min(255, int(b0 * root_sh * 0.90)))
        draw.line([(16, y), (w - 16, y)], fill=(cr, cg, cb, alpha_b), width=1)

    for _ in range(260):
        x_start = float(rng.uniform(8, w - 8))
        sway1 = float(rng.uniform(-10.0, 10.0))
        sway2 = sway1 + float(rng.uniform(-10.0, 10.0))
        shade = float(rng.uniform(0.68, 1.34))
        cr = max(0, min(255, int(r0 * shade)))
        cg = max(0, min(255, int(g0 * shade)))
        cb = max(0, min(255, int(b0 * shade)))
        thick = int(rng.integers(3, 8))
        tip_y = float(rng.uniform(h * 0.65, h - 2))
        pts = [
            (x_start, 0.0),
            (x_start + sway1 * 0.55, tip_y * 0.35),
            (x_start + sway1, tip_y * 0.68),
            (x_start + sway2, tip_y),
        ]
        draw.line(pts, fill=(cr, cg, cb, 255), width=thick)

    arr = np.array(img, dtype=np.float32)
    yy = np.linspace(0.0, 1.0, h)[:, None]
    xx = np.linspace(0.0, 1.0, w)[None, :]
    side_fade = np.clip(1.0 - np.abs(xx - 0.5) * 2.04, 0.0, 1.0) ** 0.45
    root_fade = np.clip(yy / 0.06, 0.0, 1.0)
    tip_fade = np.clip((1.0 - yy) / 0.28, 0.0, 1.0) ** 0.85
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


def _clean_manifold_bmesh(bm: bmesh.types.BMesh, merge_dist: float = 0.0005) -> None:
    """Merge duplicate verts, drop loose geometry, and orient face normals outward."""
    if len(bm.verts) > 0 and merge_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=merge_dist)
    orphan_v = [v for v in bm.verts if not v.link_faces]
    if orphan_v:
        bmesh.ops.delete(bm, geom=orphan_v, context="VERTS")
    if len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()


def _cap_boundary_loops(bm: bmesh.types.BMesh, mat_index: int = 0) -> int:
    """Close every connected boundary-edge loop with a clean centroid triangle fan."""
    bm.edges.ensure_lookup_table()
    boundary_edges = {e for e in bm.edges if len(e.link_faces) == 1}
    if not boundary_edges:
        return 0

    loops_capped = 0
    visited_edges: set[bmesh.types.BMEdge] = set()
    for start_e in list(boundary_edges):
        if start_e in visited_edges:
            continue
        # Walk connected boundary edges as a component
        comp_edges: list[bmesh.types.BMEdge] = []
        comp_verts: set[bmesh.types.BMVert] = set()
        stack = [start_e]
        while stack:
            cur = stack.pop()
            if cur in visited_edges:
                continue
            visited_edges.add(cur)
            comp_edges.append(cur)
            for v in cur.verts:
                comp_verts.add(v)
                for ne in v.link_edges:
                    if ne in boundary_edges and ne not in visited_edges:
                        stack.append(ne)
        if len(comp_verts) < 3 or len(comp_edges) < 3:
            continue

        # Build ordered vertex cycle around the loop when simple (fallback to centroid fan per edge)
        center = sum((v.co for v in comp_verts), Vector((0.0, 0.0, 0.0))) / float(len(comp_verts))
        cv = bm.verts.new(center)
        created_any = False
        for e in comp_edges:
            v0, v1 = e.verts[0], e.verts[1]
            # Orient cap triangle opposite to the existing adjacent face edge direction
            lf = e.link_faces[0]
            flip = False
            for lp in lf.loops:
                if lp.edge == e:
                    flip = (lp.vert == v0)
                    break
            tri_vs = [v1, v0, cv] if flip else [v0, v1, cv]
            try:
                f_new = bm.faces.new(tri_vs)
                f_new.material_index = mat_index
                f_new.smooth = False
                created_any = True
            except ValueError:
                pass
        if created_any:
            loops_capped += 1

    # Residual pass for tiny 2-8 edge slits that a centroid fan skipped
    bm.edges.ensure_lookup_table()
    rem_edges = [e for e in bm.edges if len(e.link_faces) == 1]
    if rem_edges:
        try:
            bmesh.ops.holes_fill(bm, edges=rem_edges, sides=8)
        except Exception:
            pass

    # Merge strictly boundary-to-boundary duplicate/near-coincident vertices (closes hairline slits without touching interior)
    bm.edges.ensure_lookup_table()
    rem_edges = [e for e in bm.edges if len(e.link_faces) == 1]
    if rem_edges:
        b_verts = list({v for e in rem_edges for v in e.verts})
        if len(b_verts) >= 2:
            bmesh.ops.remove_doubles(bm, verts=b_verts, dist=0.0012)
        bm.edges.ensure_lookup_table()
        rem_edges = [e for e in bm.edges if len(e.link_faces) == 1]

    # Bridge any remaining parallel hairline edge pairs (e.g. 0.3mm-apart lips/seams)
    if len(rem_edges) >= 2:
        used_e: set[bmesh.types.BMEdge] = set()
        for idx_a, ea in enumerate(rem_edges):
            if ea in used_e or not ea.is_valid or len(ea.link_faces) != 1:
                continue
            mid_a = (ea.verts[0].co + ea.verts[1].co) * 0.5
            len_a = (ea.verts[0].co - ea.verts[1].co).length
            best_eb = None
            best_d = 0.005
            for eb in rem_edges[idx_a + 1:]:
                if eb in used_e or not eb.is_valid or len(eb.link_faces) != 1:
                    continue
                mid_b = (eb.verts[0].co + eb.verts[1].co) * 0.5
                d_m = (mid_a - mid_b).length
                if d_m < best_d:
                    len_b = (eb.verts[0].co - eb.verts[1].co).length
                    if max(len_a, len_b) > 0 and abs(len_a - len_b) <= 0.35 * max(len_a, len_b):
                        best_d = d_m
                        best_eb = eb
            if best_eb is not None:
                a0, a1 = ea.verts[0], ea.verts[1]
                b0, b1 = best_eb.verts[0], best_eb.verts[1]
                if (a0.co - b1.co).length + (a1.co - b0.co).length < (a0.co - b0.co).length + (a1.co - b1.co).length:
                    b0, b1 = b1, b0
                quad_vs = []
                for vv in (a0, a1, b1, b0):
                    if vv not in quad_vs:
                        quad_vs.append(vv)
                if len(quad_vs) >= 3:
                    try:
                        f_slit = bm.faces.new(quad_vs)
                        f_slit.material_index = mat_index
                        f_slit.smooth = False
                        used_e.add(ea)
                        used_e.add(best_eb)
                    except ValueError:
                        pass

    if len(bm.faces) > 0:
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.normal_update()
    return loops_capped


def _count_open_edges(
    obj: bpy.types.Object,
    z_min: float | None = None,
    z_max: float | None = None,
    max_abs_x: float | None = None,
) -> int:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.edges.ensure_lookup_table()
    mw = obj.matrix_world
    cnt = 0
    for e in bm.edges:
        if len(e.link_faces) == 1:
            mid = mw @ ((e.verts[0].co + e.verts[1].co) * 0.5)
            if z_min is not None and mid.z < z_min:
                continue
            if z_max is not None and mid.z > z_max:
                continue
            if max_abs_x is not None and abs(mid.x) > max_abs_x:
                continue
            cnt += 1
    bm.free()
    return cnt


def _assert_no_open_edges(
    obj: bpy.types.Object,
    label: str,
    z_min: float | None = None,
    z_max: float | None = None,
    max_abs_x: float | None = None,
) -> None:
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.edges.ensure_lookup_table()
    mw = obj.matrix_world
    bad_coords: list[str] = []
    cnt = 0
    for e in bm.edges:
        if len(e.link_faces) == 1:
            p0 = mw @ e.verts[0].co
            p1 = mw @ e.verts[1].co
            mid = (p0 + p1) * 0.5
            if z_min is not None and mid.z < z_min:
                continue
            if z_max is not None and mid.z > z_max:
                continue
            if max_abs_x is not None and abs(mid.x) > max_abs_x:
                continue
            cnt += 1
            if len(bad_coords) < 10:
                bad_coords.append(f"({mid.x:.4f},{mid.y:.4f},{mid.z:.4f} len={(p1 - p0).length:.5f})")
    bm.free()
    if cnt > 0:
        raise RuntimeError(
            f"Build failed geometry gate: {label} has {cnt} open boundary edge(s) "
            f"(z=[{z_min}, {z_max}], max_abs_x={max_abs_x}) samples={bad_coords}"
        )


def _decimate_non_protected(
    obj: bpy.types.Object,
    target_ratio: float,
    protected_vidxs: set[int] | None = None,
    preserve_uv_seam: bool = True,
) -> None:
    """Decimate strictly unprotected vertices (invert=False, factor=1.0) so face/neck/fingertips stay untouched."""
    ratio = max(0.05, min(1.0, float(target_ratio)))
    if ratio >= 0.99 or len(obj.data.vertices) < 12:
        return

    vg_name = "_DecAllow"
    if vg_name in obj.vertex_groups:
        obj.vertex_groups.remove(obj.vertex_groups[vg_name])

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    dec = obj.modifiers.new(name="DecimateSafe", type="DECIMATE")
    dec.decimate_type = "COLLAPSE"
    dec.ratio = ratio
    dec.use_collapse_triangulate = True
    if preserve_uv_seam:
        dec.delimit = {"MATERIAL", "UV"}

    if protected_vidxs is not None:
        allow_idxs = [i for i in range(len(obj.data.vertices)) if i not in protected_vidxs]
        if not allow_idxs:
            obj.modifiers.remove(dec)
            return
        vg = obj.vertex_groups.new(name=vg_name)
        vg.add(allow_idxs, 1.0, "REPLACE")
        dec.vertex_group = vg_name
        dec.invert_vertex_group = False
        dec.vertex_group_factor = 1.0

    # Move above Armature modifier so Blender applies collapse on clean rest geometry
    if len(obj.modifiers) > 1:
        bpy.ops.object.modifier_move_to_index(modifier=dec.name, index=0)

    bpy.ops.object.modifier_apply(modifier=dec.name)
    if vg_name in obj.vertex_groups:
        obj.vertex_groups.remove(obj.vertex_groups[vg_name])

    # Merge strictly coincident verts only (avoid collapsing thin cap triangles into slits!)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    _clean_manifold_bmesh(bm, merge_dist=0.00005)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def _extract_closed_garment(
    name: str,
    src_obj: bpy.types.Object,
    face_mask: np.ndarray,
    offset_m: float | Any,
    mat: bpy.types.Material,
    smooth_iters: int = 3,
    cap_holes: bool = True,
) -> bpy.types.Object:
    """Single-skin watertight garment shell: smooth FIRST on a reference copy, then push strictly outward so smoothing NEVER shrinks inward."""
    bm = bmesh.new()
    bm.from_mesh(src_obj.data)
    bm.faces.ensure_lookup_table()
    bm.verts.ensure_lookup_table()

    faces_to_del = [bm.faces[i] for i, keep in enumerate(face_mask) if not keep]
    bmesh.ops.delete(bm, geom=faces_to_del, context="FACES")
    orphan_verts = [v for v in bm.verts if not v.link_faces]
    if orphan_verts:
        bmesh.ops.delete(bm, geom=orphan_verts, context="VERTS")

    # Build KDTree of the original un-smoothed selected shell so smoothing never collapses belly/chest/hips inward
    orig_pts = [v.co.copy() for v in bm.verts]
    bm.normal_update()
    kd_src = KDTree(len(orig_pts))
    for i, co in enumerate(orig_pts):
        kd_src.insert(co, i)
    kd_src.balance()

    if smooth_iters > 0 and len(bm.verts) > 0:
        bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.40, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        for _ in range(smooth_iters - 1):
            bmesh.ops.smooth_vert(bm, verts=list(bm.verts), factor=0.30, use_axis_x=True, use_axis_y=True, use_axis_z=True)

    # Guarantee every smoothed vertex stays >= desired outward offset from the original body surface
    bm.normal_update()
    for v in bm.verts:
        off = float(offset_m(v.co)) if callable(offset_m) else float(offset_m)
        s_co, _s_idx, _s_dist = kd_src.find(v.co)
        n = v.normal.normalized() if v.normal.length > 1e-6 else Vector((0.0, 0.0, 1.0))
        cur_proj = (v.co - s_co).dot(n)
        if cur_proj < off:
            v.co += n * (off - cur_proj)

    _clean_manifold_bmesh(bm, merge_dist=0.0004)
    if cap_holes:
        _cap_boundary_loops(bm, mat_index=0)

    new_mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(new_mesh)
    bm.free()
    for p in new_mesh.polygons:
        p.use_smooth = True
    new_mesh.materials.append(mat)

    obj = bpy.data.objects.new(name, new_mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _build_rounded_slipper_bmesh(
    bm_out: bmesh.types.BMesh,
    foot_pts: np.ndarray,
    facing: Vector,
    mat_index: int = 0,
) -> None:
    """Model a smooth closed rounded Japanese house slipper from a foot bounding box (zero toes!)."""
    fwd = Vector((facing.x, facing.y, 0.0)).normalized()
    up = Vector((0.0, 0.0, 1.0))
    right = up.cross(fwd).normalized()

    p_mean = foot_pts.mean(axis=0)
    origin = Vector((float(p_mean[0]), float(p_mean[1]), 0.0))
    rel = foot_pts - np.array([origin.x, origin.y, 0.0], dtype=np.float32)[None, :]
    r_arr = rel @ np.array([right.x, right.y, right.z], dtype=np.float32)
    f_arr = rel @ np.array([fwd.x, fwd.y, fwd.z], dtype=np.float32)

    r_min, r_max = float(r_arr.min()) - 0.011, float(r_arr.max()) + 0.011
    f_min, f_max = float(f_arr.min()) - 0.012, float(f_arr.max()) + 0.018
    r_mid = 0.5 * (r_min + r_max)
    half_w = max(0.048, 0.5 * (r_max - r_min))
    f_len = max(0.245, f_max - f_min)

    # Longitudinal stations (t=0 heel back .. t=1 rounded toe tip)
    n_u = 10
    n_arc = 10  # semi-ring around cross-section (flat sole + rounded dome upper)

    def station_profile(t: float) -> tuple[float, float, float, float]:
        # Smooth anatomical house-slipper outline (slightly wider rounded toe box, snug heel)
        f_pos = f_min + t * f_len
        if t < 0.12:
            w_scale = math.sin((t / 0.12) * (math.pi * 0.5)) * 0.84 + 0.04
        elif t > 0.78:
            u_t = (t - 0.78) / 0.22
            w_scale = math.sqrt(max(0.02, 1.0 - u_t * u_t)) * 1.06
        else:
            w_scale = 0.84 + 0.22 * math.sin(((t - 0.12) / 0.66) * math.pi * 0.72)

        sole_h = 0.014 + (0.004 if t < 0.30 else 0.0)
        # Closed rounded vamp over front 68%, low heel rim over rear 32%
        if t >= 0.32:
            vt = (t - 0.32) / 0.68
            top_h = sole_h + 0.044 * math.sin(max(0.0, min(1.0, vt)) * math.pi * 0.82) ** 0.75 + 0.010 * (1.0 - vt)
            if t > 0.85:
                ut = (t - 0.85) / 0.15
                top_h = sole_h + (top_h - sole_h) * math.sqrt(max(0.04, 1.0 - ut * ut))
        else:
            top_h = sole_h + 0.020 * (1.0 - 0.25 * (t / 0.32))
        return f_pos, half_w * w_scale, sole_h, top_h

    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(n_u):
        t = 0.02 + (i / (n_u - 1)) * 0.96
        f_pos, hw, sole_h, top_h = station_profile(t)
        ring_v: list[bmesh.types.BMVert] = []
        # Bottom left -> bottom right (flat grounded sole at z=0.0)
        ring_v.append(bm_out.verts.new(origin + fwd * f_pos + right * (r_mid - hw * 0.92)))
        ring_v.append(bm_out.verts.new(origin + fwd * f_pos + right * (r_mid + hw * 0.92)))
        # Upper rounded arch right -> left
        for j in range(n_arc + 1):
            ang = (j / n_arc) * math.pi
            rx = math.cos(ang) * hw
            tz = math.sin(ang)
            z_cur = sole_h + (top_h - sole_h) * (tz ** 0.78)
            ring_v.append(bm_out.verts.new(origin + fwd * f_pos + right * (r_mid + rx) + up * z_cur))
        rings.append(ring_v)

    n_ring = len(rings[0])
    for i in range(n_u - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(n_ring):
            nk = (k + 1) % n_ring
            f = bm_out.faces.new([r0[k], r0[nk], r1[nk], r1[k]])
            f.material_index = mat_index
            f.smooth = True

    # Cap heel end & rounded toe tip cleanly for a watertight closed slipper
    for end_ring, flip in ((rings[0], True), (rings[-1], False)):
        c_pos = sum((v.co for v in end_ring), Vector((0.0, 0.0, 0.0))) / float(len(end_ring))
        cv = bm_out.verts.new(c_pos)
        for k in range(n_ring):
            nk = (k + 1) % n_ring
            tri = [end_ring[nk], end_ring[k], cv] if flip else [end_ring[k], end_ring[nk], cv]
            try:
                fc = bm_out.faces.new(tri)
                fc.material_index = mat_index
                fc.smooth = True
            except ValueError:
                pass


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
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        sol = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
        sol.thickness = solidify_m
        sol.offset = 0.0 if not rim_only else -1.0
        sol.use_rim = True
        if hasattr(sol, "use_rim_only"):
            sol.use_rim_only = rim_only
        bpy.ops.object.modifier_apply(modifier=sol.name)

    return obj


def _build_bmesh_object(obj_name: str, bm_src: bmesh.types.BMesh, mats: list[bpy.types.Material]) -> bpy.types.Object:
    _clean_manifold_bmesh(bm_src, merge_dist=0.0002)
    mesh_new = bpy.data.meshes.new(f"{obj_name}_Mesh")
    bm_src.to_mesh(mesh_new)
    bm_src.free()
    for m_item in mats:
        mesh_new.materials.append(m_item)
    for p in mesh_new.polygons:
        p.use_smooth = True
    new_obj = bpy.data.objects.new(obj_name, mesh_new)
    bpy.context.scene.collection.objects.link(new_obj)
    return new_obj


def build_sato_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Step 1 Geometry: watertight layered clothes (strict 5-10mm separation), shrinkwrapped real collar,
    sculpted cardigan placket + 5 buttons + ribbed hem/cuffs + V-neck bands, rounded closed slippers,
    hidden feet/torso, strictly protected face/neck/fingertip decimation (~8,000 tris total)."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    fwd_dir = Vector((facing.x, facing.y, 0.0)).normalized()
    up_dir = Vector((0.0, 0.0, 1.0))
    right_dir = up_dir.cross(fwd_dir).normalized()

    neck_base_z = bhead("neck01").z
    neck_z = bhead("neck02").z
    shoulder_z = bhead("clavicle.L").z
    chest_z = bhead("spine04").z
    waist_z = bhead("spine02").z
    hip_hem_z = waist_z - 0.135
    ankle_z = max(bhead("foot.L").z, bhead("foot.R").z) + 0.014
    wrist_l = bhead("wrist.L")
    wrist_r = bhead("wrist.R")
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    spine_center = bhead("spine03")

    # Dominant bone classification for sharp garment boundaries
    is_arm_vert = np.zeros(len(verts), dtype=bool)
    is_finger_vert = np.zeros(len(verts), dtype=bool)
    arm_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    finger_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("finger", "thumb", "metacarpal"))
    }
    for vi in range(len(verts)):
        top_bi = int(data["v_bone_idx"][vi, 0])
        if top_bi in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35:
            is_arm_vert[vi] = True
        if top_bi in finger_bones and float(data["v_bone_w"][vi, 0]) > 0.25:
            is_finger_vert[vi] = True

    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_eye_visible = masks["eye_front.L"] | masks["eye_front.R"]
    f_hidden_head = masks["eye_back.L"] | masks["eye_back.R"] | masks["eye_cavity.L"] | masks["eye_cavity.R"] | masks["mouth_cavity"]
    f_head_eyes = masks["head"] | f_eye_visible
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)

    # Extract temporary neck-skin mesh target BEFORE deleting torso so collar shrinkwraps & weight-transfers accurately
    f_neck_target = (
        (f_cent[:, 2] >= neck_base_z - 0.025)
        & (f_cent[:, 2] <= neck_z + 0.055)
        & (~f_arm)
        & (~f_hidden_head)
    )
    neck_pts = verts[np.unique(faces[f_neck_target])]
    neck_mid_pts = neck_pts[(neck_pts[:, 2] >= neck_base_z) & (neck_pts[:, 2] <= neck_base_z + 0.036)]
    if len(neck_mid_pts) < 8:
        neck_mid_pts = neck_pts
    neck_c_xy = neck_mid_pts[:, :2].mean(axis=0)
    col_cx, col_cy = float(neck_c_xy[0]), float(neck_c_xy[1])
    rel_neck_xy = neck_mid_pts[:, :2] - neck_c_xy[None, :]
    nr_right = float(np.percentile(np.abs(rel_neck_xy @ np.array([right_dir.x, right_dir.y])), 92))
    nr_fwd = float(np.percentile(np.abs(rel_neck_xy @ np.array([fwd_dir.x, fwd_dir.y])), 92))
    nr_right = max(0.044, min(0.068, nr_right))
    nr_fwd = max(0.044, min(0.068, nr_fwd))

    neck_target_obj = _extract_closed_garment(
        f"{name}_NeckTargetTemp", body_obj, f_neck_target, 0.001, make_pbr_material("_TmpNeck", (0.5, 0.5, 0.5, 1.0)), smooth_iters=1, cap_holes=False
    )

    # Materials matching Sato turnaround palette cleanly before atlas bake
    mat_skin = make_pbr_material(f"{name}_SkinClay", (0.64, 0.49, 0.40, 1.0), roughness=0.62)
    mat_eye_sclera = make_pbr_material(f"{name}_EyeSclera", (0.88, 0.87, 0.85, 1.0), roughness=0.14, specular=0.65)
    mat_shirt = make_pbr_material(f"{name}_ShirtMat", (0.37, 0.35, 0.27, 1.0), roughness=0.84)
    mat_cardigan = make_pbr_material(f"{name}_CardiganMat", (0.49, 0.44, 0.34, 1.0), roughness=0.92)
    mat_cardigan_trim = make_pbr_material(f"{name}_CardiganTrim", (0.36, 0.31, 0.23, 1.0), roughness=0.94)
    mat_button = make_pbr_material(f"{name}_ButtonMat", (0.09, 0.07, 0.05, 1.0), roughness=0.35)
    mat_trousers = make_pbr_material(f"{name}_TrouserMat", (0.18, 0.14, 0.11, 1.0), roughness=0.82)
    mat_sock = make_pbr_material(f"{name}_SockMat", (0.58, 0.54, 0.44, 1.0), roughness=0.90)
    mat_slipper = make_pbr_material(f"{name}_SlipperMat", (0.24, 0.15, 0.10, 1.0), roughness=0.72)
    mat_metal = make_pbr_material(f"{name}_GlassMetal", (0.55, 0.58, 0.62, 1.0), roughness=0.22, metallic=0.90)
    mat_lens = make_pbr_material(f"{name}_GlassLens", (0.80, 0.86, 0.92, 0.10), roughness=0.04, specular=0.75)
    if "Alpha" in mat_lens.node_tree.nodes.get("Principled BSDF").inputs:
        mat_lens.node_tree.nodes.get("Principled BSDF").inputs["Alpha"].default_value = 0.10
    if hasattr(mat_lens, "blend_method"):
        mat_lens.blend_method = "BLEND"
    mat_lens.use_backface_culling = False

    # Assign skin + sclera materials to body faces
    body_obj.data.materials.clear()
    body_obj.data.materials.append(mat_skin)
    body_obj.data.materials.append(mat_eye_sclera)
    for fi, poly in enumerate(body_obj.data.polygons):
        poly.material_index = 1 if (fi < len(f_eye_visible) and f_eye_visible[fi]) else 0

    created_objs: list[bpy.types.Object] = []

    # --- 1. CLOSED OLIVE-BEIGE DRESS SHIRT (offset +6mm outside skin) + SHRINKWRAPPED REAL COLLAR ---
    f_shirt = (
        (f_cent[:, 2] >= waist_z - 0.06)
        & (f_cent[:, 2] <= neck_base_z + 0.025)
        & (~f_arm)
        & (~f_head_eyes)
        & (~f_hidden_head)
    )
    shirt_obj = _extract_closed_garment(
        f"{name}_Shirt", body_obj, f_shirt, 0.006, mat_shirt, smooth_iters=2, cap_holes=True
    )
    _decimate_non_protected(shirt_obj, 0.24)

    # Real two-piece folded shirt collar anchored to actual neck centroid, shrinkwrapped onto neck_target_obj
    bm_c = bmesh.new()
    segs = 22
    col_z_base = neck_base_z - 0.006
    col_z_top = neck_base_z + 0.030
    stand_bot, stand_top, fold_bot = [], [], []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        ca, sa = math.cos(ang), math.sin(ang)
        dir_h = (right_dir * ca + fwd_dir * sa).normalized()
        fdot = dir_h.dot(fwd_dir)
        # Drop slightly at front collarbone V-notch; stay snug around back & sides of neck
        drop_front = 0.020 * max(0.0, fdot) ** 1.7
        rx_in = nr_right + 0.003
        ry_in = nr_fwd + 0.003
        off_xy = right_dir * (ca * rx_in) + fwd_dir * (sa * ry_in)
        p_sb = Vector((col_cx, col_cy, col_z_base - drop_front * 0.5)) + off_xy
        p_st = Vector((col_cx, col_cy, col_z_top - drop_front)) + off_xy
        # Folded turnover leaf hugs closely downward & outward (only +8..11mm out, NEVER a backward shelf!)
        flare_r = 0.0085 + 0.0035 * max(0.0, fdot)
        off_out = right_dir * (ca * (rx_in + flare_r)) + fwd_dir * (sa * (ry_in + flare_r))
        p_fb = Vector((col_cx, col_cy, p_st.z - (0.026 + 0.009 * max(0.0, fdot)))) + off_out
        stand_bot.append(bm_c.verts.new(p_sb))
        stand_top.append(bm_c.verts.new(p_st))
        fold_bot.append(bm_c.verts.new(p_fb))

    kept_mask = []
    for i in range(segs):
        j = (i + 1) % segs
        mid_h = (stand_top[i].co + stand_top[j].co) * 0.5 - Vector((col_cx, col_cy, col_z_top))
        mid_h.z = 0.0
        if mid_h.length > 1e-4 and mid_h.normalized().dot(fwd_dir) > 0.78:
            kept_mask.append(False)
            continue
        kept_mask.append(True)
        bm_c.faces.new([stand_bot[i], stand_bot[j], stand_top[j], stand_top[i]])
        bm_c.faces.new([stand_top[i], stand_top[j], fold_bot[j], fold_bot[i]])
        bm_c.faces.new([fold_bot[i], fold_bot[j], stand_bot[j], stand_bot[i]])

    # Cap both front V-opening ends so collar is a watertight closed solid
    for i in range(segs):
        prev_k = kept_mask[(i - 1) % segs]
        cur_k = kept_mask[i]
        if cur_k and not prev_k:
            bm_c.faces.new([stand_bot[i], fold_bot[i], stand_top[i]])
        elif prev_k and not cur_k:
            bm_c.faces.new([stand_bot[i], stand_top[i], fold_bot[i]])

    # Drop any unused front-notch vertices cleanly
    orphan_c = [v for v in bm_c.verts if not v.link_faces]
    if orphan_c:
        bmesh.ops.delete(bm_c, geom=orphan_c, context="VERTS")

    collar_obj = _build_bmesh_object(f"{name}_ShirtCollar", bm_c, [mat_shirt])

    # Shrinkwrap ONLY inner stand-band ring strictly onto neck skin so collar hugs neck cleanly from all angles
    vg_stand = collar_obj.vertex_groups.new(name="CollarStand")
    stand_idxs = [v.index for v in collar_obj.data.vertices if v.co.z <= col_z_top + 0.002 and (Vector((v.co.x - col_cx, v.co.y - col_cy, 0.0)).length <= max(nr_right, nr_fwd) + 0.006)]
    if stand_idxs:
        vg_stand.add(stand_idxs, 1.0, "REPLACE")
        sw = collar_obj.modifiers.new(name="ShrinkwrapNeck", type="SHRINKWRAP")
        sw.target = neck_target_obj
        sw.wrap_method = "NEAREST_SURFACEPOINT"
        sw.wrap_mode = "OUTSIDE_SURFACE"
        sw.offset = 0.0045
        sw.vertex_group = "CollarStand"
        bpy.ops.object.select_all(action="DESELECT")
        collar_obj.select_set(True)
        bpy.context.view_layer.objects.active = collar_obj
        bpy.ops.object.modifier_apply(modifier=sw.name)
        if "CollarStand" in collar_obj.vertex_groups:
            collar_obj.vertex_groups.remove(collar_obj.vertex_groups["CollarStand"])

    # Weight-transfer collar directly from the neck skin vertices before deleting temp target
    transfer_weights_kdtree(collar_obj, arm_obj, kd, data)
    bpy.data.objects.remove(neck_target_obj, do_unlink=True)

    # Join collar into shirt cleanly (both share mat_shirt index 0)
    bpy.ops.object.select_all(action="DESELECT")
    shirt_obj.select_set(True)
    collar_obj.select_set(True)
    bpy.context.view_layer.objects.active = shirt_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(shirt_obj, arm_obj, kd, data)
    created_objs.append(shirt_obj)

    # --- 2. CLOSED STRAIGHT-LEG TROUSERS (offset +12mm at waist -> 6mm outside shirt!) ---
    f_trouser = (
        (f_cent[:, 2] <= waist_z + 0.032)
        & (f_cent[:, 2] >= ankle_z - 0.020)
        & (~f_foot)
        & (~f_arm)
        & (~f_hand)
    )

    def trouser_offset(co: Vector) -> float:
        t_leg = max(0.0, min(1.0, (waist_z - co.z) / max(0.25, waist_z - ankle_z)))
        return 0.012 + t_leg * 0.013

    trouser_obj = _extract_closed_garment(
        f"{name}_Trousers", body_obj, f_trouser, trouser_offset, mat_trousers, smooth_iters=3, cap_holes=True
    )
    _decimate_non_protected(trouser_obj, 0.22)
    transfer_weights_kdtree(trouser_obj, arm_obj, kd, data)
    created_objs.append(trouser_obj)

    # --- 3. CLOSED OATMEAL V-NECK CARDIGAN (+21mm torso -> 9mm outside trousers, ZERO stomach hole/melting!) ---
    v_apex_z = chest_z - 0.055
    v_top_z = neck_base_z + 0.014
    front_dir_2d = np.array([fwd_dir.x, fwd_dir.y], dtype=np.float32)

    in_cardigan = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if f_head_eyes[fi] or f_hidden_head[fi] or f_hand[fi] or f_foot[fi]:
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        if f_arm[fi]:
            d_wl = (Vector((cx, cy, cz)) - wrist_l).length
            d_wr = (Vector((cx, cy, cz)) - wrist_r).length
            if d_wl > 0.016 and d_wr > 0.016:
                in_cardigan[fi] = True
            continue
        if hip_hem_z <= cz <= v_top_z:
            rel_xy = np.array([cx - spine_center.x, cy - spine_center.y], dtype=np.float32)
            fwd_d = float(np.dot(rel_xy, front_dir_2d))
            if fwd_d > 0.042 and cz > v_apex_z:
                t_v = (cz - v_apex_z) / max(0.05, v_top_z - v_apex_z)
                v_half_w = 0.012 + t_v * 0.068
                if abs((Vector((cx - spine_center.x, cy - spine_center.y, 0.0))).dot(right_dir)) < v_half_w:
                    continue
            in_cardigan[fi] = True

    def cardigan_offset(co: Vector) -> float:
        d_arm_l = (co - wrist_l).length
        d_arm_r = (co - wrist_r).length
        if min(d_arm_l, d_arm_r) < 0.34 and abs((co - spine_center).dot(right_dir)) > 0.165:
            return 0.012
        # Strict +21mm clearance across belly/hips so shirt (+6mm) and trousers (+12mm) NEVER poke through!
        return 0.021 if co.z < shoulder_z + 0.02 else 0.017

    card_obj = _extract_closed_garment(
        f"{name}_Cardigan", body_obj, in_cardigan, cardigan_offset, mat_cardigan, smooth_iters=3, cap_holes=True
    )
    # Append trim (slot 1) and button (slot 2) materials upfront before decimation/joining
    card_obj.data.materials.append(mat_cardigan_trim)
    card_obj.data.materials.append(mat_button)
    _decimate_non_protected(card_obj, 0.22)

    # Helper KD-tree over the final decimated cardigan outer surface so all sculpted details sit proud (+4..5mm)
    kd_card = KDTree(len(card_obj.data.vertices))
    for i, v in enumerate(card_obj.data.vertices):
        kd_card.insert(v.co, i)
    kd_card.balance()

    def snap_card_front(lat_x: float, z_val: float) -> Vector:
        probe = spine_center + right_dir * lat_x + fwd_dir * 0.42
        probe.z = float(z_val)
        co, _idx, _d = kd_card.find(probe)
        return co

    def add_strip_quads(bm_tgt: bmesh.types.BMesh, pts_center: list[Vector], half_w: float, thick: float, side_axis: Vector, out_axis: Vector) -> None:
        rings_s = []
        for p in pts_center:
            p0 = p - side_axis * half_w
            p1 = p + side_axis * half_w
            p2 = p1 + out_axis * thick
            p3 = p0 + out_axis * thick
            rings_s.append([bm_tgt.verts.new(p0), bm_tgt.verts.new(p1), bm_tgt.verts.new(p2), bm_tgt.verts.new(p3)])
        for i in range(len(rings_s) - 1):
            r0, r1 = rings_s[i], rings_s[i + 1]
            for k in range(4):
                nk = (k + 1) % 4
                bm_tgt.faces.new([r0[k], r0[nk], r1[nk], r1[k]])
        bm_tgt.faces.new([rings_s[0][3], rings_s[0][2], rings_s[0][1], rings_s[0][0]])
        bm_tgt.faces.new([rings_s[-1][0], rings_s[-1][1], rings_s[-1][2], rings_s[-1][3]])

    # Sculpted real vertical button placket + left/right V-neck collar bands + 2 welt pockets
    bm_trim = bmesh.new()
    placket_pts = [snap_card_front(0.0, float(z)) + fwd_dir * 0.0015 for z in np.linspace(hip_hem_z + 0.004, v_apex_z + 0.004, 7)]
    add_strip_quads(bm_trim, placket_pts, half_w=0.015, thick=0.007, side_axis=right_dir, out_axis=fwd_dir)

    for sgn in (-1.0, 1.0):
        v_pts = []
        for t in np.linspace(0.0, 1.0, 6):
            zv = v_apex_z + t * (v_top_z - v_apex_z)
            lx = sgn * (0.010 + t * 0.068)
            v_pts.append(snap_card_front(lx, float(zv)) + fwd_dir * 0.0015)
        add_strip_quads(bm_trim, v_pts, half_w=0.012, thick=0.0065, side_axis=right_dir, out_axis=fwd_dir)

    # 2 proud welt pockets on lower front cardigan hips
    pocket_z = hip_hem_z + 0.095
    for side_x in (-0.092, 0.092):
        co_p = snap_card_front(side_x, pocket_z) + fwd_dir * 0.0025
        rot_p = Matrix.Rotation(-side_x * 1.2, 4, "Z") @ fwd_dir.to_track_quat("Y", "Z").to_matrix().to_4x4()
        xf_p = Matrix.Translation(co_p) @ rot_p @ Matrix.Diagonal((0.068, 0.010, 0.016, 1.0))
        bmesh.ops.create_cube(bm_trim, size=1.0, matrix=xf_p)

    # Sculpted real stepped-out ribbed waistband hem looping cleanly around hips
    n_hem = 20
    hem_ring_in, hem_ring_out, hem_top_out, hem_top_in = [], [], [], []
    hem_pts_base = []
    for i in range(n_hem):
        ang = (i / n_hem) * math.pi * 2.0
        dir_h = (right_dir * math.cos(ang) + fwd_dir * math.sin(ang)).normalized()
        probe_h = Vector((spine_center.x, spine_center.y, hip_hem_z + 0.022)) + dir_h * 0.42
        co_h, _idx, _d = kd_card.find(probe_h)
        hem_pts_base.append((co_h, dir_h))
    for co_h, dir_h in hem_pts_base:
        p_in = Vector((co_h.x, co_h.y, hip_hem_z)) - dir_h * 0.002
        p_out = p_in + dir_h * 0.0085
        hem_ring_in.append(bm_trim.verts.new(p_in))
        hem_ring_out.append(bm_trim.verts.new(p_out))
        hem_top_out.append(bm_trim.verts.new(p_out + Vector((0.0, 0.0, 0.044))))
        hem_top_in.append(bm_trim.verts.new(p_in + Vector((0.0, 0.0, 0.044))))
    for i in range(n_hem):
        j = (i + 1) % n_hem
        bm_trim.faces.new([hem_ring_out[i], hem_ring_out[j], hem_top_out[j], hem_top_out[i]])
        bm_trim.faces.new([hem_top_out[i], hem_top_out[j], hem_top_in[j], hem_top_in[i]])
        bm_trim.faces.new([hem_ring_in[j], hem_ring_in[i], hem_ring_out[i], hem_ring_out[j]])
        bm_trim.faces.new([hem_top_in[i], hem_top_in[j], hem_ring_in[j], hem_ring_in[i]])

    # Sculpted real stepped-out ribbed cuffs around both wrists
    for w_pt, elbow_lbl in ((wrist_l, "lowerarm01.L"), (wrist_r, "lowerarm01.R")):
        arm_axis = (w_pt - bhead(elbow_lbl)).normalized()
        u_c = arm_axis.cross(Vector((0.0, 0.0, 1.0)))
        if u_c.length < 1e-4:
            u_c = Vector((0.0, 1.0, 0.0))
        u_c.normalize()
        v_c = arm_axis.cross(u_c).normalized()
        n_cf = 12
        r_bot_in, r_bot_out, r_top_out, r_top_in = [], [], [], []
        c_center = w_pt - arm_axis * 0.022
        for i in range(n_cf):
            ang = (i / n_cf) * math.pi * 2.0
            rad = (u_c * math.cos(ang) + v_c * math.sin(ang)).normalized()
            probe_c = c_center + rad * 0.14
            co_c, _idx, _d = kd_card.find(probe_c)
            dist_r = max(0.036, min(0.062, (co_c - c_center).dot(rad)))
            p_in = c_center - arm_axis * 0.024 + rad * (dist_r - 0.002)
            p_out = p_in + rad * 0.008
            r_bot_in.append(bm_trim.verts.new(p_in))
            r_bot_out.append(bm_trim.verts.new(p_out))
            r_top_out.append(bm_trim.verts.new(p_out + arm_axis * 0.048))
            r_top_in.append(bm_trim.verts.new(p_in + arm_axis * 0.048))
        for i in range(n_cf):
            j = (i + 1) % n_cf
            bm_trim.faces.new([r_bot_out[i], r_bot_out[j], r_top_out[j], r_top_out[i]])
            bm_trim.faces.new([r_top_out[i], r_top_out[j], r_top_in[j], r_top_in[i]])
            bm_trim.faces.new([r_bot_in[j], r_bot_in[i], r_bot_out[i], r_bot_out[j]])
            bm_trim.faces.new([r_top_in[i], r_top_in[j], r_bot_in[j], r_bot_in[i]])

    trim_obj = _build_bmesh_object(f"{name}_CardiganTrim", bm_trim, [mat_cardigan_trim])

    # 5 proud horn buttons evenly spaced strictly on top of the placket (impossible to sink inside!)
    bm_btn = bmesh.new()
    btn_z_vals = np.linspace(v_apex_z - 0.020, hip_hem_z + 0.026, 5)
    rot_face = fwd_dir.to_track_quat("Z", "Y").to_matrix().to_4x4()
    for bz in btn_z_vals:
        co_b = snap_card_front(0.0, float(bz)) + fwd_dir * 0.0115
        xf_b = Matrix.Translation(co_b) @ rot_face
        bmesh.ops.create_cone(
            bm_btn,
            cap_ends=True,
            cap_tris=False,
            segments=8,
            radius1=0.0095,
            radius2=0.0095,
            depth=0.006,
            matrix=xf_b,
        )
    btn_obj = _build_bmesh_object(f"{name}_Buttons", bm_btn, [mat_button])

    # Join cardigan + trim (mat slot 1) + 5 buttons (mat slot 2)
    bpy.ops.object.select_all(action="DESELECT")
    card_obj.select_set(True)
    trim_obj.select_set(True)
    btn_obj.select_set(True)
    bpy.context.view_layer.objects.active = card_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(card_obj, arm_obj, kd, data)
    created_objs.append(card_obj)

    # --- 4. FULL SOCKS (reach 16cm up inside trouser hem -> ZERO bare ankle gap!) + SCULPTED CLOSED ROUNDED SLIPPERS ---
    f_sock = (
        f_foot
        | ((f_cent[:, 2] <= ankle_z + 0.145) & (~f_arm) & (~f_hand))
    )
    sock_obj = _extract_closed_garment(
        f"{name}_Socks", body_obj, f_sock, 0.004, mat_sock, smooth_iters=2, cap_holes=True
    )
    _decimate_non_protected(sock_obj, 0.18)
    transfer_weights_kdtree(sock_obj, arm_obj, kd, data)
    created_objs.append(sock_obj)

    # Real modeled closed rounded house slippers (ZERO toes copied from foot mesh!)
    bm_sl = bmesh.new()
    for f_mask_side in (masks["foot.L"], masks["foot.R"]):
        if np.any(f_mask_side):
            f_pts_side = verts[np.unique(faces[f_mask_side])]
            _build_rounded_slipper_bmesh(bm_sl, f_pts_side, fwd_dir, mat_index=0)
    slipper_obj = _build_bmesh_object(f"{name}_Slippers", bm_sl, [mat_slipper])
    transfer_weights_kdtree(slipper_obj, arm_obj, kd, data)
    created_objs.append(slipper_obj)

    # --- 5. WIRE-RIM GLASSES ANCHORED TO EYE_FRONT SURFACE (clear alpha=0.10, temples resting over ears) ---
    def _eye_surface_anchor(mask_name: str, fallback: Vector) -> Vector:
        em = masks.get(mask_name)
        if em is not None and np.any(em):
            pts = verts[np.unique(faces[em])]
            c = pts.mean(axis=0)
            proj = (pts - c[None, :]) @ np.array([fwd_dir.x, fwd_dir.y, fwd_dir.z], dtype=np.float32)
            best_f = float(np.max(proj))
            return Vector((float(c[0]), float(c[1]), float(c[2]))) + fwd_dir * (best_f + 0.011)
        return fallback + fwd_dir * 0.026

    bm_gl = bmesh.new()
    el_pos = _eye_surface_anchor("eye_front.L", eye_l)
    er_pos = _eye_surface_anchor("eye_front.R", eye_r)
    rim_r = 0.0195
    head_verts_all = verts[np.unique(faces[masks["head"]])]
    head_half_w = float(np.percentile(np.abs((head_verts_all - np.array([col_cx, col_cy, 0.0])) @ np.array([right_dir.x, right_dir.y, 0.0])), 94))

    def add_glasses_lens_and_rim(center_pos: Vector) -> None:
        n_maj = 16
        n_min = 6
        tube_r = 0.0018
        rings: list[list[bmesh.types.BMVert]] = []
        for i in range(n_maj):
            u = (i / n_maj) * math.pi * 2.0
            cu, su = math.cos(u), math.sin(u)
            pt_c = center_pos + right_dir * (cu * rim_r * 1.06) + up_dir * (su * rim_r * 0.88)
            rad_dir = (right_dir * cu + up_dir * su).normalized()
            ring_v = []
            for j in range(n_min):
                v = (j / n_min) * math.pi * 2.0
                ring_v.append(bm_gl.verts.new(pt_c + rad_dir * (math.cos(v) * tube_r) + fwd_dir * (math.sin(v) * tube_r)))
            rings.append(ring_v)
        for i in range(n_maj):
            ni = (i + 1) % n_maj
            for j in range(n_min):
                nj = (j + 1) % n_min
                f = bm_gl.faces.new([rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]])
                f.material_index = 0

        lens_vs = [
            bm_gl.verts.new(center_pos + right_dir * (math.cos((i / 12) * math.pi * 2.0) * rim_r * 1.03) + up_dir * (math.sin((i / 12) * math.pi * 2.0) * rim_r * 0.85))
            for i in range(12)
        ]
        f_lens = bm_gl.faces.new(lens_vs)
        f_lens.material_index = 1

        # Temple arm hugging inward directly over top of ear (never flaring outside ear!)
        lat_sign = 1.0 if (center_pos - spine_center).dot(right_dir) >= 0 else -1.0
        arm_start = center_pos + right_dir * (lat_sign * rim_r * 1.04) + up_dir * 0.002
        temple_x = head_half_w - 0.002
        ear_pt = Vector((col_cx, col_cy, center_pos.z + 0.004)) + right_dir * (lat_sign * temple_x) - fwd_dir * 0.002
        arm_end = ear_pt - fwd_dir * 0.025 - up_dir * 0.012
        for seg_a, seg_b in ((arm_start, ear_pt), (ear_pt, arm_end)):
            ad = seg_b - seg_a
            rot_a = ad.to_track_quat("Y", "Z").to_matrix().to_4x4()
            res_a = bmesh.ops.create_cube(bm_gl, size=1.0, matrix=Matrix.Translation((seg_a + seg_b) * 0.5) @ rot_a @ Matrix.Diagonal((0.0018, ad.length, 0.0022, 1.0)))
            for v in res_a["verts"]:
                for lf in v.link_faces:
                    lf.material_index = 0

    add_glasses_lens_and_rim(el_pos)
    add_glasses_lens_and_rim(er_pos)

    bridge_pos = (el_pos + er_pos) * 0.5 + Vector((0.0, 0.0, 0.004))
    bridge_len = max(0.01, (el_pos - er_pos).length - rim_r * 1.9)
    bridge_rot = (el_pos - er_pos).to_track_quat("Z", "Y").to_matrix().to_4x4()
    res_br = bmesh.ops.create_cone(
        bm_gl, cap_ends=True, cap_tris=False, segments=6, radius1=0.0012, radius2=0.0012, depth=bridge_len,
        matrix=Matrix.Translation(bridge_pos) @ bridge_rot,
    )
    for v in res_br["verts"]:
        for lf in v.link_faces:
            lf.material_index = 0

    glasses_obj = _build_bmesh_object(f"{name}_Glasses", bm_gl, [mat_metal, mat_lens])
    assign_rigid_weight(glasses_obj, arm_obj, "head")
    created_objs.append(glasses_obj)

    # --- 6. HAIR CAP + CARDS (kept lean for Step 1 budget; visual refinement in Step 3) ---
    hair_tex_path = generate_hair_strand_texture(preview_dir / f"{name}_hair_strands.png", (112, 114, 118))
    mat_hair_cap = make_pbr_material(f"{name}_HairCap", (0.28, 0.29, 0.30, 1.0), roughness=0.78)
    mat_hair_card = make_hair_card_material(f"{name}_HairCardMat", hair_tex_path)

    head_pos = bhead("head")
    eye_z = 0.5 * (el_pos.z + er_pos.z)
    kd_head = build_body_kdtree(head_verts_all)
    crown_z = float(head_verts_all[:, 2].max())

    f_scalp = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if not masks["head"][fi]:
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        fwd_h = (Vector((cx, cy, 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(fwd_dir)
        lat_h = abs((Vector((cx, cy, 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(right_dir))
        if (cz >= eye_z - 0.010 and fwd_h <= 0.025 and lat_h >= 0.048) or (cz >= eye_z + 0.046 and fwd_h <= 0.036) or (cz >= eye_z - 0.068 and fwd_h <= -0.010):
            f_scalp[fi] = True

    hair_cap_obj = _extract_closed_garment(f"{name}_HairCap", body_obj, f_scalp, 0.0045, mat_hair_cap, smooth_iters=2, cap_holes=False)
    _decimate_non_protected(hair_cap_obj, 0.28)

    bm_h = bmesh.new()
    uv_layer = bm_h.loops.layers.uv.new("UVMap")
    card_specs = []
    for i in range(10):
        card_specs.append((-1.05 + (i / 9.0) * 2.10, crown_z - 0.010, 0.115, 0.048))
    for i in range(12):
        card_specs.append((-1.60 + (i / 11.0) * 3.20, eye_z + 0.068, 0.105, 0.046))
    for i in range(6):
        card_specs.append((-0.95 + (i / 5.0) * 1.90, eye_z + 0.015, 0.082, 0.044))

    back_dir = -fwd_dir
    for yaw_off, start_z, length_m, width_m in card_specs:
        ca, sa = math.cos(yaw_off), math.sin(yaw_off)
        rad_dir = Vector((back_dir.x * ca - back_dir.y * sa, back_dir.x * sa + back_dir.y * ca, 0.0)).normalized()
        tan_dir = up_dir.cross(rad_dir).normalized()
        rows, cols = 3, 2
        grid_v = []
        for r in range(rows + 1):
            vt = r / rows
            z_cur = start_z - vt * length_m
            h_co, _idx, _d = kd_head.find(Vector((head_pos.x, head_pos.y, z_cur)) + rad_dir * 0.16)
            out_dir = (h_co - Vector((head_pos.x, head_pos.y, z_cur))).normalized()
            base_pt = h_co + out_dir * (0.007 + 0.004 * math.sin(vt * math.pi))
            grid_v.append([bm_h.verts.new(base_pt + tan_dir * ((c / cols - 0.5) * width_m * (1.0 - 0.22 * vt))) for c in range(cols + 1)])
        for r in range(rows):
            for c in range(cols):
                f = bm_h.faces.new([grid_v[r][c], grid_v[r][c + 1], grid_v[r + 1][c + 1], grid_v[r + 1][c]])
                for loop, uv_val in zip(f.loops, ((c / cols, 1.0 - r / rows), ((c + 1) / cols, 1.0 - r / rows), ((c + 1) / cols, 1.0 - (r + 1) / rows), (c / cols, 1.0 - (r + 1) / rows))):
                    loop[uv_layer].uv = uv_val

    hair_cards_obj = _build_bmesh_object(f"{name}_HairCards", bm_h, [mat_hair_card])
    bpy.ops.object.select_all(action="DESELECT")
    hair_cap_obj.select_set(True)
    hair_cards_obj.select_set(True)
    bpy.context.view_layer.objects.active = hair_cap_obj
    bpy.ops.object.join()
    hair_obj = bpy.context.active_object
    hair_obj.name = f"{name}_Hair"
    assign_rigid_weight(hair_obj, arm_obj, "head")
    created_objs.append(hair_obj)

    # --- 7. DELETE HIDDEN BODY FACES (feet, legs, torso, inner eye/mouth cavities), CAP ALL CUT LOOPS, VERIFY WATERTIGHT ---
    bm_b = bmesh.new()
    bm_b.from_mesh(body_obj.data)
    bm_b.faces.ensure_lookup_table()
    keep_skin = np.zeros(len(bm_b.faces), dtype=bool)
    for fi in range(len(bm_b.faces)):
        if f_hidden_head[fi] or f_foot[fi]:
            continue
        if f_head_eyes[fi] or f_hand[fi]:
            keep_skin[fi] = True
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        if cz >= neck_base_z - 0.042 and not f_arm[fi]:
            keep_skin[fi] = True
            continue
        if f_arm[fi] and ((Vector((cx, cy, cz)) - wrist_l).length < 0.115 or (Vector((cx, cy, cz)) - wrist_r).length < 0.115):
            keep_skin[fi] = True

    # Build vertex protection set matching ORIGINAL indices before deletion/cap
    is_orig_finger = set(np.where(is_finger_vert)[0].tolist())
    faces_del = [bm_b.faces[i] for i, k in enumerate(keep_skin) if not k]
    bmesh.ops.delete(bm_b, geom=faces_del, context="FACES")
    orphan = [v for v in bm_b.verts if not v.link_faces]
    if orphan:
        bmesh.ops.delete(bm_b, geom=orphan, context="VERTS")

    _clean_manifold_bmesh(bm_b, merge_dist=0.0004)
    capped_n = _cap_boundary_loops(bm_b, mat_index=0)
    print(f"  [{name}_Body] capped {capped_n} cut boundary loop(s)")
    bm_b.to_mesh(body_obj.data)
    bm_b.free()
    body_obj.data.update()

    # Re-transfer weights cleanly? Body already holds Anny weights on kept verts; assign any newly added cap centroids via KD-tree!
    if capped_n > 0:
        for vi, v in enumerate(body_obj.data.vertices):
            if len(v.groups) == 0:
                _co, bvi, _dist = kd.find(v.co)
                for k in range(data["v_bone_idx"].shape[1]):
                    bw = float(data["v_bone_w"][bvi, k])
                    bi = int(data["v_bone_idx"][bvi, k])
                    if bw > 1e-5 and 0 <= bi < len(bone_labels):
                        body_obj.vertex_groups[bi].add([vi], bw, "REPLACE")

    # --- 8. SAFE TARGETED DECIMATION (STRICTLY protect face, jawline, neck seam, and ALL fingertips!) ---
    bm_chk = bmesh.new()
    bm_chk.from_mesh(body_obj.data)
    bm_chk.verts.ensure_lookup_table()
    boundary_set = {v.index for e in bm_chk.edges if len(e.link_faces) == 1 for v in e.verts}
    # Expand boundary ring by 2 hops so seams can NEVER pinch or spike
    for _ in range(2):
        add_b = set()
        for bi in boundary_set:
            for e in bm_chk.verts[bi].link_edges:
                for ov in e.verts:
                    add_b.add(ov.index)
        boundary_set |= add_b
    bm_chk.free()

    protected_body: set[int] = set(boundary_set)
    # Build KDTree of original fingertips for exact post-cap protection
    finger_pts = verts[list(is_orig_finger)] if is_orig_finger else np.zeros((0, 3), dtype=np.float32)
    kd_fin = build_body_kdtree(finger_pts) if len(finger_pts) else None

    for vi, v in enumerate(body_obj.data.vertices):
        # Strictly protect entire front face, eyes, nose, lips, chin, jaw, and neck seam
        is_front_face = v.co.z >= neck_base_z - 0.015 and (v.co - head_pos).dot(fwd_dir) > -0.025
        is_near_neck_seam = v.co.z <= neck_base_z + 0.012
        is_eye_area = (v.co - el_pos).length < 0.042 or (v.co - er_pos).length < 0.042
        is_fingertip = False
        if kd_fin is not None:
            _fc, _fi, f_dist = kd_fin.find(v.co)
            if f_dist < 0.018:
                is_fingertip = True
        if is_front_face or is_near_neck_seam or is_eye_area or is_fingertip:
            protected_body.add(vi)

    # Decimate ONLY unprotected back-of-head skull, ears, inner palms & forearm stumps (ZERO face/neck/fingertip spikes!)
    _decimate_non_protected(body_obj, 0.25, protected_vidxs=protected_body, preserve_uv_seam=True)

    # --- 9. HARD OPEN-EDGE BUILD ASSERTION & TRIANGLE BUDGET REPORT ---
    _assert_no_open_edges(body_obj, f"{name}_Body (neck/torso)", z_min=waist_z - 0.15, z_max=neck_z + 0.04, max_abs_x=0.22)
    _assert_no_open_edges(shirt_obj, f"{name}_Shirt (neck/torso)", z_min=waist_z - 0.10, z_max=neck_z + 0.04, max_abs_x=0.24)
    _assert_no_open_edges(trouser_obj, f"{name}_Trousers")
    _assert_no_open_edges(card_obj, f"{name}_Cardigan (torso)", z_min=hip_hem_z + 0.02, z_max=neck_base_z, max_abs_x=0.24)
    _assert_no_open_edges(slipper_obj, f"{name}_Slippers")

    all_objs = [body_obj] + created_objs
    total_tris = count_total_triangles(all_objs)
    if total_tris > 8800:
        over_ratio = max(0.45, (8200.0 - count_total_triangles([body_obj, glasses_obj, hair_obj])) / max(1.0, count_total_triangles([trouser_obj, sock_obj, shirt_obj])))
        if over_ratio < 0.98:
            for g_obj in (trouser_obj, sock_obj):
                _decimate_non_protected(g_obj, over_ratio)

    for obj_r in all_objs:
        t_cnt = count_total_triangles([obj_r])
        oe_cnt = _count_open_edges(obj_r)
        print(f"  part {obj_r.name}: {t_cnt} tris, open_edges={oe_cnt}")

    return all_objs


def _setup_body_skin_and_eyes(
    name: str,
    body_obj: bpy.types.Object,
    masks: dict[str, np.ndarray],
    skin_rgba: tuple[float, float, float, float],
) -> None:
    mat_skin = make_pbr_material(f"{name}_SkinClay", skin_rgba, roughness=0.62)
    mat_eye_sclera = make_pbr_material(f"{name}_EyeSclera", (0.88, 0.87, 0.85, 1.0), roughness=0.14, specular=0.65)
    body_obj.data.materials.clear()
    body_obj.data.materials.append(mat_skin)
    body_obj.data.materials.append(mat_eye_sclera)
    f_eyes = masks["eye_front.L"] | masks["eye_front.R"] | masks["eye_back.L"] | masks["eye_back.R"]
    for fi, poly in enumerate(body_obj.data.polygons):
        poly.material_index = 1 if (fi < len(f_eyes) and f_eyes[fi]) else 0


def _decimate_obj(obj: bpy.types.Object, ratio: float, protect_group: str | None = None) -> None:
    bpy.context.view_layer.objects.active = obj
    dec = obj.modifiers.new(name="Decimate", type="DECIMATE")
    dec.ratio = ratio
    if protect_group and protect_group in obj.vertex_groups:
        dec.vertex_group = protect_group
        dec.invert_vertex_group = True
        dec.vertex_group_factor = 0.85
    bpy.ops.object.modifier_apply(modifier=dec.name)


def _build_bmesh_object(
    obj_name: str,
    bm_src: bmesh.types.BMesh,
    mats: list[bpy.types.Material],
) -> bpy.types.Object:
    bm_src.normal_update()
    mesh_new = bpy.data.meshes.new(f"{obj_name}_Mesh")
    bm_src.to_mesh(mesh_new)
    bm_src.free()
    for m_item in mats:
        mesh_new.materials.append(m_item)
    for p in mesh_new.polygons:
        p.use_smooth = True
    new_obj = bpy.data.objects.new(obj_name, mesh_new)
    bpy.context.scene.collection.objects.link(new_obj)
    return new_obj


def _cull_and_decimate_body(
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    keep_face_fn,
    keep_feet_detail: bool = False,
    body_ratio: float = 0.36,
) -> None:
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck02").z
    wrist_l = bhead("wrist.L")
    wrist_r = bhead("wrist.R")
    foot_l = bhead("foot.L")
    foot_r = bhead("foot.R")
    head_pos_v = bhead("head")

    bm_b = bmesh.new()
    bm_b.from_mesh(body_obj.data)
    bm_b.faces.ensure_lookup_table()
    keep_skin = np.zeros(len(bm_b.faces), dtype=bool)
    f_cent = verts[faces].mean(axis=1)
    for fi in range(len(bm_b.faces)):
        if keep_face_fn(fi, f_cent[fi]):
            keep_skin[fi] = True

    faces_del = [bm_b.faces[i] for i, k in enumerate(keep_skin) if not k]
    if faces_del:
        bmesh.ops.delete(bm_b, geom=faces_del, context="FACES")
    orphan = [v for v in bm_b.verts if not v.link_faces]
    if orphan:
        bmesh.ops.delete(bm_b, geom=orphan, context="VERTS")
    bm_b.to_mesh(body_obj.data)
    bm_b.free()
    body_obj.data.update()

    vg_keep = body_obj.vertex_groups.new(name="KeepDetail")
    keep_idxs = []
    for vi, v in enumerate(body_obj.data.vertices):
        is_hand_pt = (v.co - wrist_l).length < 0.22 or (v.co - wrist_r).length < 0.22
        is_face_pt = v.co.z >= neck_z - 0.01 and (v.co - head_pos_v).dot(facing) > -0.04
        is_foot_pt = keep_feet_detail and ((v.co - foot_l).length < 0.22 or (v.co - foot_r).length < 0.22)
        if is_hand_pt or is_face_pt or is_foot_pt:
            keep_idxs.append(vi)
    if keep_idxs:
        vg_keep.add(keep_idxs, 1.0, "REPLACE")

    _decimate_obj(body_obj, body_ratio, protect_group="KeepDetail")
    if "KeepDetail" in body_obj.vertex_groups:
        body_obj.vertex_groups.remove(body_obj.vertex_groups["KeepDetail"])


def _build_layered_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
    hair_rgb: tuple[int, int, int],
    scalp_keep_fn,
    card_specs: list[tuple[float, float, float, float, float]],
    seed: int = 42,
) -> bpy.types.Object:
    """Builds fitted scalp cap + oriented tapered UV strand cards weighted cleanly to head bone."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    head_pos = bhead("head")
    f_cent = verts[faces].mean(axis=1)
    head_verts = verts[np.unique(faces[masks["head"]])]
    kd_head = build_body_kdtree(head_verts)

    hair_tex_path = generate_hair_strand_texture(preview_dir / f"{name}_hair_strands.png", hair_rgb)
    mat_hair_cap = make_pbr_material(
        f"{name}_HairCap",
        (hair_rgb[0] / 255.0 * 0.72, hair_rgb[1] / 255.0 * 0.72, hair_rgb[2] / 255.0 * 0.72, 1.0),
        roughness=0.78,
    )
    mat_hair_card = make_hair_card_material(f"{name}_HairCardMat", hair_tex_path)

    f_scalp = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if not masks["head"][fi]:
            continue
        if scalp_keep_fn(f_cent[fi]):
            f_scalp[fi] = True

    hair_cap_obj = extract_garment_shell(
        f"{name}_HairCap", body_obj, f_scalp, 0.004, mat_hair_cap, smooth_iters=1, solidify_m=0.0, rim_only=False
    )

    bm_h = bmesh.new()
    uv_layer = bm_h.loops.layers.uv.new("UVMap")
    back_dir = -facing

    for yaw_off, start_z, length_m, width_m, out_flare in card_specs:
        ca, sa = math.cos(yaw_off), math.sin(yaw_off)
        rad_dir = Vector((
            back_dir.x * ca - back_dir.y * sa,
            back_dir.x * sa + back_dir.y * ca,
            0.0,
        )).normalized()
        tan_dir = Vector((0.0, 0.0, 1.0)).cross(rad_dir).normalized()

        rows = 5
        cols = 2
        grid_v = []
        for r in range(rows + 1):
            vt = r / rows
            z_cur = start_z - vt * length_m
            probe = Vector((head_pos.x, head_pos.y, z_cur)) + rad_dir * 0.17
            h_co, _idx, _d = kd_head.find(probe)
            out_dir = Vector((h_co.x - head_pos.x, h_co.y - head_pos.y, 0.0))
            if out_dir.length < 1e-4:
                out_dir = rad_dir
            else:
                out_dir.normalize()
            flare = 0.006 + out_flare * (vt ** 1.2) + 0.004 * math.sin(vt * math.pi)
            base_pt = h_co + out_dir * flare
            row_v = []
            for c in range(cols + 1):
                uc = c / cols
                w_off = (uc - 0.5) * width_m * (1.0 - 0.28 * vt)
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

    _decimate_obj(hair_cap_obj, 0.35)

    bpy.ops.object.select_all(action="DESELECT")
    hair_cap_obj.select_set(True)
    hair_cards_obj.select_set(True)
    bpy.context.view_layer.objects.active = hair_cap_obj
    bpy.ops.object.join()
    hair_obj = bpy.context.active_object
    hair_obj.name = f"{name}_Hair"
    assign_rigid_weight(hair_obj, arm_obj, "head")
    return hair_obj


def build_haruto_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Haruto: Dark indigo jeans, sneakers, grey hoodie w/ hood+drawstrings, open navy peacoat w/ lapels+buttons+pockets, black backpack + straps, choppy dark hair."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck01").z
    shoulder_z = bhead("clavicle.L").z
    chest_z = bhead("spine04").z
    waist_z = bhead("spine02").z
    hip_hem_z = waist_z - 0.19
    ankle_z = max(bhead("foot.L").z, bhead("foot.R").z) + 0.015
    wrist_l = bhead("wrist.L")
    wrist_r = bhead("wrist.R")
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    head_pos = bhead("head")
    spine_center = bhead("spine03")

    arm_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    is_arm_vert = np.array([
        int(data["v_bone_idx"][vi, 0]) in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35
        for vi in range(len(verts))
    ], dtype=bool)

    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_head_eyes = (
        masks["head"] | masks["eye_front.L"] | masks["eye_front.R"]
        | masks["eye_back.L"] | masks["eye_back.R"]
        | masks["eye_cavity.L"] | masks["eye_cavity.R"] | masks["mouth_cavity"]
    )
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)

    _setup_body_skin_and_eyes(name, body_obj, masks, (0.62, 0.48, 0.39, 1.0))

    mat_jeans = make_pbr_material(f"{name}_TrouserMat", (0.14, 0.18, 0.25, 1.0), roughness=0.84)
    mat_hoodie = make_pbr_material(f"{name}_HoodieMat", (0.40, 0.42, 0.44, 1.0), roughness=0.90)
    mat_coat = make_pbr_material(f"{name}_CoatMat", (0.13, 0.16, 0.22, 1.0), roughness=0.78)
    mat_coat_trim = make_pbr_material(f"{name}_CoatTrim", (0.09, 0.11, 0.16, 1.0), roughness=0.82)
    mat_button = make_pbr_material(f"{name}_ButtonMat", (0.06, 0.07, 0.08, 1.0), roughness=0.35)
    mat_pack = make_pbr_material(f"{name}_BackpackMat", (0.10, 0.11, 0.12, 1.0), roughness=0.86)
    mat_shoe = make_pbr_material(f"{name}_ShoeMat", (0.16, 0.17, 0.19, 1.0), roughness=0.74)

    created_objs: list[bpy.types.Object] = []

    # 1. Indigo denim jeans
    f_trouser = (f_cent[:, 2] <= waist_z + 0.04) & (f_cent[:, 2] >= ankle_z - 0.015) & (~f_foot) & (~f_arm) & (~f_hand)
    trouser_obj = extract_garment_shell(
        f"{name}_Trousers",
        body_obj,
        f_trouser,
        lambda co: 0.012 + 0.012 * max(0.0, min(1.0, (waist_z - co.z) / max(0.2, waist_z - ankle_z))),
        mat_jeans,
        smooth_iters=3,
        solidify_m=0.004,
    )
    transfer_weights_kdtree(trouser_obj, arm_obj, kd, data)
    _decimate_obj(trouser_obj, 0.30)
    created_objs.append(trouser_obj)

    # 2. Grey drawstring hoodie (visible in front opening + folded back hood + drawstrings)
    front_dir_2d = np.array([facing.x, facing.y], dtype=np.float32)
    f_hoodie = (
        (f_cent[:, 2] >= waist_z - 0.05)
        & (f_cent[:, 2] <= neck_z + 0.005)
        & (~f_arm)
        & (~f_head_eyes)
    )
    hoodie_obj = extract_garment_shell(
        f"{name}_Hoodie", body_obj, f_hoodie, 0.009, mat_hoodie, smooth_iters=2, solidify_m=0.004, rim_only=True
    )
    _decimate_obj(hoodie_obj, 0.28)

    # Add sculpted back hood ring + kangaroo pocket + drawstrings
    bm_hd = bmesh.new()
    neck_p = bhead("neck01")
    hood_segs = 14
    for i in range(hood_segs):
        a0 = -0.35 + (i / hood_segs) * (math.pi + 0.70)
        a1 = -0.35 + ((i + 1) / hood_segs) * (math.pi + 0.70)
        pts = []
        for a in (a0, a1):
            # sweeps behind back (-facing) and wraps softly toward shoulders
            dir_r = (-facing * math.sin(a) + Vector((1.0, 0.0, 0.0)) * math.cos(a)).normalized()
            c_pt = Vector((neck_p.x, neck_p.y, shoulder_z + 0.045)) + dir_r * 0.088 - facing * 0.032
            pts.append((c_pt, dir_r))
        r_tube = 0.028
        ring0, ring1 = [], []
        for c_pt, dir_r in pts:
            for k in range(6):
                ka = (k / 6) * math.pi * 2.0
                off = dir_r * (math.cos(ka) * r_tube) + Vector((0, 0, math.sin(ka) * r_tube))
                if c_pt is pts[0][0]:
                    ring0.append(bm_hd.verts.new(c_pt + off))
                else:
                    ring1.append(bm_hd.verts.new(c_pt + off))
        for k in range(6):
            nk = (k + 1) % 6
            bm_hd.faces.new([ring0[k], ring1[k], ring1[nk], ring0[nk]])

    # Two thin drawstrings dangling on upper chest
    for sx in (-0.016, 0.016):
        p_cord = Vector((spine_center.x + sx, spine_center.y + facing.y * 0.105, chest_z + 0.04))
        bmesh.ops.create_cone(
            bm_hd, cap_ends=True, cap_tris=False, segments=6, radius1=0.0035, radius2=0.003, depth=0.11,
            matrix=Matrix.Translation(p_cord) @ Matrix.Rotation(0.18, 4, "X"),
        )
    hood_det_obj = _build_bmesh_object(f"{name}_HoodDetails", bm_hd, [mat_hoodie])

    bpy.ops.object.select_all(action="DESELECT")
    hoodie_obj.select_set(True)
    hood_det_obj.select_set(True)
    bpy.context.view_layer.objects.active = hoodie_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(hoodie_obj, arm_obj, kd, data)
    created_objs.append(hoodie_obj)

    # 3. Open navy-charcoal coat + sleeves + lapels + 3 buttons + 2 flap pockets
    in_coat = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if f_head_eyes[fi] or f_hand[fi] or f_foot[fi]:
            continue
        cx, cy, cz = float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])
        if f_arm[fi]:
            d_wl = (Vector((cx, cy, cz)) - wrist_l).length
            d_wr = (Vector((cx, cy, cz)) - wrist_r).length
            if d_wl > 0.015 and d_wr > 0.015:
                in_coat[fi] = True
            continue
        if hip_hem_z <= cz <= neck_z + 0.008:
            rel_xy = np.array([cx - spine_center.x, cy - spine_center.y], dtype=np.float32)
            fwd = float(np.dot(rel_xy, front_dir_2d))
            # Wide open front slit revealing grey hoodie & drawstrings
            if fwd > 0.03 and abs(cx - spine_center.x) < 0.072:
                continue
            in_coat[fi] = True

    coat_obj = extract_garment_shell(
        f"{name}_Coat",
        body_obj,
        in_coat,
        lambda co: 0.0185 if co.z < shoulder_z else 0.0165,
        mat_coat,
        smooth_iters=2,
        solidify_m=0.005,
        rim_only=True,
    )
    _decimate_obj(coat_obj, 0.28)

    # Add coat notched lapels, 3 dark buttons, and 2 lower flap pockets
    kd_coat = KDTree(len(coat_obj.data.vertices))
    for i, v in enumerate(coat_obj.data.vertices):
        kd_coat.insert(v.co, i)
    kd_coat.balance()

    bm_c = bmesh.new()
    for side_x in (-1.0, 1.0):
        probe_l = Vector((spine_center.x + side_x * 0.088, spine_center.y + facing.y * 0.3, chest_z + 0.03))
        co_l, _, _ = kd_coat.find(probe_l)
        rot_l = Matrix.Rotation(side_x * 0.28, 4, "Y") @ Matrix.Rotation(-0.12, 4, "X")
        res_l = bmesh.ops.create_cube(
            bm_c, size=1.0, matrix=Matrix.Translation(co_l + facing * 0.004) @ rot_l @ Matrix.Diagonal((0.038, 0.008, 0.135, 1.0))
        )
        for v in res_l["verts"]:
            for lf in v.link_faces:
                lf.material_index = 0
        # Lower hip pocket flap
        probe_p = Vector((spine_center.x + side_x * 0.125, spine_center.y + facing.y * 0.3, waist_z - 0.08))
        co_p, _, _ = kd_coat.find(probe_p)
        res_p = bmesh.ops.create_cube(
            bm_c, size=1.0, matrix=Matrix.Translation(co_p + facing * 0.004) @ Matrix.Diagonal((0.064, 0.012, 0.02, 1.0))
        )
        for v in res_p["verts"]:
            for lf in v.link_faces:
                lf.material_index = 0

    rot_face = facing.to_track_quat("Z", "Y").to_matrix().to_4x4()
    for bz in np.linspace(chest_z - 0.04, waist_z - 0.08, 3):
        probe_b = Vector((spine_center.x - 0.082, spine_center.y + facing.y * 0.35, float(bz)))
        co_b, _, _ = kd_coat.find(probe_b)
        res_b = bmesh.ops.create_cone(
            bm_c, cap_ends=True, cap_tris=False, segments=8, radius1=0.009, radius2=0.009, depth=0.005,
            matrix=Matrix.Translation(co_b + facing * 0.004) @ rot_face,
        )
        for v in res_b["verts"]:
            for lf in v.link_faces:
                lf.material_index = 1

    coat_det_obj = _build_bmesh_object(f"{name}_CoatDetails", bm_c, [mat_coat_trim, mat_button])
    bpy.ops.object.select_all(action="DESELECT")
    coat_obj.select_set(True)
    coat_det_obj.select_set(True)
    bpy.context.view_layer.objects.active = coat_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(coat_obj, arm_obj, kd, data)
    created_objs.append(coat_obj)

    # 4. Black canvas backpack + front pocket + curved shoulder straps
    bm_pk = bmesh.new()
    back_vec = -facing
    pack_center = Vector((spine_center.x, spine_center.y, chest_z - 0.05)) + back_vec * 0.165
    res_pk = bmesh.ops.create_cube(
        bm_pk, size=1.0, matrix=Matrix.Translation(pack_center) @ Matrix.Diagonal((0.25, 0.125, 0.34, 1.0))
    )
    bmesh.ops.bevel(bm_pk, geom=res_pk["verts"], offset=0.032, segments=2, affect="VERTICES")
    # Front zippered pouch on back face of pack
    pouch_c = pack_center + back_vec * 0.068 + Vector((0, 0, -0.065))
    res_po = bmesh.ops.create_cube(
        bm_pk, size=1.0, matrix=Matrix.Translation(pouch_c) @ Matrix.Diagonal((0.18, 0.045, 0.15, 1.0))
    )
    bmesh.ops.bevel(bm_pk, geom=res_po["verts"], offset=0.015, segments=1, affect="VERTICES")
    # Shoulder straps looping over clavicles down rib sides back to pack base
    for side_x in (-1.0, 1.0):
        pts_s = [
            Vector((spine_center.x + side_x * 0.08, spine_center.y, shoulder_z + 0.01)) + back_vec * 0.11,
            Vector((spine_center.x + side_x * 0.105, spine_center.y, shoulder_z + 0.04)),
            Vector((spine_center.x + side_x * 0.11, spine_center.y, chest_z)) + facing * 0.115,
            Vector((spine_center.x + side_x * 0.125, spine_center.y, waist_z + 0.02)) + facing * 0.105,
            Vector((spine_center.x + side_x * 0.135, spine_center.y, waist_z - 0.02)) + back_vec * 0.11,
        ]
        for s_i in range(len(pts_s) - 1):
            seg_mid = (pts_s[s_i] + pts_s[s_i + 1]) * 0.5
            seg_vec = pts_s[s_i + 1] - pts_s[s_i]
            rot_s = seg_vec.to_track_quat("Z", "Y").to_matrix().to_4x4()
            bmesh.ops.create_cube(
                bm_pk, size=1.0, matrix=Matrix.Translation(seg_mid) @ rot_s @ Matrix.Diagonal((0.032, 0.011, seg_vec.length + 0.01, 1.0))
            )
    pack_obj = _build_bmesh_object(f"{name}_Backpack", bm_pk, [mat_pack])
    transfer_weights_kdtree(pack_obj, arm_obj, kd, data)
    _decimate_obj(pack_obj, 0.65)
    created_objs.append(pack_obj)

    # 5. Dark canvas sneakers
    shoe_obj = extract_garment_shell(
        f"{name}_Shoes", body_obj, f_foot, 0.0085, mat_shoe, smooth_iters=2, solidify_m=0.005, rim_only=True
    )
    for v in shoe_obj.data.vertices:
        if v.co.z < 0.008:
            v.co.z = 0.0
    shoe_obj.data.update()
    transfer_weights_kdtree(shoe_obj, arm_obj, kd, data)
    _decimate_obj(shoe_obj, 0.40)
    created_objs.append(shoe_obj)

    # 6. Choppy black layered hair (parted bangs + sideburns + crown/nape cards)
    eye_z = 0.5 * (eye_l.z + eye_r.z)
    crown_z = float(verts[np.unique(faces[masks["head"]])][:, 2].max())

    def h_scalp(c: np.ndarray) -> bool:
        fwd = (Vector((float(c[0]), float(c[1]), 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(facing)
        lat = abs(float(c[0]) - head_pos.x)
        in_crown = c[2] >= eye_z + 0.035 and fwd <= 0.068
        in_side = c[2] >= eye_z - 0.015 and fwd <= 0.018 and lat >= 0.052
        in_back = c[2] >= eye_z - 0.065 and fwd <= -0.020
        return in_crown or in_side or in_back

    h_cards: list[tuple[float, float, float, float, float]] = []
    # Wispy parted front bangs angled gently left/right above eyebrows
    for yaw_o, l_m, w_m in [
        (-2.95, 0.088, 0.034), (-2.68, 0.095, 0.038), (-2.42, 0.105, 0.038),
        (2.95, 0.088, 0.034), (2.68, 0.095, 0.038), (2.42, 0.105, 0.038),
    ]:
        h_cards.append((yaw_o, crown_z - 0.010, l_m, w_m, 0.008))
    # Sides & back nape layered cards
    for i in range(14):
        ang = -2.15 + (i / 13.0) * 4.30
        h_cards.append((ang, crown_z - 0.018, 0.135, 0.045, 0.012))
    for i in range(10):
        ang = -1.35 + (i / 9.0) * 2.70
        h_cards.append((ang, eye_z + 0.04, 0.095, 0.042, 0.010))

    hair_obj = _build_layered_hair(
        name, arm_obj, body_obj, data, facing, preview_dir, (24, 26, 30), h_scalp, h_cards, seed=102
    )
    created_objs.append(hair_obj)

    # 7. Cull hidden skin + keep face & hands crisp
    _cull_and_decimate_body(
        body_obj,
        data,
        facing,
        lambda fi, c: bool(
            f_head_eyes[fi]
            or f_hand[fi]
            or (c[2] >= neck_z - 0.035 and not f_arm[fi])
            or (f_arm[fi] and ((Vector((float(c[0]), float(c[1]), float(c[2]))) - wrist_l).length < 0.11
                              or (Vector((float(c[0]), float(c[1]), float(c[2]))) - wrist_r).length < 0.11))
        ),
        body_ratio=0.38,
    )

    all_objs = [body_obj] + created_objs
    tot = count_total_triangles(all_objs)
    if tot > 7800:
        sr = max(0.55, 7400.0 / tot)
        for g_obj in (trouser_obj, hoodie_obj, coat_obj, shoe_obj):
            _decimate_obj(g_obj, sr)
    return all_objs


def build_emi_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Emi: Short-sleeve striped konbini uniform shirt + collar + name badge, navy trousers, work shoes, parted low ponytail."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck01").z
    chest_z = bhead("spine04").z
    waist_z = bhead("spine02").z
    hip_hem_z = waist_z - 0.14
    ankle_z = max(bhead("foot.L").z, bhead("foot.R").z) + 0.015
    elbow_l = bhead("lowerarm01.L")
    elbow_r = bhead("lowerarm01.R")
    sh_l = bhead("upperarm01.L")
    sh_r = bhead("upperarm01.R")
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    head_pos = bhead("head")
    spine_center = bhead("spine03")

    arm_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    upperarm_bones = {i for i, lbl in enumerate(bone_labels) if "upperarm" in lbl}
    is_arm_vert = np.array([int(data["v_bone_idx"][vi, 0]) in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35 for vi in range(len(verts))], dtype=bool)
    is_uarm_vert = np.array([int(data["v_bone_idx"][vi, 0]) in upperarm_bones and float(data["v_bone_w"][vi, 0]) > 0.35 for vi in range(len(verts))], dtype=bool)

    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_head_eyes = (
        masks["head"] | masks["eye_front.L"] | masks["eye_front.R"]
        | masks["eye_back.L"] | masks["eye_back.R"]
        | masks["eye_cavity.L"] | masks["eye_cavity.R"] | masks["mouth_cavity"]
    )
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)
    f_upper_sleeve = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if np.any(is_uarm_vert[faces[fi]]):
            pt = Vector((float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])))
            dl = (pt - sh_l).length / max(0.05, (elbow_l - sh_l).length)
            dr = (pt - sh_r).length / max(0.05, (elbow_r - sh_r).length)
            if min(dl, dr) < 0.62:
                f_upper_sleeve[fi] = True

    _setup_body_skin_and_eyes(name, body_obj, masks, (0.68, 0.54, 0.45, 1.0))
    mat_navy = make_pbr_material(f"{name}_TrouserMat", (0.11, 0.13, 0.18, 1.0), roughness=0.82)
    mat_shirt = make_pbr_material(f"{name}_ShirtMat", (0.45, 0.52, 0.68, 1.0), roughness=0.82)
    mat_collar = make_pbr_material(f"{name}_CollarMat", (0.26, 0.34, 0.50, 1.0), roughness=0.80)
    mat_badge = make_pbr_material(f"{name}_BadgeMat", (0.86, 0.85, 0.82, 1.0), roughness=0.35)
    mat_shoe = make_pbr_material(f"{name}_ShoeMat", (0.14, 0.15, 0.17, 1.0), roughness=0.72)

    created_objs: list[bpy.types.Object] = []

    # 1. Dark navy uniform trousers
    f_trouser = (f_cent[:, 2] <= waist_z + 0.03) & (f_cent[:, 2] >= ankle_z - 0.015) & (~f_foot) & (~f_arm) & (~f_hand)
    trouser_obj = extract_garment_shell(
        f"{name}_Trousers", body_obj, f_trouser, 0.011, mat_navy, smooth_iters=3, solidify_m=0.004
    )
    transfer_weights_kdtree(trouser_obj, arm_obj, kd, data)
    _decimate_obj(trouser_obj, 0.30)
    created_objs.append(trouser_obj)

    # 2. Short-sleeve Konbini uniform shirt + collar + white chest badge
    f_shirt = (
        ((f_cent[:, 2] >= hip_hem_z) & (f_cent[:, 2] <= neck_z + 0.005) & (~f_arm) & (~f_head_eyes))
        | f_upper_sleeve
    )
    shirt_obj = extract_garment_shell(
        f"{name}_Shirt", body_obj, f_shirt, 0.010, mat_shirt, smooth_iters=2, solidify_m=0.0035, rim_only=True
    )
    _decimate_obj(shirt_obj, 0.28)

    kd_sh = KDTree(len(shirt_obj.data.vertices))
    for i, v in enumerate(shirt_obj.data.vertices):
        kd_sh.insert(v.co, i)
    kd_sh.balance()

    bm_ed = bmesh.new()
    # Sculpted dark blue V-collar tips
    for sx in (-1.0, 1.0):
        probe_c = Vector((spine_center.x + sx * 0.055, spine_center.y + facing.y * 0.25, neck_z - 0.03))
        co_c, _, _ = kd_sh.find(probe_c)
        res_c = bmesh.ops.create_cube(
            bm_ed, size=1.0,
            matrix=Matrix.Translation(co_c + facing * 0.003) @ Matrix.Rotation(sx * 0.4, 4, "Y") @ Matrix.Diagonal((0.042, 0.008, 0.055, 1.0))
        )
        for v in res_c["verts"]:
            for lf in v.link_faces:
                lf.material_index = 0
    # Crisp rectangular white name badge on left chest (+X)
    probe_b = Vector((spine_center.x + 0.072, spine_center.y + facing.y * 0.3, chest_z + 0.015))
    co_b, _, _ = kd_sh.find(probe_b)
    rot_b = facing.to_track_quat("Y", "Z").to_matrix().to_4x4() @ Matrix.Rotation(0.22, 4, "Z")
    res_b = bmesh.ops.create_cube(
        bm_ed, size=1.0,
        matrix=Matrix.Translation(co_b + facing * 0.004) @ rot_b @ Matrix.Diagonal((0.055, 0.006, 0.032, 1.0))
    )
    for v in res_b["verts"]:
        for lf in v.link_faces:
            lf.material_index = 1

    ed_obj = _build_bmesh_object(f"{name}_ShirtDetails", bm_ed, [mat_collar, mat_badge])
    bpy.ops.object.select_all(action="DESELECT")
    shirt_obj.select_set(True)
    ed_obj.select_set(True)
    bpy.context.view_layer.objects.active = shirt_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(shirt_obj, arm_obj, kd, data)
    created_objs.append(shirt_obj)

    # 3. Dark work shoes
    shoe_obj = extract_garment_shell(
        f"{name}_Shoes", body_obj, f_foot, 0.008, mat_shoe, smooth_iters=2, solidify_m=0.004, rim_only=True
    )
    for v in shoe_obj.data.vertices:
        if v.co.z < 0.007:
            v.co.z = 0.0
    shoe_obj.data.update()
    transfer_weights_kdtree(shoe_obj, arm_obj, kd, data)
    _decimate_obj(shoe_obj, 0.40)
    created_objs.append(shoe_obj)

    # 4. Neatly parted hair + low ponytail
    eye_z = 0.5 * (eye_l.z + eye_r.z)
    crown_z = float(verts[np.unique(faces[masks["head"]])][:, 2].max())

    def e_scalp(c: np.ndarray) -> bool:
        fwd = (Vector((float(c[0]), float(c[1]), 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(facing)
        lat = abs(float(c[0]) - head_pos.x)
        return (c[2] >= eye_z + 0.035 and fwd <= 0.068) or (c[2] >= eye_z - 0.015 and fwd <= 0.012 and lat >= 0.052) or (c[2] >= eye_z - 0.065 and fwd <= -0.025)

    e_cards: list[tuple[float, float, float, float, float]] = [
        (-2.65, crown_z - 0.012, 0.09, 0.042, 0.004),
        (2.65, crown_z - 0.012, 0.09, 0.042, 0.004),
        (-1.85, eye_z + 0.05, 0.11, 0.045, 0.006),
        (1.85, eye_z + 0.05, 0.11, 0.045, 0.006),
    ]
    for i in range(6):
        ang = -0.35 + (i / 5.0) * 0.70
        e_cards.append((ang, eye_z + 0.01, 0.165, 0.032, 0.026))  # low hanging ponytail locks!

    hair_obj = _build_layered_hair(
        name, arm_obj, body_obj, data, facing, preview_dir, (22, 23, 27), e_scalp, e_cards, seed=202
    )
    created_objs.append(hair_obj)

    # 5. Cull hidden skin (keep head, bare lower arms/hands, neck)
    _cull_and_decimate_body(
        body_obj,
        data,
        facing,
        lambda fi, c: bool(
            f_head_eyes[fi]
            or f_hand[fi]
            or (f_arm[fi] and not f_upper_sleeve[fi])
            or (c[2] >= neck_z - 0.025 and not f_arm[fi])
        ),
        body_ratio=0.38,
    )

    all_objs = [body_obj] + created_objs
    tot = count_total_triangles(all_objs)
    if tot > 7800:
        sr = max(0.55, 7400.0 / tot)
        for g_obj in (trouser_obj, shirt_obj, shoe_obj):
            _decimate_obj(g_obj, sr)
    return all_objs


def build_daiki_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Daiki: Soiled off-white crewneck T-shirt, heather-grey sweatpants w/ ribbed ankle cuffs, barefoot, short choppy dark-brown crop."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck01").z
    waist_z = bhead("spine02").z
    hip_hem_z = waist_z - 0.13
    ankle_z = max(bhead("foot.L").z, bhead("foot.R").z) + 0.020
    elbow_l = bhead("lowerarm01.L")
    elbow_r = bhead("lowerarm01.R")
    sh_l = bhead("upperarm01.L")
    sh_r = bhead("upperarm01.R")
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    head_pos = bhead("head")

    arm_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    upperarm_bones = {i for i, lbl in enumerate(bone_labels) if "upperarm" in lbl}
    is_arm_vert = np.array([int(data["v_bone_idx"][vi, 0]) in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35 for vi in range(len(verts))], dtype=bool)
    is_uarm_vert = np.array([int(data["v_bone_idx"][vi, 0]) in upperarm_bones and float(data["v_bone_w"][vi, 0]) > 0.35 for vi in range(len(verts))], dtype=bool)

    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_head_eyes = (
        masks["head"] | masks["eye_front.L"] | masks["eye_front.R"]
        | masks["eye_back.L"] | masks["eye_back.R"]
        | masks["eye_cavity.L"] | masks["eye_cavity.R"] | masks["mouth_cavity"]
    )
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)
    f_upper_sleeve = np.zeros(len(faces), dtype=bool)
    for fi in range(len(faces)):
        if np.any(is_uarm_vert[faces[fi]]):
            pt = Vector((float(f_cent[fi, 0]), float(f_cent[fi, 1]), float(f_cent[fi, 2])))
            dl = (pt - sh_l).length / max(0.05, (elbow_l - sh_l).length)
            dr = (pt - sh_r).length / max(0.05, (elbow_r - sh_r).length)
            if min(dl, dr) < 0.58:
                f_upper_sleeve[fi] = True

    _setup_body_skin_and_eyes(name, body_obj, masks, (0.58, 0.44, 0.36, 1.0))
    mat_sweats = make_pbr_material(f"{name}_TrouserMat", (0.44, 0.46, 0.48, 1.0), roughness=0.90)
    mat_tee = make_pbr_material(f"{name}_ShirtMat", (0.72, 0.69, 0.62, 1.0), roughness=0.88)

    created_objs: list[bpy.types.Object] = []

    # 1. Loose grey sweatpants ending cleanly above ankle bone (so bare feet remain exposed)
    f_trouser = (f_cent[:, 2] <= waist_z + 0.04) & (f_cent[:, 2] >= ankle_z) & (~f_foot) & (~f_arm) & (~f_hand)
    trouser_obj = extract_garment_shell(
        f"{name}_Trousers", body_obj, f_trouser, 0.014, mat_sweats, smooth_iters=3, solidify_m=0.004
    )
    transfer_weights_kdtree(trouser_obj, arm_obj, kd, data)
    _decimate_obj(trouser_obj, 0.30)
    created_objs.append(trouser_obj)

    # 2. Soiled short-sleeve crewneck T-shirt
    f_shirt = (
        ((f_cent[:, 2] >= hip_hem_z) & (f_cent[:, 2] <= neck_z - 0.005) & (~f_arm) & (~f_head_eyes))
        | f_upper_sleeve
    )
    shirt_obj = extract_garment_shell(
        f"{name}_Shirt", body_obj, f_shirt, 0.009, mat_tee, smooth_iters=2, solidify_m=0.0035, rim_only=True
    )
    transfer_weights_kdtree(shirt_obj, arm_obj, kd, data)
    _decimate_obj(shirt_obj, 0.28)
    created_objs.append(shirt_obj)

    # 3. Short choppy dark-brown crop hair
    eye_z = 0.5 * (eye_l.z + eye_r.z)
    crown_z = float(verts[np.unique(faces[masks["head"]])][:, 2].max())

    def d_scalp(c: np.ndarray) -> bool:
        fwd = (Vector((float(c[0]), float(c[1]), 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(facing)
        lat = abs(float(c[0]) - head_pos.x)
        return (c[2] >= eye_z + 0.044 and fwd <= 0.064) or (c[2] >= eye_z and fwd <= 0.012 and lat >= 0.056) or (c[2] >= eye_z - 0.048 and fwd <= -0.025)

    d_cards: list[tuple[float, float, float, float, float]] = []
    for i in range(12):
        ang = -3.0 + (i / 11.0) * 6.0
        d_cards.append((ang, crown_z - 0.010, 0.048, 0.036, 0.005))

    hair_obj = _build_layered_hair(
        name, arm_obj, body_obj, data, facing, preview_dir, (36, 31, 28), d_scalp, d_cards, seed=303
    )
    created_objs.append(hair_obj)

    # 4. Cull hidden torso/upper legs while keeping head, arms below sleeves, and BARE FEET!
    _cull_and_decimate_body(
        body_obj,
        data,
        facing,
        lambda fi, c: bool(
            f_head_eyes[fi]
            or f_hand[fi]
            or f_foot[fi]
            or (c[2] <= ankle_z + 0.035)
            or (f_arm[fi] and not f_upper_sleeve[fi])
            or (c[2] >= neck_z - 0.028 and not f_arm[fi])
        ),
        keep_feet_detail=True,
        body_ratio=0.40,
    )

    all_objs = [body_obj] + created_objs
    tot = count_total_triangles(all_objs)
    if tot > 7800:
        sr = max(0.55, 7400.0 / tot)
        for g_obj in (trouser_obj, shirt_obj):
            _decimate_obj(g_obj, sr)
    return all_objs


def build_mio_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    """Mio: Necrotic grey-blue gaunt body, sleeveless soiled slip dress with jagged torn knee hem, barefoot, long wet stringy black hair."""
    verts = data["verts"]
    faces = data["faces"]
    masks = data["part_masks"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    kd = build_body_kdtree(verts)

    def bhead(label: str) -> Vector:
        idx = bone_labels.index(label)
        return Vector((float(heads[idx, 0]), float(heads[idx, 1]), float(heads[idx, 2])))

    neck_z = bhead("neck01").z
    chest_z = bhead("spine04").z
    waist_z = bhead("spine02").z
    knee_z = 0.5 * (bhead("lowerleg01.L").z + bhead("lowerleg01.R").z)
    eye_l = bhead("eye.L")
    eye_r = bhead("eye.R")
    head_pos = bhead("head")
    spine_center = bhead("spine03")

    arm_bones = {
        i for i, lbl in enumerate(bone_labels)
        if any(k in lbl for k in ("upperarm", "lowerarm", "wrist", "finger", "metacarpal"))
    }
    is_arm_vert = np.array([int(data["v_bone_idx"][vi, 0]) in arm_bones and float(data["v_bone_w"][vi, 0]) > 0.35 for vi in range(len(verts))], dtype=bool)
    f_cent = verts[faces].mean(axis=1)
    f_hand = masks["hand.L"] | masks["hand.R"]
    f_foot = masks["foot.L"] | masks["foot.R"]
    f_head_eyes = (
        masks["head"] | masks["eye_front.L"] | masks["eye_front.R"]
        | masks["eye_back.L"] | masks["eye_back.R"]
        | masks["eye_cavity.L"] | masks["eye_cavity.R"] | masks["mouth_cavity"]
    )
    f_arm = np.any(is_arm_vert[faces], axis=1) & (~f_hand)

    _setup_body_skin_and_eyes(name, body_obj, masks, (0.48, 0.51, 0.54, 1.0))
    mat_dress = make_pbr_material(f"{name}_DressMat", (0.64, 0.61, 0.55, 1.0), roughness=0.92)
    mat_dress.use_backface_culling = False

    created_objs: list[bpy.types.Object] = []

    # 1. Sleeveless tattered slip dress: bodice shell on torso + flared pleated skirt down to knees w/ ragged jagged hem!
    skirt_top_z = waist_z + 0.04
    skirt_bot_z = knee_z + 0.02
    f_bodice = (
        (f_cent[:, 2] >= waist_z - 0.02)
        & (f_cent[:, 2] <= chest_z + 0.10)
        & (~f_arm)
        & (~f_head_eyes)
    )
    dress_obj = extract_garment_shell(
        f"{name}_Dress", body_obj, f_bodice, 0.008, mat_dress, smooth_iters=2, solidify_m=0.0, rim_only=False
    )
    _decimate_obj(dress_obj, 0.35)

    # Flared knee-length ragged skirt shell + thin spaghetti shoulder straps built in bmesh
    bm_d = bmesh.new()
    rings_n = 7
    segs_n = 26
    rng_m = np.random.default_rng(666)
    z_levels = np.linspace(skirt_top_z, skirt_bot_z, rings_n)
    ring_verts: list[list[bmesh.types.BMVert]] = []
    for ri, z_lvl in enumerate(z_levels):
        t = ri / (rings_n - 1)
        rx = 0.155 + t * 0.095
        ry = 0.115 + t * 0.075
        row = []
        for si in range(segs_n):
            ang = (si / segs_n) * math.pi * 2.0
            fold = 0.009 * math.sin(ang * 7.0 + t * 1.4) * t
            jag = 0.0
            if ri == rings_n - 1:
                jag = (0.035 if si % 2 == 0 else -0.028) + float(rng_m.uniform(-0.015, 0.015))
            vx = spine_center.x + math.cos(ang) * (rx + fold)
            vy = spine_center.y + math.sin(ang) * (ry + fold)
            row.append(bm_d.verts.new(Vector((vx, vy, float(z_lvl) + jag))))
        ring_verts.append(row)
    for ri in range(rings_n - 1):
        for si in range(segs_n):
            nsi = (si + 1) % segs_n
            bm_d.faces.new([ring_verts[ri][si], ring_verts[ri][nsi], ring_verts[ri + 1][nsi], ring_verts[ri + 1][si]])

    # Thin straps over shoulders connecting front chest to back bodice
    strap_base_z = chest_z + 0.08
    shoulder_top_z = neck_z - 0.035
    for sx in (-0.095, 0.095):
        pts_st = [
            Vector((spine_center.x + sx, spine_center.y, strap_base_z)) + facing * 0.085,
            Vector((spine_center.x + sx, spine_center.y, shoulder_top_z)) + facing * 0.015,
            Vector((spine_center.x + sx, spine_center.y, shoulder_top_z)) - facing * 0.025,
            Vector((spine_center.x + sx, spine_center.y, strap_base_z)) - facing * 0.088,
        ]
        for k in range(len(pts_st) - 1):
            mid_p = (pts_st[k] + pts_st[k + 1]) * 0.5
            vec_p = pts_st[k + 1] - pts_st[k]
            rot_p = vec_p.to_track_quat("Z", "Y").to_matrix().to_4x4()
            bmesh.ops.create_cube(
                bm_d, size=1.0, matrix=Matrix.Translation(mid_p) @ rot_p @ Matrix.Diagonal((0.016, 0.005, vec_p.length + 0.004, 1.0))
            )

    skirt_obj = _build_bmesh_object(f"{name}_Skirt", bm_d, [mat_dress])
    bpy.ops.object.select_all(action="DESELECT")
    dress_obj.select_set(True)
    skirt_obj.select_set(True)
    bpy.context.view_layer.objects.active = dress_obj
    bpy.ops.object.join()
    transfer_weights_kdtree(dress_obj, arm_obj, kd, data)
    created_objs.append(dress_obj)

    # 2. Long wet stringy black hair draping over shoulders & chest sides (face clear!)
    eye_z = 0.5 * (eye_l.z + eye_r.z)
    crown_z = float(verts[np.unique(faces[masks["head"]])][:, 2].max())

    def m_scalp(c: np.ndarray) -> bool:
        fwd = (Vector((float(c[0]), float(c[1]), 0.0)) - Vector((head_pos.x, head_pos.y, 0.0))).dot(facing)
        lat = abs(float(c[0]) - head_pos.x)
        return (c[2] >= eye_z + 0.042 and fwd <= 0.062) or (c[2] >= eye_z - 0.02 and fwd <= 0.008 and lat >= 0.055) or (c[2] >= eye_z - 0.07 and fwd <= -0.025)

    m_cards: list[tuple[float, float, float, float, float]] = []
    # Long wet side/chest framing strands keeping center face clear
    for yaw_o in (-2.45, -2.10, -1.75, 2.45, 2.10, 1.75):
        m_cards.append((yaw_o, crown_z - 0.015, 0.42, 0.040, 0.025))
    # Dense long wet back hair draping down upper back & shoulders
    for i in range(18):
        ang = -1.65 + (i / 17.0) * 3.30
        m_cards.append((ang, crown_z - 0.018, 0.44, 0.046, 0.032))

    hair_obj = _build_layered_hair(
        name, arm_obj, body_obj, data, facing, preview_dir, (18, 20, 24), m_scalp, m_cards, seed=666
    )
    created_objs.append(hair_obj)

    # 3. Cull only torso skin inside slip dress bodice; keep arms, hands, lower legs, bare feet, neck, head!
    _cull_and_decimate_body(
        body_obj,
        data,
        facing,
        lambda fi, c: bool(
            f_head_eyes[fi]
            or f_arm[fi]
            or f_hand[fi]
            or f_foot[fi]
            or (c[2] <= knee_z + 0.08)
            or (c[2] >= chest_z + 0.07)
        ),
        keep_feet_detail=True,
        body_ratio=0.40,
    )

    all_objs = [body_obj] + created_objs
    tot = count_total_triangles(all_objs)
    if tot > 7800:
        sr = max(0.55, 7400.0 / tot)
        _decimate_obj(dress_obj, sr)
    return all_objs


def build_character_wardrobe_and_hair(
    name: str,
    arm_obj: bpy.types.Object,
    body_obj: bpy.types.Object,
    data: dict[str, Any],
    facing: Vector,
    preview_dir: Path,
) -> list[bpy.types.Object]:
    cid = name.lower()
    if cid == "sato":
        return build_sato_wardrobe_and_hair(name, arm_obj, body_obj, data, facing, preview_dir)
    if cid == "haruto":
        return build_haruto_wardrobe_and_hair(name, arm_obj, body_obj, data, facing, preview_dir)
    if cid == "emi":
        return build_emi_wardrobe_and_hair(name, arm_obj, body_obj, data, facing, preview_dir)
    if cid == "daiki":
        return build_daiki_wardrobe_and_hair(name, arm_obj, body_obj, data, facing, preview_dir)
    if cid == "mio":
        return build_mio_wardrobe_and_hair(name, arm_obj, body_obj, data, facing, preview_dir)
    raise ValueError(f"Unsupported character wardrobe: {name}")


def _unwrap_into_tile(
    obj: bpy.types.Object,
    tile_uv: tuple[float, float, float, float],
    keep_existing_uv: bool = False,
    only_material_idx: int | None = None,
) -> None:
    """Pure-Python context-free UV layout (no bpy.ops.uv UI editor dependency) into (u0, v0, u1, v1)."""
    mesh = obj.data
    if "UVMap" not in mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers["UVMap"]
    mesh.uv_layers.active = uv_layer
    uv_data = uv_layer.data

    polys = [
        p for p in mesh.polygons
        if (only_material_idx is None or p.material_index == only_material_idx)
    ]
    if not polys:
        return

    u0, v0, u1, v1 = tile_uv
    tw, th = (u1 - u0), (v1 - v0)

    if keep_existing_uv:
        sel_loops = [li for p in polys for li in p.loop_indices]
        coords = np.array([[uv_data[li].uv[0], uv_data[li].uv[1]] for li in sel_loops], dtype=np.float32)
        umin, vmin = coords.min(axis=0)
        umax, vmax = coords.max(axis=0)
        du = max(1e-5, float(umax - umin))
        dv = max(1e-5, float(vmax - vmin))
        for li, (u, v) in zip(sel_loops, coords):
            nu = u0 + ((float(u) - float(umin)) / du) * tw
            nv = v0 + ((float(v) - float(vmin)) / dv) * th
            uv_data[li].uv = (nu, nv)
        return

    # 6-direction normal-bucket box projection arranged in a 3x2 sub-grid inside tile_uv
    verts_m = mesh.vertices
    buckets: list[list[bpy.types.MeshPolygon]] = [[] for _ in range(6)]
    for p in polys:
        n = p.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        if ay >= ax and ay >= az:
            b_idx = 0 if n.y >= 0.0 else 1  # Back (+Y), Front (-Y)
        elif ax >= az:
            b_idx = 2 if n.x >= 0.0 else 3  # Left (+X), Right (-X)
        else:
            b_idx = 4 if n.z >= 0.0 else 5  # Top (+Z), Bottom (-Z)
        buckets[b_idx].append(p)

    # Projection axis pairs per bucket: (2D horizontal coord, 2D vertical coord)
    def proj_2d(co: Vector, b_idx: int) -> tuple[float, float]:
        if b_idx == 0:
            return (co.x, co.z)
        elif b_idx == 1:
            return (-co.x, co.z)
        elif b_idx == 2:
            return (co.y, co.z)
        elif b_idx == 3:
            return (-co.y, co.z)
        elif b_idx == 4:
            return (co.x, co.y)
        return (co.x, -co.y)

    cols, rows = 3, 2
    cw = tw / cols
    ch = th / rows
    pad_u = cw * 0.045
    pad_v = ch * 0.045

    for b_idx, b_polys in enumerate(buckets):
        if not b_polys:
            continue
        gx = b_idx % cols
        gy = b_idx // cols
        cu0 = u0 + gx * cw + pad_u
        cv0 = v0 + gy * ch + pad_v
        cu1 = u0 + (gx + 1) * cw - pad_u
        cv1 = v0 + (gy + 1) * ch - pad_v
        ctw = max(1e-5, cu1 - cu0)
        cth = max(1e-5, cv1 - cv0)

        pts = []
        loop_refs = []
        for p in b_polys:
            for li in p.loop_indices:
                vi = mesh.loops[li].vertex_index
                px, py = proj_2d(verts_m[vi].co, b_idx)
                pts.append((px, py))
                loop_refs.append(li)
        arr = np.array(pts, dtype=np.float32)
        pmin_x, pmin_y = float(arr[:, 0].min()), float(arr[:, 1].min())
        pmax_x, pmax_y = float(arr[:, 0].max()), float(arr[:, 1].max())
        pdx = max(1e-5, pmax_x - pmin_x)
        pdy = max(1e-5, pmax_y - pmin_y)
        for li, (px, py) in zip(loop_refs, arr):
            uv_data[li].uv = (
                cu0 + ((float(px) - pmin_x) / pdx) * ctw,
                cv0 + ((float(py) - pmin_y) / pdy) * cth,
            )


def _segment_single_view(
    rgb: np.ndarray,
    view_kind: str = "front",
    crotch_ratio_hint: float | None = None,
) -> dict[str, Any]:
    """Segment foreground, bleed colors outward cleanly, and locate 2D anatomical landmarks for front/side/back."""
    h, w = rgb.shape[:2]

    borders = np.concatenate([
        rgb[:16, :, :].reshape(-1, 3),
        rgb[:, :16, :].reshape(-1, 3),
        rgb[:, -16:, :].reshape(-1, 3),
    ], axis=0)
    bg_rgb = np.median(borders, axis=0)
    dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)
    raw_fg = (dist > 22.0).astype(np.uint8)
    kernel3 = np.ones((3, 3), np.uint8)
    raw_fg = cv2.morphologyEx(raw_fg, cv2.MORPH_CLOSE, kernel3, iterations=1)

    num_cc, labels, stats, _ = cv2.connectedComponentsWithStats(raw_fg, connectivity=8)
    if num_cc > 1:
        best_id = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg = (labels == best_id).astype(np.uint8)
    else:
        fg = raw_fg

    # Erode 3px to strip dark studio halo completely, then dilate outward 20px into background
    core_fg = cv2.erode(fg, kernel3, iterations=3)
    filled = rgb.copy()
    valid = core_fg > 0
    for _ in range(20):
        if valid.all():
            break
        v_f = valid.astype(np.float32)
        num = cv2.boxFilter(filled * v_f[:, :, None], ddepth=-1, ksize=(3, 3), normalize=False)
        den = cv2.boxFilter(v_f, ddepth=-1, ksize=(3, 3), normalize=False)
        grow = (~valid) & (den > 0.5)
        filled[grow] = num[grow] / den[grow, None]
        valid = valid | grow

    ys, xs = np.where(fg > 0)
    if len(ys) == 0:
        raise ValueError(f"Empty foreground silhouette detected in {view_kind} reference")
    y_crown = float(ys.min())
    y_feet = float(ys.max())
    body_h = max(100.0, y_feet - y_crown)

    # Centerline: for side view, use thigh/pelvis midline so backpack protrusion doesn't pull centerline back!
    if view_kind == "side":
        leg_y0, leg_y1 = int(y_crown + body_h * 0.54), int(y_crown + body_h * 0.78)
        mid_band_xs = np.where(fg[leg_y0:leg_y1] > 0)[1]
    else:
        waist_y0 = int(y_crown + body_h * 0.34)
        waist_y1 = int(y_crown + body_h * 0.44)
        mid_band_xs = np.where(fg[waist_y0:waist_y1] > 0)[1]
    img_cx = float(np.median(mid_band_xs)) if len(mid_band_xs) else w * 0.5

    # Neck pinch (narrowest silhouette row between 13% and 21% down from crown)
    neck_y0, neck_y1 = int(y_crown + body_h * 0.13), int(y_crown + body_h * 0.21)
    y_neck = float(neck_y0 + neck_y1) * 0.5
    min_nw = 1e9
    for ry in range(neck_y0, neck_y1):
        rxs = np.where(fg[ry] > 0)[0]
        if len(rxs) > 8:
            span = float(rxs[-1] - rxs[0])
            if span < min_nw:
                min_nw = span
                y_neck = float(ry)

    # Detect exact 2D eye line on front view so photo eyes/glasses lock onto 3D eyeballs vertically!
    head_h = max(20.0, y_neck - y_crown)
    y_eyes = y_crown + head_h * 0.46
    if view_kind == "front":
        hy0 = max(0, int(y_crown))
        hy1 = min(h, int(y_neck + head_h * 0.08))
        hx0 = max(0, int(img_cx - head_h * 0.65))
        hx1 = min(w, int(img_cx + head_h * 0.65))
        roi_gray = cv2.cvtColor(np.clip(rgb[hy0:hy1, hx0:hx1], 0, 255).astype(np.uint8), cv2.COLOR_RGB2GRAY)
        detected_ys: list[float] = []
        try:
            eye_xml = getattr(cv2.data, "haarcascades", "") + "haarcascade_eye.xml"
            if eye_xml and Path(eye_xml).exists():
                ec = cv2.CascadeClassifier(eye_xml)
                eyes = ec.detectMultiScale(roi_gray, scaleFactor=1.06, minNeighbors=5, minSize=(max(8, int(head_h * 0.10)), max(6, int(head_h * 0.06))))
                for ex, ey, ew, eh in eyes:
                    cy_e = hy0 + ey + eh * 0.5
                    if y_crown + head_h * 0.30 <= cy_e <= y_crown + head_h * 0.62:
                        detected_ys.append(float(cy_e))
        except Exception:
            pass
        if len(detected_ys) >= 2:
            y_eyes = float(np.median(detected_ys))
        else:
            # Fallback: find sharpest horizontal dark band (eyes + brows) inside 36%-56% of head height
            ry_a = max(0, int(y_crown + head_h * 0.34))
            ry_b = min(h, int(y_crown + head_h * 0.56))
            rx_a = max(0, int(img_cx - head_h * 0.28))
            rx_b = min(w, int(img_cx + head_h * 0.28))
            gray_band = np.mean(rgb[ry_a:ry_b, rx_a:rx_b], axis=2)
            row_luma = np.mean(gray_band, axis=1)
            if len(row_luma) >= 5:
                y_eyes = float(ry_a + int(np.argmin(row_luma)))

    # Crotch gap (front/back have leg separation; side uses hint)
    if crotch_ratio_hint is not None:
        y_crotch = y_crown + body_h * crotch_ratio_hint
    else:
        y_crotch = y_crown + body_h * 0.51
        c_x0, c_x1 = max(0, int(img_cx - 4)), min(w, int(img_cx + 5))
        for ry in range(int(y_crown + body_h * 0.44), int(y_crown + body_h * 0.62)):
            if np.mean(fg[ry, c_x0:c_x1]) < 0.25:
                y_crotch = float(ry)
                break

    eye_row = max(0, min(h - 1, int(round(y_eyes))))
    eye_xs = np.where(fg[eye_row] > 0)[0]
    ref_head_hw = float(eye_xs[-1] - eye_xs[0]) * 0.5 if len(eye_xs) > 10 else body_h * 0.055

    waist_scan_y = int(y_crown + body_h * 0.36)
    max_scan = int(body_h * 0.15)
    l_hw = max_scan
    for dx in range(1, max_scan):
        if int(img_cx) - dx >= 0 and fg[waist_scan_y, int(img_cx) - dx] == 0:
            l_hw = dx
            break
    r_hw = max_scan
    for dx in range(1, max_scan):
        if int(img_cx) + dx < w and fg[waist_scan_y, int(img_cx) + dx] == 0:
            r_hw = dx
            break
    ref_torso_hw = max(body_h * 0.082, 0.5 * (l_hw + r_hw))

    # 2D arm line detection (Screen Left vs Screen Right)
    arm_y0, arm_y1 = int(y_crown + body_h * 0.24), int(y_crown + body_h * 0.66)
    arm_slice = fg[arm_y0:arm_y1]
    ay, ax = np.where(arm_slice > 0)
    ay = ay + arm_y0
    r_mask = ax < (img_cx - ref_torso_hw * 1.15)
    l_mask = ax > (img_cx + ref_torso_hw * 1.15)

    def arm_endpoints(mask_pts: np.ndarray, side_sign: float) -> tuple[tuple[float, float], tuple[float, float]]:
        sh_x = img_cx + side_sign * ref_torso_hw * 0.92
        sh_y = y_neck + (y_crotch - y_neck) * 0.16
        if mask_pts.sum() < 20:
            return (sh_x, sh_y), (sh_x + side_sign * body_h * 0.12, sh_y + body_h * 0.34)
        pts_x = ax[mask_pts].astype(np.float32)
        pts_y = ay[mask_pts].astype(np.float32)
        score = pts_y + side_sign * pts_x * 0.85
        top_k = np.argsort(score)[-max(15, len(score) // 18):]
        return (sh_x, sh_y), (float(np.median(pts_x[top_k])), float(np.median(pts_y[top_k])))

    sh_neg_2d, hand_neg_2d = arm_endpoints(r_mask, -1.0)
    sh_pos_2d, hand_pos_2d = arm_endpoints(l_mask, +1.0)

    def sample_patch(yc: float, xc: float, half: int = 18) -> tuple[np.ndarray, np.ndarray]:
        y0 = max(0, min(h - half * 2, int(yc - half)))
        x0 = max(0, min(w - half * 2, int(xc - half)))
        patch = filled[y0 : y0 + half * 2, x0 : x0 + half * 2]
        blur = cv2.GaussianBlur(patch, (15, 15), 0)
        detail = np.clip(patch - blur, -16.0, 16.0)
        base = np.median(patch.reshape(-1, 3), axis=0)
        return base, detail

    cheek_y = y_eyes + (y_neck - y_eyes) * 0.36
    skin_base, skin_detail = sample_patch(cheek_y, img_cx - ref_head_hw * 0.32, half=10)
    hair_y = int(y_crown + max(5.0, head_h * 0.06))
    hair_base, _ = sample_patch(hair_y, img_cx, half=8)
    # Sample flat interior outer garment patch (side chest, completely clear of center buttons/V-neck!)
    outer_y = y_neck + (y_crotch - y_neck) * 0.42
    outer_base, outer_detail = sample_patch(outer_y, img_cx - ref_torso_hw * 0.62, half=16)
    tr_y = y_crotch + (y_feet - y_crotch) * 0.32
    tr_base, tr_detail = sample_patch(tr_y, img_cx - ref_torso_hw * 0.42, half=16)
    sh_y = y_neck + (y_crotch - y_neck) * 0.14
    shirt_base, shirt_detail = sample_patch(sh_y, img_cx + ref_torso_hw * 0.14, half=10)
    sl_y = y_feet - body_h * 0.028
    sl_base, sl_detail = sample_patch(sl_y, img_cx - ref_torso_hw * 0.50, half=10)

    return {
        "rgb": filled,
        "fg": core_fg,
        "w": w,
        "h": h,
        "y_crown": y_crown,
        "y_eyes": y_eyes,
        "y_neck": y_neck,
        "y_crotch": y_crotch,
        "y_feet": y_feet,
        "body_h": body_h,
        "img_cx": img_cx,
        "ref_head_hw": ref_head_hw,
        "ref_torso_hw": ref_torso_hw,
        "sh_pos_2d": np.array(sh_pos_2d, dtype=np.float32),
        "hand_pos_2d": np.array(hand_pos_2d, dtype=np.float32),
        "sh_neg_2d": np.array(sh_neg_2d, dtype=np.float32),
        "hand_neg_2d": np.array(hand_neg_2d, dtype=np.float32),
        "skin_base": skin_base,
        "skin_detail": skin_detail,
        "hair_base": hair_base,
        "outer_base": outer_base,
        "outer_detail": outer_detail,
        "tr_base": tr_base,
        "tr_detail": tr_detail,
        "shirt_base": shirt_base,
        "shirt_detail": shirt_detail,
        "sl_base": sl_base,
        "sl_detail": sl_detail,
    }


def _analyze_character_references(spec: dict[str, Any]) -> dict[str, Any]:
    """Load single front reference or 3-panel turnaround sheet (Front | Side | Back)."""
    refs = spec.get("references", [])
    if isinstance(refs, list):
        front_rel = refs[0] if refs else None
        sheet_rel = None
    elif isinstance(refs, dict):
        front_rel = refs.get("front")
        sheet_rel = refs.get("sheet")
    else:
        front_rel, sheet_rel = None, None

    if not front_rel and not sheet_rel:
        raise FileNotFoundError(f"No reference image listed in spec for {spec.get('id', '?')}")

    def load_rgb(rel_path: str) -> np.ndarray:
        p = REPO_ROOT / rel_path
        bgr = cv2.imread(str(p), cv2.IMREAD_COLOR)
        if bgr is None:
            raise FileNotFoundError(f"Could not read reference image: {p}")
        return cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB).astype(np.float32)

    if sheet_rel:
        sheet_rgb = load_rgb(sheet_rel)
        sw = sheet_rgb.shape[1]
        t1 = sw // 3
        t2 = (2 * sw) // 3
        front_panel = _segment_single_view(sheet_rgb[:, :t1], view_kind="front")
        crotch_ratio = (front_panel["y_crotch"] - front_panel["y_crown"]) / max(1.0, front_panel["body_h"])
        side_panel = _segment_single_view(sheet_rgb[:, t1:t2], view_kind="side", crotch_ratio_hint=crotch_ratio)
        back_panel = _segment_single_view(sheet_rgb[:, t2:], view_kind="back", crotch_ratio_hint=crotch_ratio)
        if front_rel:
            front_hi = _segment_single_view(load_rgb(front_rel), view_kind="front")
            # Keep high-res solo portrait front face/garment if available, while turnaround stays synced
            front_view = front_hi
        else:
            front_view = front_panel
        return {"front": front_view, "side": side_panel, "back": back_panel}

    assert front_rel is not None
    return {"front": _segment_single_view(load_rgb(front_rel), view_kind="front"), "side": None, "back": None}


def _draw_hair_strip_in_atlas(
    atlas: np.ndarray,
    hair_rgb: np.ndarray,
    rect_uv: tuple[float, float, float, float],
    seed: int = 77,
) -> None:
    """Paint high-detail combed hair strand alpha cutout into dedicated top strip of 1024 atlas."""
    ah, aw = atlas.shape[:2]
    u0, v0, u1, v1 = rect_uv
    px0 = max(0, int(round(u0 * (aw - 1))))
    px1 = min(aw, int(round(u1 * (aw - 1))) + 1)
    py0 = max(0, int(round((1.0 - v1) * (ah - 1))))
    py1 = min(ah, int(round((1.0 - v0) * (ah - 1))) + 1)
    tw, th = max(8, px1 - px0), max(8, py1 - py0)

    strip = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    draw = ImageDraw.Draw(strip)
    rng = np.random.default_rng(seed)
    r0, g0, b0 = float(hair_rgb[0]), float(hair_rgb[1]), float(hair_rgb[2])

    # Rich solid under-wash so hair cards blend seamlessly without barcode gaps
    for y in range(th):
        vt = y / max(1.0, float(th - 1))
        root_sh = 0.72 + 0.28 * min(1.0, vt / 0.28)
        alpha_b = int(240 * (1.0 - max(0.0, (vt - 0.60) / 0.40) ** 1.3))
        cr = max(0, min(255, int(r0 * root_sh * 0.90)))
        cg = max(0, min(255, int(g0 * root_sh * 0.90)))
        cb = max(0, min(255, int(b0 * root_sh * 0.90)))
        draw.line([(8, y), (tw - 8, y)], fill=(cr, cg, cb, alpha_b), width=1)

    for _ in range(460):
        x_start = float(rng.uniform(8, tw - 8))
        sway1 = float(rng.uniform(-16.0, 16.0))
        sway2 = sway1 + float(rng.uniform(-14.0, 14.0))
        shade = float(rng.uniform(0.66, 1.36))
        cr = max(0, min(255, int(r0 * shade)))
        cg = max(0, min(255, int(g0 * shade)))
        cb = max(0, min(255, int(b0 * shade)))
        thick = int(rng.integers(3, 8))
        tip_y = float(rng.uniform(th * 0.66, th - 2))
        pts = [
            (x_start, 0.0),
            (x_start + sway1 * 0.5, tip_y * 0.35),
            (x_start + sway1, tip_y * 0.68),
            (x_start + sway2, tip_y),
        ]
        draw.line(pts, fill=(cr, cg, cb, 255), width=thick)

    arr = np.array(strip, dtype=np.float32)
    yy = np.linspace(0.0, 1.0, th)[:, None]
    xx = np.linspace(0.0, 1.0, tw)[None, :]
    side_fade = np.clip(1.0 - np.abs(xx - 0.5) * 2.04, 0.0, 1.0) ** 0.45
    root_fade = np.clip(yy / 0.06, 0.0, 1.0)
    tip_fade = np.clip((1.0 - yy) / 0.26, 0.0, 1.0) ** 0.85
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
    """Project reference image(s) (front or 3-view sheet) blended by surface normal into one 1024x1024 RGBA atlas."""
    cid = character.lower()
    refs_bundle = _analyze_character_references(spec)
    front_ref = refs_bundle["front"]
    side_ref = refs_bundle["side"]
    back_ref = refs_bundle["back"]

    # 1. Assign non-overlapping UV atlas tiles across all possible garment & body parts (single 1024x1024 layout!)
    tile_map = {
        f"{character}_Body": ((0.01, 0.01, 0.49, 0.49), True),
        f"{character}_Trousers": ((0.01, 0.51, 0.36, 0.805), False),
        f"{character}_Socks": ((0.37, 0.66, 0.49, 0.805), False),
        f"{character}_Cardigan": ((0.51, 0.01, 0.99, 0.42), False),
        f"{character}_Coat": ((0.51, 0.01, 0.99, 0.42), False),
        f"{character}_Dress": ((0.51, 0.01, 0.99, 0.42), False),
        f"{character}_Shirt": ((0.51, 0.44, 0.77, 0.805), False),
        f"{character}_Hoodie": ((0.51, 0.44, 0.77, 0.805), False),
        f"{character}_Backpack": ((0.79, 0.44, 0.99, 0.63), False),
        f"{character}_Slippers": ((0.79, 0.65, 0.99, 0.805), False),
        f"{character}_Shoes": ((0.79, 0.65, 0.99, 0.805), False),
    }
    hair_cap_tile = (0.37, 0.51, 0.49, 0.65)
    hair_cards_tile = (0.01, 0.82, 0.99, 0.99)

    for obj in mesh_objs:
        if obj.name == f"{character}_Hair":
            _unwrap_into_tile(obj, hair_cap_tile, keep_existing_uv=False, only_material_idx=0)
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

    # 2. Measure 3D anatomical landmarks for projection
    verts_all = data["verts"]
    bone_labels = data["bone_labels"]
    heads = data["bone_heads"]
    tails = data["bone_tails"]

    def bh(lbl: str) -> np.ndarray:
        return heads[bone_labels.index(lbl)].astype(np.float32)

    def bt(lbl: str) -> np.ndarray:
        return tails[bone_labels.index(lbl)].astype(np.float32)

    height_3d = float(verts_all[:, 2].max() - verts_all[:, 2].min())
    neck_z = float(bh("neck01")[2])
    crotch_z = float(min(bh("upperleg01.L")[2], bh("upperleg01.R")[2]) - 0.04)

    # Measure true eyeball centers from Anny's eye_front mesh vertices (NOT bone heads deep inside sockets!)
    def _eye_mesh_center(mask_name: str, fallback: np.ndarray) -> np.ndarray:
        em = data["part_masks"].get(mask_name)
        if em is not None and np.any(em):
            pts = verts_all[np.unique(data["faces"][em])]
            return pts.mean(axis=0).astype(np.float32)
        return fallback

    eye_l_3d = _eye_mesh_center("eye_front.L", bh("eye.L"))
    eye_r_3d = _eye_mesh_center("eye_front.R", bh("eye.R"))
    eye_z_3d = float(0.5 * (eye_l_3d[2] + eye_r_3d[2]))

    head_verts = verts_all[verts_all[:, 2] >= neck_z + 0.04]
    mesh_head_hw = max(0.062, float(np.percentile(np.abs(head_verts[:, 0]), 96)))
    torso_verts = verts_all[
        (verts_all[:, 2] >= crotch_z + 0.05)
        & (verts_all[:, 2] <= bh("spine03")[2])
        & (np.abs(verts_all[:, 0]) < 0.24)
    ]
    mesh_torso_hw = max(0.115, float(np.percentile(np.abs(torso_verts[:, 0]), 95))) if len(torso_verts) else 0.155

    sh_l_3d = bh("upperarm01.L")
    sh_r_3d = bh("upperarm01.R")
    hand_l_verts = verts_all[verts_all[:, 0] > 0.25]
    hand_r_verts = verts_all[verts_all[:, 0] < -0.25]
    tip_l_3d = hand_l_verts[np.argmax(np.linalg.norm(hand_l_verts - sh_l_3d[None, :], axis=1))] if len(hand_l_verts) else bt("wrist.L")
    tip_r_3d = hand_r_verts[np.argmax(np.linalg.norm(hand_r_verts - sh_r_3d[None, :], axis=1))] if len(hand_r_verts) else bt("wrist.R")

    cx_3d = float((verts_all[:, 0].min() + verts_all[:, 0].max()) * 0.5)
    cy_3d = float((verts_all[:, 1].min() + verts_all[:, 1].max()) * 0.5)
    center_3d = np.array([cx_3d, cy_3d, 0.0], dtype=np.float32)

    right_v = Vector((0.0, 0.0, 1.0)).cross(facing).normalized()
    face_vec = np.array([facing.x, facing.y, facing.z], dtype=np.float32)
    right_vec = np.array([right_v.x, right_v.y, right_v.z], dtype=np.float32)

    scale_head_x = front_ref["ref_head_hw"] / mesh_head_hw
    scale_body_x = front_ref["ref_torso_hw"] / mesh_torso_hw
    iso_side = (side_ref["body_h"] / max(0.5, height_3d)) if side_ref is not None else 1.0
    iso_back = (back_ref["body_h"] / max(0.5, height_3d)) if back_ref is not None else 1.0
    scale_back_x = (back_ref["ref_torso_hw"] / mesh_torso_hw) if back_ref is not None else 1.0
    scale_back_x = float(np.clip(scale_back_x, iso_back * 0.85, iso_back * 1.25)) if back_ref is not None else 1.0

    hair_rgb = np.array(spec.get("hair_rgb", front_ref["hair_base"]), dtype=np.float32)
    iris_rgb = np.array(spec.get("iris_rgb", [50.0, 34.0, 25.0]), dtype=np.float32)

    S = 1024
    atlas = np.zeros((S, S, 4), dtype=np.uint8)
    hit_mask = np.zeros((S, S), dtype=bool)

    def z_to_ref_y(ref_v: dict[str, Any], z: np.ndarray) -> np.ndarray:
        return np.interp(
            z,
            [0.0, crotch_z, neck_z, eye_z_3d, height_3d],
            [ref_v["y_feet"], ref_v["y_crotch"], ref_v["y_neck"], ref_v["y_eyes"], ref_v["y_crown"]],
        )

    def sample_bilinear(ref_v: dict[str, Any], px: np.ndarray, py: np.ndarray) -> np.ndarray:
        rw, rh = ref_v["w"], ref_v["h"]
        rgb_v = ref_v["rgb"]
        x0 = np.clip(np.floor(px).astype(np.int32), 0, rw - 2)
        y0 = np.clip(np.floor(py).astype(np.int32), 0, rh - 2)
        fx = np.clip(px - x0, 0.0, 1.0)[:, None]
        fy = np.clip(py - y0, 0.0, 1.0)[:, None]
        return (
            rgb_v[y0, x0] * (1 - fx) * (1 - fy)
            + rgb_v[y0, x0 + 1] * fx * (1 - fy)
            + rgb_v[y0 + 1, x0] * (1 - fx) * fy
            + rgb_v[y0 + 1, x0 + 1] * fx * fy
        )

    def tile_detail(detail_patch: np.ndarray, px: np.ndarray, py: np.ndarray) -> np.ndarray:
        dh, dw = detail_patch.shape[:2]
        ix = np.mod(np.round(px).astype(np.int32), dw)
        iy = np.mod(np.round(py).astype(np.int32), dh)
        return detail_patch[iy, ix]

    def project_front_or_back(
        ref_v: dict[str, Any],
        P: np.ndarray,
        mirror_x: bool,
        head_scale_x: float,
        body_scale_x: float,
    ) -> tuple[np.ndarray, np.ndarray]:
        lat_sign = -1.0 if mirror_x else 1.0
        lat_x = ((P - center_3d[None, :]) @ right_vec) * lat_sign
        py = z_to_ref_y(ref_v, P[:, 2])
        sx = np.where(P[:, 2] >= neck_z, head_scale_x, body_scale_x)
        px = ref_v["img_cx"] + lat_x * sx

        sh_l_lat = float(((sh_l_3d - center_3d) @ right_vec) * lat_sign)
        sh_r_lat = float(((sh_r_3d - center_3d) @ right_vec) * lat_sign)
        sh_l_2d_exact = np.array([
            ref_v["img_cx"] + sh_l_lat * body_scale_x,
            float(z_to_ref_y(ref_v, np.array([sh_l_3d[2]], dtype=np.float32))[0]),
        ], dtype=np.float32)
        sh_r_2d_exact = np.array([
            ref_v["img_cx"] + sh_r_lat * body_scale_x,
            float(z_to_ref_y(ref_v, np.array([sh_r_3d[2]], dtype=np.float32))[0]),
        ], dtype=np.float32)

        # Pick left vs right screen-mapped hand endpoints
        hand_l_2d = ref_v["hand_neg_2d"] if mirror_x else ref_v["hand_pos_2d"]
        hand_r_2d = ref_v["hand_pos_2d"] if mirror_x else ref_v["hand_neg_2d"]

        raw_lat = (P - center_3d[None, :]) @ right_vec
        is_l_arm = (raw_lat > 0.155) & (P[:, 2] < neck_z - 0.02) & (P[:, 2] > crotch_z - 0.18)
        is_r_arm = (raw_lat < -0.155) & (P[:, 2] < neck_z - 0.02) & (P[:, 2] > crotch_z - 0.18)

        for arm_mask, sh3, tip3, sh2, tip2 in (
            (is_l_arm, sh_l_3d, tip_l_3d, sh_l_2d_exact, hand_l_2d),
            (is_r_arm, sh_r_3d, tip_r_3d, sh_r_2d_exact, hand_r_2d),
        ):
            if not arm_mask.any():
                continue
            Pa = P[arm_mask]
            sh3_lat = float((sh3 - center_3d) @ right_vec) * lat_sign
            tip3_lat = float((tip3 - center_3d) @ right_vec) * lat_sign
            p_lat = ((Pa - center_3d[None, :]) @ right_vec) * lat_sign
            a3 = np.array([tip3_lat - sh3_lat, tip3[2] - sh3[2]], dtype=np.float32)
            a3_len = max(1e-4, float(np.linalg.norm(a3)))
            u3 = a3 / a3_len
            p3 = np.array([-u3[1], u3[0]], dtype=np.float32)
            rel = np.stack([p_lat - sh3_lat, Pa[:, 2] - sh3[2]], axis=1)
            t_along = (rel @ u3) / a3_len
            d_perp = rel @ p3

            valid_a = t_along > 0.0
            if not valid_a.any():
                continue
            a2 = tip2 - sh2
            a2_len = max(1.0, float(np.linalg.norm(a2)))
            u2 = a2 / a2_len
            p2 = np.array([-u2[1], u2[0]], dtype=np.float32)
            mapped = sh2[None, :] + t_along[:, None] * a2[None, :] + (d_perp * body_scale_x * 0.92)[:, None] * p2[None, :]
            blend = np.clip(t_along / 0.22, 0.0, 1.0)
            blend = blend * blend * (3.0 - 2.0 * blend)
            px[arm_mask] = np.where(valid_a, (1.0 - blend) * px[arm_mask] + blend * mapped[:, 0], px[arm_mask])
            py[arm_mask] = np.where(valid_a, (1.0 - blend) * py[arm_mask] + blend * mapped[:, 1], py[arm_mask])

        return px, py

    def shade_texels(P: np.ndarray, N: np.ndarray, part: str, u_arr: np.ndarray, v_arr: np.ndarray) -> np.ndarray:
        n_len = np.maximum(1e-6, np.linalg.norm(N, axis=1, keepdims=True))
        Nn = N / n_len
        dot_f = np.sum(Nn * face_vec[None, :], axis=1)
        dot_s = np.abs(np.sum(Nn * right_vec[None, :], axis=1))

        if part == "eye":
            is_left = P[:, 0] > cx_3d
            ec = np.where(is_left[:, None], eye_l_3d[None, :], eye_r_3d[None, :])
            dx = P[:, 0] - ec[:, 0]
            dz = P[:, 2] - ec[:, 2]
            r = np.sqrt(dx * dx + dz * dz)
            sclera_col = np.array([186.0, 190.0, 196.0], dtype=np.float32) if cid == "mio" else np.array([224.0, 218.0, 212.0], dtype=np.float32)
            col = np.broadcast_to(sclera_col, (len(P), 3)).copy()
            col *= np.clip(0.84 + 0.16 * np.maximum(0.0, dot_f), 0.70, 1.0)[:, None]
            iris = r < 0.0072
            col[iris] = iris_rgb
            limbal = (r >= 0.0058) & (r < 0.0072)
            col[limbal] = iris_rgb * 0.52
            pupil = r < 0.0032
            col[pupil] = np.array([12.0, 10.0, 10.0], dtype=np.float32)
            if cid != "mio":
                catch = (dx - 0.0014) ** 2 + (dz - 0.0016) ** 2 < 0.0012 ** 2
                col[catch] = np.array([245.0, 242.0, 236.0], dtype=np.float32)
            return np.clip(col, 0, 255)

        if part == "button":
            bcol = [26.0, 28.0, 32.0] if cid == "haruto" else [52.0, 39.0, 30.0]
            return np.full((len(P), 3), bcol, dtype=np.float32)

        if part == "badge":
            stripe = (v_arr > 0.52) & (v_arr < 0.62)
            col = np.full((len(P), 3), [232.0, 230.0, 224.0], dtype=np.float32)
            col[stripe] = np.array([56.0, 82.0, 134.0], dtype=np.float32)
            return col

        if part == "haircap":
            # Clean natural hair tone gradient with subtle directional grain (NEVER skin or cardigan texture!)
            grain = 0.88 + 0.12 * np.sin((u_arr * 90.0 + v_arr * 35.0) * math.pi)
            shade = np.clip(0.74 + 0.26 * (P[:, 2] - eye_z_3d) / 0.12, 0.66, 1.08) * grain
            return np.clip(hair_rgb[None, :] * shade[:, None], 0, 255)

        # Front projection
        px_f, py_f = project_front_or_back(front_ref, P, False, scale_head_x, scale_body_x)
        front_col = sample_bilinear(front_ref, px_f, py_f)

        # If 3-view sheet is available (Haruto), blend Front + Side + Back cleanly by surface normal!
        if side_ref is not None and back_ref is not None:
            px_b, py_b = project_front_or_back(back_ref, P, True, scale_back_x, scale_back_x)
            back_col = sample_bilinear(back_ref, px_b, py_b)

            signed_fwd = (P - center_3d[None, :]) @ face_vec
            px_s = side_ref["img_cx"] - signed_fwd * iso_side
            py_s = z_to_ref_y(side_ref, P[:, 2])
            side_col = sample_bilinear(side_ref, px_s, py_s)

            wf = np.maximum(0.0, dot_f + 0.16) ** 1.55
            wb = np.maximum(0.0, -dot_f + 0.16) ** 1.55
            ws = np.maximum(0.0, dot_s - 0.14) ** 1.85
            if part == "skin_head":
                ws = np.where(dot_f > 0.25, ws * 0.45, ws)
            lat_abs = np.abs((P - center_3d[None, :]) @ right_vec)
            ws = np.where(lat_abs > mesh_torso_hw * 1.15, ws * 0.18, ws)

            w_sum = np.maximum(1e-6, wf + wb + ws)
            blended = (wf[:, None] * front_col + wb[:, None] * back_col + ws[:, None] * side_col) / w_sum[:, None]
            return np.clip(blended, 0, 255)

        # Single-front reference: blend front photo ONLY on front-facing interior pixels; use clean uniform fabric swatches on back/sides!
        ix_chk = np.clip(np.round(px_f).astype(np.int32), 0, front_ref["w"] - 1)
        iy_chk = np.clip(np.round(py_f).astype(np.int32), 0, front_ref["h"] - 1)
        in_fg = front_ref["fg"][iy_chk, ix_chk] > 0

        w_front = np.clip((dot_f - 0.05) / 0.45, 0.0, 1.0)
        w_front = w_front * w_front * (3.0 - 2.0 * w_front)
        w_front = np.where(in_fg, w_front, 0.0)

        ao_v = np.clip(0.86 + 0.14 * np.maximum(0.0, Nn[:, 2]), 0.76, 1.04)[:, None]
        if part in ("skin_head", "skin_hand", "skin_foot"):
            back_col = (front_ref["skin_base"][None, :] + tile_detail(front_ref["skin_detail"], px_f + 17.0, py_f) * 0.25) * ao_v
        elif part in ("garment", "garment_trim"):
            back_col = (front_ref["outer_base"][None, :] + tile_detail(front_ref["outer_detail"], px_f * 1.2 + 30.0, py_f * 1.2) * 0.85) * ao_v
            if part == "garment_trim":
                back_col *= 0.84
        elif part == "trousers":
            back_col = (front_ref["tr_base"][None, :] + tile_detail(front_ref["tr_detail"], px_f * 1.2 + 25.0, py_f * 1.2) * 0.85) * ao_v
        elif part in ("shirt", "dress"):
            back_col = (front_ref["shirt_base"][None, :] + tile_detail(front_ref["shirt_detail"], px_f + 19.0, py_f) * 0.75) * ao_v
        elif part == "collar":
            back_col = np.array([56.0, 74.0, 110.0], dtype=np.float32)[None, :] + tile_detail(front_ref["shirt_detail"], px_f, py_f) * 0.5
        elif part == "socks":
            back_col = (front_ref["outer_base"][None, :] * 1.08 + tile_detail(front_ref["outer_detail"], px_f, py_f) * 0.3) * ao_v
        elif part == "footwear":
            back_col = (front_ref["sl_base"][None, :] + tile_detail(front_ref["sl_detail"], px_f, py_f) * 0.6) * ao_v
        elif part == "backpack":
            back_col = np.array([28.0, 30.0, 34.0], dtype=np.float32)[None, :] + tile_detail(front_ref["outer_detail"], px_f, py_f) * 0.4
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
        mw = obj.matrix_world
        rot_mw = mw.to_3x3()

        for lt in mesh.loop_triangles:
            if obj.name == f"{character}_Hair" and lt.material_index == 1:
                continue

            if obj.name == f"{character}_Body":
                part = "eye" if lt.material_index == 1 else "skin_head"
            elif obj.name in (f"{character}_Cardigan", f"{character}_Coat"):
                part = "button" if lt.material_index == 2 else ("garment_trim" if lt.material_index == 1 else "garment")
            elif obj.name == f"{character}_Hoodie":
                part = "garment"
            elif obj.name == f"{character}_Backpack":
                part = "backpack"
            elif obj.name == f"{character}_Trousers":
                part = "trousers"
            elif obj.name == f"{character}_Shirt":
                if cid == "emi":
                    part = "badge" if lt.material_index == 2 else ("collar" if lt.material_index == 1 else "shirt")
                else:
                    part = "shirt"
            elif obj.name == f"{character}_Dress":
                part = "dress"
            elif obj.name == f"{character}_Socks":
                part = "socks"
            elif obj.name in (f"{character}_Slippers", f"{character}_Shoes"):
                part = "footwear"
            elif obj.name == f"{character}_Hair":
                part = "haircap"
            else:
                part = "garment"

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
            n_cos = np.array([(rot_mw @ verts_m[vi].normal).normalized() for vi in lt.vertices], dtype=np.float32)
            P = ww0[:, None] * p_cos[0] + ww1[:, None] * p_cos[1] + ww2[:, None] * p_cos[2]
            N = ww0[:, None] * n_cos[0] + ww1[:, None] * n_cos[1] + ww2[:, None] * n_cos[2]

            if part == "skin_head":
                z_mean = float(P[:, 2].mean())
                if z_mean < crotch_z * 0.55:
                    part_tri = "skin_foot"
                elif z_mean < neck_z - 0.03:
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

    # 5. Paint character-matched combed hair strand alpha cutout strip inside [0.01, 0.99] x [0.82, 0.99]
    _draw_hair_strip_in_atlas(atlas, hair_rgb, hair_cards_tile)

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
        elif obj.name in (f"{character}_Slippers", f"{character}_Shoes"):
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
    stoop: float = 0.025,
) -> list[str]:
    """Create clean looping NLA tracks: idle, walk, talk, offer_key for glTF export."""
    arm_obj.animation_data_create()
    right_vec = Vector((0.0, 0.0, 1.0)).cross(facing).normalized()
    up_vec = Vector((0.0, 0.0, 1.0))
    fwd_pitch_torso = right_vec
    fwd_swing_limb = -right_vec
    lower_left_arm_axis = -facing

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"

    # Character-weighted posture + arms lowered gently from Anny A-pose
    base_stoop = {
        "spine01": [(fwd_pitch_torso, stoop * 0.9)],
        "spine02": [(fwd_pitch_torso, stoop * 1.0)],
        "spine03": [(fwd_pitch_torso, stoop * 0.9)],
        "neck01": [(fwd_pitch_torso, stoop * 1.1)],
        "head": [(fwd_pitch_torso, -stoop * 1.5)],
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

        active_slot = getattr(arm_obj.animation_data, "action_slot", None)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, act)
        strip.name = name
        if hasattr(strip, "action_slot") and active_slot is not None:
            strip.action_slot = active_slot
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

    print(f"[{character} | stage={stage}] [1/5] Generating Anny parametric mesh & skeleton...")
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
        print(f"[{character} | stage={stage}] [2/5] Building wardrobe, accessories, layered hair, and PS2 decimation...")
        mesh_objs = build_character_wardrobe_and_hair(
            character,
            arm_obj,
            body_obj,
            data,
            facing,
            preview_dir=preview_root / character,
        )
        if stage in ("textured", "final"):
            print(f"[{character} | stage={stage}] [3/5] Baking 1024px reference atlas...")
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
        print(f"[{character} | stage={stage}] [4/5] Authoring skeletal NLA animation clips...")
        default_stoop = 0.028 if character.lower() == "sato" else float(spec.get("stoop", 0.025))
        clip_names = add_character_animations(arm_obj, facing, stoop=default_stoop)

    tri_count = count_total_triangles(mesh_objs)
    print(
        f"[{character} | stage={stage}] parts={len(mesh_objs)} tris={tri_count} "
        f"bones={len(data['bone_labels'])} clips={clip_names} height={height:.3f}m"
    )

    print(f"[{character} | stage={stage}] [5/5] Exporting GLB and rendering 4 preview PNGs...")
    out_glb = out_dir / f"{character}.glb"
    export_glb(arm_obj, mesh_objs, out_glb, with_animations=(stage == "final"))
    print(f"Exported GLB -> {out_glb} ({out_glb.stat().st_size} bytes)")

    # Mute NLA tracks FIRST and explicitly reset pose bones so turnaround previews render in clean neutral A-pose!
    if arm_obj.animation_data is not None:
        arm_obj.animation_data.action = None
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = True
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.scene.frame_set(0)
    bpy.context.view_layer.update()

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


ALL_CHARACTERS = ("sato", "haruto", "emi", "daiki", "mio")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build character GLBs and preview PNGs with Anny + bpy.")
    parser.add_argument(
        "--character",
        default="sato",
        help="Character spec name (sato, haruto, emi, daiki, mio) or 'all'",
    )
    parser.add_argument(
        "--stage",
        default="final",
        choices=["bare", "body", "clothes", "textured", "final"],
        help="Pipeline stage to run",
    )
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR)
    parser.add_argument("--preview-dir", type=Path, default=DEFAULT_PREVIEW_DIR)
    args = parser.parse_args()

    targets = ALL_CHARACTERS if args.character.lower() == "all" else (args.character,)
    try:
        for char_id in targets:
            build_one(
                character=char_id,
                stage=args.stage,
                out_dir=args.out_dir,
                preview_root=args.preview_dir,
            )
    except Exception:
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
