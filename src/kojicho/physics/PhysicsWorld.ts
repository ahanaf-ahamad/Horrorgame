import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

let rapierInitPromise: Promise<typeof RAPIER> | null = null;

/** Initializes Rapier WASM once across the app lifecycle. */
export async function ensureRapier(): Promise<typeof RAPIER> {
  if (!rapierInitPromise) {
    rapierInitPromise = (async () => {
      await RAPIER.init();
      return RAPIER;
    })();
  }
  return rapierInitPromise;
}

export interface DynamicColliderBinding {
  id: string;
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
}

export type PropSoundMaterial =
  | 'cardboard'
  | 'wood'
  | 'plastic'
  | 'ceramic'
  | 'glass'
  | 'metal';

export interface DynamicPropBinding {
  id: string;
  mesh: THREE.Object3D;
  body: RAPIER.RigidBody;
  collider: RAPIER.Collider;
  material: PropSoundMaterial;
  radiusXZ: number;
  halfY: number;
  lastBumpMs: number;
  prevSpeed: number;
}

/**
 * Rapier physics wrapper with:
 * - Auto-generated static box colliders derived from visible Three.js world bounding boxes
 * - Moving kinematic box colliders synced directly to their Three.js mesh
 * - True dynamic rigid-body props pushed by player movement and gravity/friction
 * - Kinematic character controller with autostep, ground snap, slope limit, and safe uncrouch check
 * - Optional developer wireframe collider renderer generated from Rapier's live debugRender()
 */
export class PhysicsWorld {
  public readonly rapier: typeof RAPIER;
  public readonly world: RAPIER.World;
  public readonly controller: RAPIER.KinematicCharacterController;

  private readonly dynamicBindings = new Map<string, DynamicColliderBinding>();
  private readonly dynamicProps: DynamicPropBinding[] = [];
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpSize = new THREE.Vector3();
  private readonly tmpCenter = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private onPropBump?: (intensity: number, material: PropSoundMaterial, pos: THREE.Vector3) => void;

  private playerBody!: RAPIER.RigidBody;
  private playerCollider!: RAPIER.Collider;

  // Player physical dimensions (meters) — slim 0.20m radius prevents doorway/furniture snagging
  public readonly radius = 0.2;
  public readonly standHalfHeight = 0.66; // total capsule height = 2*(0.66 + 0.20) = 1.72 m
  public readonly crouchHalfHeight = 0.32; // total capsule height = 2*(0.32 + 0.20) = 1.04 m
  public readonly standEyeOffset = 0.72; // eye from capsule center -> 1.58 m above feet
  public readonly crouchEyeOffset = 0.44; // eye from capsule center -> 0.96 m above feet

  private currentHalfHeight = 0.66;
  private isCrouched = false;
  private verticalVelocity = 0;
  private grounded = false;

  private debugLines: THREE.LineSegments | null = null;
  private debugGeometry: THREE.BufferGeometry | null = null;
  private debugMaterial: THREE.LineBasicMaterial | null = null;

  constructor(rapier: typeof RAPIER) {
    this.rapier = rapier;
    this.world = new rapier.World({ x: 0, y: -18.0, z: 0 });

    const offset = 0.015;
    const controller = this.world.createCharacterController(offset);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    controller.setMinSlopeSlideAngle((52 * Math.PI) / 180);
    controller.enableAutostep(0.32, 0.12, true);
    controller.enableSnapToGround(0.32);
    controller.setSlideEnabled(true);
    this.controller = controller;
  }

  /** Spawns the player kinematic capsule so its feet rest cleanly on spawnY. */
  public createPlayer(spawnX: number, spawnY: number, spawnZ: number): void {
    this.currentHalfHeight = this.standHalfHeight;
    this.isCrouched = false;
    this.verticalVelocity = 0;

    const centerY = spawnY + this.standHalfHeight + this.radius + 0.02;
    const bodyDesc = this.rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnX,
      centerY,
      spawnZ,
    );
    this.playerBody = this.world.createRigidBody(bodyDesc);

    const colDesc = this.rapier.ColliderDesc.capsule(this.standHalfHeight, this.radius)
      .setFriction(0)
      .setRestitution(0);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);
  }

  public getPlayerFeetPosition(out: THREE.Vector3): THREE.Vector3 {
    const t = this.playerBody.translation();
    out.set(t.x, t.y - this.currentHalfHeight - this.radius, t.z);
    return out;
  }

  public getPlayerEyeY(): number {
    const t = this.playerBody.translation();
    return t.y + (this.isCrouched ? this.crouchEyeOffset : this.standEyeOffset);
  }

  public isPlayerCrouched(): boolean {
    return this.isCrouched;
  }

  public isPlayerGrounded(): boolean {
    return this.grounded;
  }

  /** Generates a fixed static box collider directly from a Three.js mesh's world bounding box. */
  public addStaticColliderFromObject(obj: THREE.Object3D): RAPIER.Collider | null {
    obj.updateWorldMatrix(true, true);
    this.tmpBox.setFromObject(obj);
    if (this.tmpBox.isEmpty()) return null;

    this.tmpBox.getSize(this.tmpSize);
    this.tmpBox.getCenter(this.tmpCenter);

    const hx = Math.max(0.01, this.tmpSize.x * 0.5);
    const hy = Math.max(0.01, this.tmpSize.y * 0.5);
    const hz = Math.max(0.01, this.tmpSize.z * 0.5);

    const colDesc = this.rapier.ColliderDesc.cuboid(hx, hy, hz).setTranslation(
      this.tmpCenter.x,
      this.tmpCenter.y,
      this.tmpCenter.z,
    );
    return this.world.createCollider(colDesc);
  }

  /** Adds a tight fixed static box collider with explicit center, half-extents, and Y rotation (avoids bloated AABBs). */
  public addStaticOrientedBox(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    rotY = 0,
  ): RAPIER.Collider {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    const colDesc = this.rapier.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(cx, cy, cz)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    return this.world.createCollider(colDesc);
  }

  /** Adds a static triangle-mesh collider for sloped ramps or angled geometry. */
  public addStaticTrimeshFromMesh(mesh: THREE.Mesh): RAPIER.Collider | null {
    mesh.updateWorldMatrix(true, false);
    const geom = mesh.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return null;

    const vertices = new Float32Array(posAttr.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < posAttr.count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mesh.matrixWorld);
      vertices[i * 3] = v.x;
      vertices[i * 3 + 1] = v.y;
      vertices[i * 3 + 2] = v.z;
    }

    let indices: Uint32Array;
    if (geom.index) {
      const idx = geom.index.array;
      indices = new Uint32Array(idx.length);
      for (let i = 0; i < idx.length; i++) {
        indices[i] = idx[i];
      }
    } else {
      indices = new Uint32Array(posAttr.count);
      for (let i = 0; i < posAttr.count; i++) {
        indices[i] = i;
      }
    }

    const colDesc = this.rapier.ColliderDesc.trimesh(vertices, indices);
    return this.world.createCollider(colDesc);
  }

  /** Creates a kinematic box collider that stays locked to a moving Three.js object (e.g. sliding/hinged door). */
  public addDynamicBoxBinding(
    id: string,
    obj: THREE.Object3D,
    explicitHalfExtents?: [number, number, number],
  ): DynamicColliderBinding | null {
    obj.updateWorldMatrix(true, true);
    let hx: number;
    let hy: number;
    let hz: number;
    if (explicitHalfExtents) {
      [hx, hy, hz] = explicitHalfExtents;
    } else {
      this.tmpBox.setFromObject(obj);
      if (this.tmpBox.isEmpty()) return null;
      this.tmpBox.getSize(this.tmpSize);
      hx = Math.max(0.01, this.tmpSize.x * 0.5);
      hy = Math.max(0.01, this.tmpSize.y * 0.5);
      hz = Math.max(0.01, this.tmpSize.z * 0.5);
    }

    obj.getWorldPosition(this.tmpPos);
    obj.getWorldQuaternion(this.tmpQuat);

    const bodyDesc = this.rapier.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z)
      .setRotation({
        x: this.tmpQuat.x,
        y: this.tmpQuat.y,
        z: this.tmpQuat.z,
        w: this.tmpQuat.w,
      });
    const body = this.world.createRigidBody(bodyDesc);

    const colDesc = this.rapier.ColliderDesc.cuboid(hx, hy, hz);
    const collider = this.world.createCollider(colDesc, body);

    const binding: DynamicColliderBinding = { id, mesh: obj, body, collider };
    this.dynamicBindings.set(id, binding);
    return binding;
  }

  /** Syncs all bound kinematic colliders with their visible mesh world transforms. */
  public syncDynamicBindings(): void {
    this.dynamicBindings.forEach(({ mesh, body }) => {
      mesh.updateWorldMatrix(true, false);
      mesh.getWorldPosition(this.tmpPos);
      mesh.getWorldQuaternion(this.tmpQuat);
      body.setNextKinematicTranslation({ x: this.tmpPos.x, y: this.tmpPos.y, z: this.tmpPos.z });
      body.setNextKinematicRotation({
        x: this.tmpQuat.x,
        y: this.tmpQuat.y,
        z: this.tmpQuat.z,
        w: this.tmpQuat.w,
      });
    });
  }

  public setPropBumpCallback(
    cb: (intensity: number, material: PropSoundMaterial, pos: THREE.Vector3) => void,
  ): void {
    this.onPropBump = cb;
  }

  /**
   * Registers a true dynamic Rapier rigid body (gravity, friction, tipping, collision against walls & other props)
   * whose transform is synced straight back onto the Three.js mesh every frame.
   */
  public addDynamicPropBox(
    id: string,
    mesh: THREE.Object3D,
    halfExtents: [number, number, number],
    density = 1.6,
    friction = 0.72,
    restitution = 0.14,
    material: PropSoundMaterial = 'wood',
  ): DynamicPropBinding {
    mesh.updateWorldMatrix(true, false);
    mesh.getWorldPosition(this.tmpPos);
    mesh.getWorldQuaternion(this.tmpQuat);

    const bodyDesc = this.rapier.RigidBodyDesc.dynamic()
      .setTranslation(this.tmpPos.x, this.tmpPos.y, this.tmpPos.z)
      .setRotation({
        x: this.tmpQuat.x,
        y: this.tmpQuat.y,
        z: this.tmpQuat.z,
        w: this.tmpQuat.w,
      })
      .setLinearDamping(1.1)
      .setAngularDamping(1.6)
      .setCanSleep(true);

    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = this.rapier.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
      .setDensity(density)
      .setFriction(friction)
      .setRestitution(restitution);
    const collider = this.world.createCollider(colDesc, body);

    const binding: DynamicPropBinding = {
      id,
      mesh,
      body,
      collider,
      material,
      radiusXZ: Math.hypot(halfExtents[0], halfExtents[2]) * 0.85,
      halfY: halfExtents[1],
      lastBumpMs: 0,
      prevSpeed: 0,
    };
    this.dynamicProps.push(binding);
    return binding;
  }

  /** Applies realistic horizontal push impulses when the player capsule walks into dynamic props. */
  public applyPlayerPush(desiredVx: number, desiredVz: number, dt: number): void {
    const moveSpeed = Math.hypot(desiredVx, desiredVz);
    if (moveSpeed < 0.08 || this.dynamicProps.length === 0) return;

    const pt = this.playerBody.translation();
    const feetY = pt.y - this.currentHalfHeight - this.radius;
    const topY = pt.y + this.currentHalfHeight + this.radius;
    const dirX = desiredVx / moveSpeed;
    const dirZ = desiredVz / moveSpeed;
    const now = performance.now();

    for (let i = 0; i < this.dynamicProps.length; i++) {
      const p = this.dynamicProps[i];
      const bt = p.body.translation();
      // Vertical overlap check
      if (bt.y + p.halfY < feetY + 0.02 || bt.y - p.halfY > topY - 0.05) continue;

      const dx = bt.x - pt.x;
      const dz = bt.z - pt.z;
      const dist = Math.hypot(dx, dz);
      const touchDist = this.radius + p.radiusXZ + 0.08;
      if (dist >= touchDist || dist < 0.001) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const pushAlign = nx * dirX + nz * dirZ;
      if (pushAlign < 0.05) continue;

      const strength = Math.min(1.0, (touchDist - dist) / 0.14) * pushAlign * moveSpeed;
      const impulseScale = Math.max(0.08, p.body.mass()) * 3.4 * dt * strength;
      p.body.wakeUp();
      p.body.applyImpulseAtPoint(
        { x: nx * impulseScale, y: impulseScale * 0.08, z: nz * impulseScale },
        { x: bt.x - nx * 0.08, y: bt.y + p.halfY * 0.15, z: bt.z - nz * 0.08 },
        true,
      );

      if (this.onPropBump && strength > 0.28 && now - p.lastBumpMs > 280) {
        p.lastBumpMs = now;
        this.tmpPos.set(bt.x, bt.y, bt.z);
        this.onPropBump(Math.min(1, strength * 0.78), p.material, this.tmpPos);
      }
    }
  }

  /** Copies awake dynamic rigid-body transforms back onto their visible Three.js meshes. */
  public syncDynamicPropsToMeshes(): void {
    const now = performance.now();
    for (let i = 0; i < this.dynamicProps.length; i++) {
      const p = this.dynamicProps[i];
      if (p.body.isSleeping()) {
        p.prevSpeed = 0;
        continue;
      }
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);

      // Detect hard impact deceleration for realistic knock/thud SFX
      const lv = p.body.linvel();
      const speed = Math.hypot(lv.x, lv.y, lv.z);
      const decel = p.prevSpeed - speed;
      p.prevSpeed = speed;
      if (this.onPropBump && decel > 1.35 && now - p.lastBumpMs > 220) {
        p.lastBumpMs = now;
        this.tmpPos.set(t.x, t.y, t.z);
        this.onPropBump(Math.min(1, decel * 0.28), p.material, this.tmpPos);
      }
    }
  }

  /** Checks overhead clearance before allowing the player to stand back up from a crouch. */
  private canStandUp(): boolean {
    if (!this.isCrouched) return true;
    const t = this.playerBody.translation();
    const feetY = t.y - this.crouchHalfHeight - this.radius;
    const targetTopY = feetY + this.standHalfHeight * 2 + this.radius * 2 + 0.04;
    const rayStartY = feetY + this.crouchHalfHeight + this.radius;
    const maxToi = Math.max(0.05, targetTopY - rayStartY);

    // Sample center + 4 edge offsets around the capsule radius for reliable ceiling detection
    const offsets: [number, number][] = [
      [0, 0],
      [this.radius * 0.65, 0],
      [-this.radius * 0.65, 0],
      [0, this.radius * 0.65],
      [0, -this.radius * 0.65],
    ];
    for (const [ox, oz] of offsets) {
      const ray = new this.rapier.Ray({ x: t.x + ox, y: rayStartY, z: t.z + oz }, { x: 0, y: 1, z: 0 });
      const hit = this.world.castRay(
        ray,
        maxToi,
        true,
        undefined,
        undefined,
        this.playerCollider,
        this.playerBody,
      );
      if (hit !== null) {
        return false;
      }
    }
    return true;
  }

  private setPlayerCapsuleState(crouch: boolean): void {
    if (crouch === this.isCrouched) return;
    const t = this.playerBody.translation();
    const feetY = t.y - this.currentHalfHeight - this.radius;
    const nextHalf = crouch ? this.crouchHalfHeight : this.standHalfHeight;

    this.currentHalfHeight = nextHalf;
    this.isCrouched = crouch;

    this.world.removeCollider(this.playerCollider, false);
    const colDesc = this.rapier.ColliderDesc.capsule(nextHalf, this.radius)
      .setFriction(0)
      .setRestitution(0);
    this.playerCollider = this.world.createCollider(colDesc, this.playerBody);

    const nextCenterY = feetY + nextHalf + this.radius + 0.005;
    this.playerBody.setTranslation({ x: t.x, y: nextCenterY, z: t.z }, true);
    this.playerBody.setNextKinematicTranslation({ x: t.x, y: nextCenterY, z: t.z });
  }

  /**
   * Advances physics by one fixed timestep with kinematic character movement.
   */
  public stepPlayer(
    dt: number,
    desiredVx: number,
    desiredVz: number,
    wantsCrouch: boolean,
  ): void {
    // Handle crouch state with overhead clearance guard
    if (wantsCrouch && !this.isCrouched) {
      this.setPlayerCapsuleState(true);
    } else if (!wantsCrouch && this.isCrouched && this.canStandUp()) {
      this.setPlayerCapsuleState(false);
    }

    // Apply gravity
    if (this.grounded) {
      this.verticalVelocity = -2.0; // subtle downward force keeps snapToGround active on stairs
    } else {
      this.verticalVelocity = Math.max(-22.0, this.verticalVelocity - 18.0 * dt);
    }

    const desiredTranslation = {
      x: desiredVx * dt,
      y: this.verticalVelocity * dt,
      z: desiredVz * dt,
    };

    this.controller.computeColliderMovement(
      this.playerCollider,
      desiredTranslation,
      this.rapier.QueryFilterFlags.EXCLUDE_DYNAMIC,
    );
    const corrected = this.controller.computedMovement();
    this.grounded = this.controller.computedGrounded();

    if (this.grounded && this.verticalVelocity < 0) {
      this.verticalVelocity = 0;
    }

    const cur = this.playerBody.translation();
    this.playerBody.setNextKinematicTranslation({
      x: cur.x + corrected.x,
      y: cur.y + corrected.y,
      z: cur.z + corrected.z,
    });

    this.world.timestep = dt;
    this.world.step();
  }

  public teleportPlayer(x: number, y: number, z: number): void {
    this.verticalVelocity = 0;
    const centerY = y + this.currentHalfHeight + this.radius + 0.02;
    this.playerBody.setTranslation({ x, y: centerY, z }, true);
    this.playerBody.setNextKinematicTranslation({ x, y: centerY, z });
  }

  /** Attaches/updates the wireframe collider debug overlay from Rapier's live collision shapes. */
  public updateDebugOverlay(scene: THREE.Scene, visible: boolean): void {
    if (!visible) {
      if (this.debugLines) this.debugLines.visible = false;
      return;
    }

    if (!this.debugLines) {
      this.debugGeometry = new THREE.BufferGeometry();
      this.debugMaterial = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        depthTest: true,
      });
      this.debugLines = new THREE.LineSegments(this.debugGeometry, this.debugMaterial);
      this.debugLines.frustumCulled = false;
      scene.add(this.debugLines);
    }

    const buffers = this.world.debugRender();
    const geom = this.debugGeometry!;
    const prevPos = geom.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (prevPos && prevPos.array.length === buffers.vertices.length) {
      (prevPos.array as Float32Array).set(buffers.vertices);
      prevPos.needsUpdate = true;
    } else {
      geom.setAttribute('position', new THREE.BufferAttribute(buffers.vertices, 3));
    }
    const prevCol = geom.getAttribute('color') as THREE.BufferAttribute | undefined;
    if (prevCol && prevCol.array.length === buffers.colors.length) {
      (prevCol.array as Float32Array).set(buffers.colors);
      prevCol.needsUpdate = true;
    } else {
      geom.setAttribute('color', new THREE.BufferAttribute(buffers.colors, 4));
    }
    this.debugLines.visible = true;
  }

  public dispose(): void {
    if (this.debugLines?.parent) {
      this.debugLines.parent.remove(this.debugLines);
    }
    this.debugGeometry?.dispose();
    this.debugMaterial?.dispose();
    this.world.removeCharacterController(this.controller);
    this.world.free();
  }
}
