'use client';

/* eslint-disable react/no-unknown-property */

// Vendored from React Bits (https://reactbits.dev/r/ModelViewer-TS-TW).
// Local changes for AtomicMC:
// - `environment` presets (remote HDRIs), `ContactShadows` (blurred shadow
//   plane), the floating bob, hover tilt and the intro rise/spin default to
//   off; flat lighting only, no blur or shadow effects
// - honours the in-app Reduce animations switch alongside
//   `prefers-reduced-motion` (no auto-rotation, no bob, no intro, the reset
//   and zoom easing is instant)
// - new optional `skinUrl`/`skinModel` mode renders a Minecraft skin PNG as a
//   blocky 3D player (nearest-neighbour pixels, cutout overlay layers) so the
//   Skins cards can show their PNG bytes in 3D without a model file
// - new optional `fallback` node is shown when WebGL2 is unavailable

import {
  Suspense,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject
} from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import { useFBX, useGLTF } from '@react-three/drei';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import * as THREE from 'three';
import { isReducedMotion, REDUCE_MOTION_CHANGED_EVENT } from '@/lib/motion';

export type ModelViewerIntro = 'rise' | 'spin' | 'fade' | 'none';
export type SkinModelKind = 'classic' | 'slim';

export interface ModelViewerHandle {
  capture: (type?: string) => string | null;
}

export interface ModelViewerProps {
  /** URL of a .gltf/.glb, .fbx or .obj model. */
  url?: string;
  /** URL of a Minecraft skin PNG (64x64 or 64x32); replaces the loaded model. */
  skinUrl?: string;
  /** Arm width of the skin: classic (4 px) or slim (3 px). */
  skinModel?: SkinModelKind;
  width?: number | string;
  height?: number | string;
  exposure?: number;
  autoRotate?: boolean;
  autoRotateSpeed?: number;
  autoRotateDelay?: number;
  dragRotate?: boolean;
  turntable?: boolean;
  zoom?: boolean;
  minZoom?: number;
  maxZoom?: number;
  hoverTilt?: number;
  float?: number;
  intro?: ModelViewerIntro;
  startAngle?: number;
  tilt?: number;
  offsetX?: number;
  offsetY?: number;
  fit?: number;
  resetOnDoubleClick?: boolean;
  className?: string;
  style?: CSSProperties;
  onModelLoaded?: () => void;
  /** Shown instead of the canvas when WebGL2 is unavailable. */
  fallback?: ReactNode;
  ref?: Ref<ModelViewerHandle>;
}

type Settings = {
  autoRotate: boolean;
  autoRotateSpeed: number;
  autoRotateDelay: number;
  dragRotate: boolean;
  turntable: boolean;
  zoom: boolean;
  minZoom: number;
  maxZoom: number;
  hoverTilt: number;
  float: number;
  intro: ModelViewerIntro;
  startAngle: number;
  tilt: number;
  offsetX: number;
  offsetY: number;
  fit: number;
  resetOnDoubleClick: boolean;
  reducedMotion: boolean;
};

type Bounds = { scale: number; center: THREE.Vector3; radius: number };

type Motion = {
  yaw: number;
  pitch: number;
  yawVelocity: number;
  pitchVelocity: number;
  zoom: number;
  zoomGoal: number;
  tiltX: number;
  tiltY: number;
  tiltGoalX: number;
  tiltGoalY: number;
  spinSpeed: number;
  idle: number;
  dragging: boolean;
  intro: number;
  clock: number;
  reset: { yaw: number; pitch: number } | null;
};

type ModelProps = { url: string; children: (object: THREE.Object3D) => ReactNode };

const FOV = 30;
const INTRO_SECONDS = 1.3;
const DRAG_SPEED = 0.0065;
const PITCH_LIMIT = (65 * Math.PI) / 180;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const measured = new WeakMap<THREE.Object3D, Bounds>();
const announced = new WeakSet<THREE.Object3D>();

const measure = (object: THREE.Object3D): Bounds => {
  const cached = measured.get(object);
  if (cached) return cached;
  const box = new THREE.Box3().setFromObject(object);
  const extent = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const scale = 2 / Math.max(extent.x, extent.y, extent.z, 0.0001);
  const bounds = { scale, center, radius: (extent.length() / 2) * scale };
  measured.set(object, bounds);
  return bounds;
};

const GltfModel = ({ url, children }: ModelProps) => {
  const { scene } = useGLTF(url, true, true);
  const object = useMemo(() => scene.clone(true), [scene]);
  return children(object);
};

const FbxModel = ({ url, children }: ModelProps) => {
  const fbx = useFBX(url);
  const object = useMemo(() => fbx.clone(true), [fbx]);
  return children(object);
};

const ObjModel = ({ url, children }: ModelProps) => {
  const obj = useLoader(OBJLoader, url);
  const object = useMemo(() => obj.clone(true), [obj]);
  return children(object);
};

const Model = ({ url, children }: ModelProps) => {
  const extension = (url.split('?')[0].split('.').pop() ?? '').toLowerCase();
  if (extension === 'fbx') return <FbxModel url={url}>{children}</FbxModel>;
  if (extension === 'obj') return <ObjModel url={url}>{children}</ObjModel>;
  return <GltfModel url={url}>{children}</GltfModel>;
};

/* --- Minecraft skin model ------------------------------------------------ */

type SkinPart = {
  /** Centre of the box in skin pixels (x right, y up, z front). */
  at: [number, number, number];
  size: [number, number, number];
  /** Top-left corner of this box's unwrap in the 64x64 skin texture, in pixels. */
  uv: [number, number];
  /** Overlay layer (hat, jacket, sleeves, pants): cutout, sits slightly outside. */
  layer?: boolean;
  /** Legacy 64x32 skins reuse the right limb's pixels mirrored for the left. */
  mirror?: boolean;
};

const skinParts = (armWidth: number, legacy: boolean): SkinPart[] => {
  const armX = 4 + armWidth / 2;
  const parts: SkinPart[] = [
    { at: [0, 28, 0], size: [8, 8, 8], uv: [0, 0] },
    { at: [0, 28, 0], size: [8.5, 8.5, 8.5], uv: [32, 0], layer: true },
    { at: [0, 18, 0], size: [8, 12, 4], uv: [16, 16] },
    { at: [0, 18, 0], size: [8.25, 12.25, 4.25], uv: [16, 32], layer: true },
    // Right arm and right leg (character's right is -X).
    { at: [-armX, 18, 0], size: [armWidth, 12, 4], uv: [40, 16] },
    { at: [-armX, 18, 0], size: [armWidth + 0.25, 12.25, 4.25], uv: [40, 32], layer: true },
    { at: [-2, 6, 0], size: [4, 12, 4], uv: [0, 16] },
    { at: [-2, 6, 0], size: [4.25, 12.25, 4.25], uv: [0, 32], layer: true }
  ];
  if (legacy) {
    parts.push(
      { at: [armX, 18, 0], size: [armWidth, 12, 4], uv: [40, 16], mirror: true },
      { at: [armX, 18, 0], size: [armWidth + 0.25, 12.25, 4.25], uv: [40, 32], layer: true, mirror: true },
      { at: [2, 6, 0], size: [4, 12, 4], uv: [0, 16], mirror: true },
      { at: [2, 6, 0], size: [4.25, 12.25, 4.25], uv: [0, 32], layer: true, mirror: true }
    );
  } else {
    parts.push(
      { at: [armX, 18, 0], size: [armWidth, 12, 4], uv: [32, 48] },
      { at: [armX, 18, 0], size: [armWidth + 0.25, 12.25, 4.25], uv: [48, 48], layer: true },
      { at: [2, 6, 0], size: [4, 12, 4], uv: [16, 48] },
      { at: [2, 6, 0], size: [4.25, 12.25, 4.25], uv: [0, 48], layer: true }
    );
  }
  return parts;
};

/** Writes Minecraft's box unwrap into a BoxGeometry's UV attribute. */
const unwrapBox = (
  geometry: THREE.BoxGeometry,
  size: [number, number, number],
  origin: [number, number],
  mirror: boolean
) => {
  const [w, h, d] = size;
  const [tx, ty] = origin;
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const put = (index: number, rx: number, ry: number, rw: number, rh: number, u01: number, v01: number) => {
    const along = mirror ? 1 - u01 : u01;
    uv.setXY(index, (rx + along * rw) / 64, 1 - (ry + v01 * rh) / 64);
  };
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const nx = normal.getX(i);
    const ny = normal.getY(i);
    const nz = normal.getZ(i);
    if (ny > 0.5) {
      put(i, tx + d, ty, w, d, (x + w / 2) / w, (z + d / 2) / d);
    } else if (ny < -0.5) {
      put(i, tx + d + w, ty, w, d, (x + w / 2) / w, (d / 2 - z) / d);
    } else if (nx < -0.5) {
      put(i, tx, ty + d, d, h, (z + d / 2) / d, (h / 2 - y) / h);
    } else if (nx > 0.5) {
      put(i, tx + d + w, ty + d, d, h, (d / 2 - z) / d, (h / 2 - y) / h);
    } else if (nz > 0.5) {
      put(i, tx + d, ty + d, w, h, (x + w / 2) / w, (h / 2 - y) / h);
    } else {
      put(i, tx + d + w + d, ty + d, w, h, (w / 2 - x) / w, (h / 2 - y) / h);
    }
  }
  uv.needsUpdate = true;
};

const buildSkin = (texture: THREE.Texture, model: SkinModelKind): THREE.Group => {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  const image = texture.image as { height?: number; naturalHeight?: number } | undefined;
  const height = image?.naturalHeight ?? image?.height ?? 64;
  const legacy = height === 32;
  const armWidth = model === 'slim' ? 3 : 4;

  const group = new THREE.Group();
  // Lit materials: each box face catches the key light at a different angle,
  // so the blocky player reads as 3D instead of a flat cut-out.
  const skinMaterial = new THREE.MeshLambertMaterial({ map: texture });
  const layerMaterial = new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.5 });

  for (const part of skinParts(armWidth, legacy)) {
    const geometry = new THREE.BoxGeometry(part.size[0], part.size[1], part.size[2]);
    unwrapBox(geometry, part.size, part.uv, Boolean(part.mirror));
    const mesh = new THREE.Mesh(geometry, part.layer ? layerMaterial : skinMaterial);
    mesh.position.set(part.at[0], part.at[1], part.at[2]);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  // Skin pixels are 1/16 of a block.
  group.scale.setScalar(1 / 16);
  return group;
};

const SkinObject = ({
  url,
  model,
  children
}: {
  url: string;
  model: SkinModelKind;
  children: (object: THREE.Object3D) => ReactNode;
}) => {
  const texture = useLoader(THREE.TextureLoader, url);
  // Built in an effect (not useMemo) so the cleanup below always pairs with a
  // fresh object, even under StrictMode's mount-cleanup-mount.
  const [object, setObject] = useState<THREE.Group | null>(null);
  useEffect(() => {
    const next = buildSkin(texture, model);
    setObject(next);
    return () => {
      next.traverse(child => {
        const mesh = child as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        const materials = Array.isArray(material) ? material : material ? [material] : [];
        for (const entry of materials) entry.dispose();
      });
      texture.dispose();
      useLoader.clear(THREE.TextureLoader, url);
      setObject(null);
    };
  }, [texture, model, url]);
  if (object === null) return null;
  return children(object);
};

/* --- Stage --------------------------------------------------------------- */

const Exposure = ({ value }: { value: number }) => {
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = value;
    invalidate();
  }, [gl, value, invalidate]);
  return null;
};

const Refresh = () => {
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    invalidate();
  });
  return null;
};

const Stage = ({
  object,
  settingsRef,
  visibleRef,
  onReady
}: {
  object: THREE.Object3D;
  settingsRef: RefObject<Settings>;
  visibleRef: RefObject<boolean>;
  onReady?: () => void;
}) => {
  const { camera, gl, size, invalidate } = useThree();
  const placeRef = useRef<THREE.Group>(null);
  const floatRef = useRef<THREE.Group>(null);
  const tiltRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const bounds = useMemo(() => measure(object), [object]);
  const motionRef = useRef<Motion | null>(null);

  if (!motionRef.current) {
    const s = settingsRef.current;
    motionRef.current = {
      yaw: toRadians(s.startAngle),
      pitch: toRadians(s.tilt),
      yawVelocity: 0,
      pitchVelocity: 0,
      zoom: 1,
      zoomGoal: 1,
      tiltX: 0,
      tiltY: 0,
      tiltGoalX: 0,
      tiltGoalY: 0,
      spinSpeed: 0,
      idle: 0,
      dragging: false,
      intro: s.intro === 'none' ? 1 : 0,
      clock: 0,
      reset: null
    };
  }
  const motion = motionRef.current;

  useEffect(() => {
    if (announced.has(object)) return;
    announced.add(object);
    onReady?.();
  }, [object, onReady]);

  useEffect(() => {
    const element = gl.domElement;
    const pointers = new Map<number, { x: number; y: number; t: number }>();
    let pinchStart = 0;
    let zoomStart = 1;

    const wake = () => invalidate();

    const onDown = (event: PointerEvent) => {
      const s = settingsRef.current;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, t: event.timeStamp });
      if (pointers.size === 2 && s.zoom) {
        const [a, b] = [...pointers.values()];
        pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
        zoomStart = motion.zoomGoal;
        motion.dragging = false;
      } else if (pointers.size === 1 && s.dragRotate && (event.pointerType !== 'mouse' || event.button === 0)) {
        motion.dragging = true;
        motion.yawVelocity = 0;
        motion.pitchVelocity = 0;
        element.setPointerCapture?.(event.pointerId);
        element.style.cursor = 'grabbing';
      }
      motion.idle = 0;
      wake();
    };

    const onMove = (event: PointerEvent) => {
      const s = settingsRef.current;
      const rect = element.getBoundingClientRect();
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
        const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
        motion.tiltGoalX = ny * s.hoverTilt * 0.6;
        motion.tiltGoalY = nx * s.hoverTilt;
      }
      const last = pointers.get(event.pointerId);
      if (last) {
        const dx = event.clientX - last.x;
        const dy = event.clientY - last.y;
        const elapsed = Math.max((event.timeStamp - last.t) / 1000, 1 / 240);
        last.x = event.clientX;
        last.y = event.clientY;
        last.t = event.timeStamp;
        if (pointers.size === 2 && s.zoom && pinchStart > 0) {
          const [a, b] = [...pointers.values()];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          motion.zoomGoal = THREE.MathUtils.clamp((zoomStart * distance) / pinchStart, s.minZoom, s.maxZoom);
        } else if (motion.dragging) {
          const m = motion;
          m.yaw += dx * DRAG_SPEED;
          m.yawVelocity = m.yawVelocity * 0.4 + ((dx * DRAG_SPEED) / elapsed) * 0.6;
          if (!s.turntable) {
            m.pitch = THREE.MathUtils.clamp(m.pitch + dy * DRAG_SPEED, -PITCH_LIMIT, PITCH_LIMIT);
            m.pitchVelocity = m.pitchVelocity * 0.4 + ((dy * DRAG_SPEED) / elapsed) * 0.6;
          }
          m.idle = 0;
        }
      }
      wake();
    };

    const onUp = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (last && event.timeStamp - last.t > 80) {
        motion.yawVelocity = 0;
        motion.pitchVelocity = 0;
      }
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchStart = 0;
      if (pointers.size === 0) {
        motion.dragging = false;
        element.style.cursor = '';
      }
      wake();
    };

    const onLeave = () => {
      motion.tiltGoalX = 0;
      motion.tiltGoalY = 0;
      wake();
    };

    const onWheel = (event: WheelEvent) => {
      const s = settingsRef.current;
      if (!s.zoom || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      const m = motion;
      m.zoomGoal = THREE.MathUtils.clamp(m.zoomGoal * Math.exp(-event.deltaY * 0.01), s.minZoom, s.maxZoom);
      m.idle = 0;
      wake();
    };

    const onDoubleClick = () => {
      const s = settingsRef.current;
      if (!s.resetOnDoubleClick) return;
      const m = motion;
      const turns = Math.round((m.yaw - toRadians(s.startAngle)) / (Math.PI * 2));
      m.reset = { yaw: toRadians(s.startAngle) + turns * Math.PI * 2, pitch: toRadians(s.tilt) };
      m.zoomGoal = 1;
      m.yawVelocity = 0;
      m.pitchVelocity = 0;
      m.idle = 0;
      wake();
    };

    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    element.addEventListener('pointerleave', onLeave);
    element.addEventListener('wheel', onWheel, { passive: false });
    element.addEventListener('dblclick', onDoubleClick);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('pointerleave', onLeave);
      element.removeEventListener('wheel', onWheel);
      element.removeEventListener('dblclick', onDoubleClick);
    };
  }, [gl, invalidate, settingsRef, motion]);

  useFrame((_, delta) => {
    const place = placeRef.current;
    const floatGroup = floatRef.current;
    const tiltGroup = tiltRef.current;
    const spinGroup = spinRef.current;
    if (!place || !floatGroup || !tiltGroup || !spinGroup) return;
    const s = settingsRef.current;
    const m = motion;
    const dt = Math.min(delta, 0.05);
    m.clock += dt;
    m.idle += dt;
    const reduce = s.reducedMotion;

    if (m.intro < 1) m.intro = reduce ? 1 : Math.min(1, m.intro + dt / INTRO_SECONDS);
    const eased = 1 - Math.pow(1 - m.intro, 3);

    if (m.reset) {
      if (reduce) {
        m.yaw = m.reset.yaw;
        m.pitch = m.reset.pitch;
        m.reset = null;
      } else {
        m.yaw += (m.reset.yaw - m.yaw) * (1 - Math.exp(-dt * 7));
        m.pitch += (m.reset.pitch - m.pitch) * (1 - Math.exp(-dt * 7));
        if (Math.abs(m.reset.yaw - m.yaw) < 0.001 && Math.abs(m.reset.pitch - m.pitch) < 0.001) m.reset = null;
      }
    } else if (!m.dragging) {
      const decay = Math.exp(-dt * 4.5);
      m.yaw += m.yawVelocity * dt;
      m.pitch = THREE.MathUtils.clamp(m.pitch + m.pitchVelocity * dt, -PITCH_LIMIT, PITCH_LIMIT);
      m.yawVelocity *= decay;
      m.pitchVelocity *= decay;
      if (s.turntable) m.pitch += (toRadians(s.tilt) - m.pitch) * (1 - Math.exp(-dt * 4));
    }

    const spinning = s.autoRotate && !reduce && !m.dragging && m.idle > s.autoRotateDelay;
    m.spinSpeed += ((spinning ? s.autoRotateSpeed : 0) - m.spinSpeed) * (1 - Math.exp(-dt * 2));
    m.yaw += m.spinSpeed * dt;

    m.zoom += (m.zoomGoal - m.zoom) * (reduce ? 1 : 1 - Math.exp(-dt * 8));
    m.tiltX += (m.tiltGoalX - m.tiltX) * (1 - Math.exp(-dt * 6));
    m.tiltY += (m.tiltGoalY - m.tiltY) * (1 - Math.exp(-dt * 6));

    const aspect = size.width / Math.max(size.height, 1);
    const halfView = Math.tan(toRadians(FOV) / 2);
    const fitDistance = bounds.radius / (Math.max(s.fit, 0.05) * halfView * Math.min(1, aspect));
    const distance = fitDistance / m.zoom;
    camera.position.set(0, 0, distance);
    camera.near = distance / 50;
    camera.far = distance * 50;
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    const halfHeight = fitDistance * halfView;
    place.position.set(s.offsetX * halfHeight * aspect, s.offsetY * halfHeight, 0);

    const intro = s.intro;
    const rise = intro === 'rise' ? (1 - eased) * -0.45 : 0;
    const grow = intro === 'rise' ? 0.9 + 0.1 * eased : 1;
    const twist = intro === 'spin' ? (1 - eased) * -Math.PI * 1.2 : intro === 'rise' ? (1 - eased) * -0.5 : 0;
    const bob = reduce ? 0 : Math.sin(m.clock * 1.3) * s.float * 0.06;
    floatGroup.position.y = rise + bob;
    floatGroup.scale.setScalar(grow);
    tiltGroup.rotation.set(m.tiltX, m.tiltY, 0);
    spinGroup.rotation.set(m.pitch, m.yaw + twist, 0, 'YXZ');

    const settling =
      m.intro < 1 ||
      m.dragging ||
      !!m.reset ||
      Math.abs(m.yawVelocity) + Math.abs(m.pitchVelocity) > 0.0005 ||
      Math.abs(m.zoomGoal - m.zoom) > 0.0005 ||
      Math.abs(m.tiltGoalX - m.tiltX) + Math.abs(m.tiltGoalY - m.tiltY) > 0.0005 ||
      m.spinSpeed > 0.0005 ||
      (s.autoRotate && !reduce) ||
      (s.float > 0 && !reduce);
    if (settling && visibleRef.current) invalidate();
  });

  return (
    <group ref={placeRef}>
      <group ref={floatRef}>
        <group ref={tiltRef}>
          <group ref={spinRef}>
            <group
              scale={bounds.scale}
              position={[
                -bounds.center.x * bounds.scale,
                -bounds.center.y * bounds.scale,
                -bounds.center.z * bounds.scale
              ]}
            >
              <primitive object={object} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
};

/* --- WebGL support check ------------------------------------------------- */

let webglChecked = false;
let webglSupported = true;

const supportsWebGL2 = (): boolean => {
  if (webglChecked) return webglSupported;
  webglChecked = true;
  if (typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    webglSupported = gl !== null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webglSupported = false;
  }
  return webglSupported;
};

/* --- Viewer -------------------------------------------------------------- */

const ModelViewer = ({
  url,
  skinUrl,
  skinModel = 'classic',
  width = 400,
  height = 400,
  exposure = 1,
  autoRotate = true,
  autoRotateSpeed = 0.4,
  autoRotateDelay = 2,
  dragRotate = true,
  turntable = false,
  zoom = true,
  minZoom = 0.7,
  maxZoom = 2,
  hoverTilt = 0,
  float = 0,
  intro = 'none',
  startAngle = -30,
  tilt = 10,
  offsetX = 0,
  offsetY = 0,
  fit = 0.8,
  resetOnDoubleClick = true,
  className = '',
  style,
  onModelLoaded,
  fallback,
  ref
}: ModelViewerProps) => {
  const glRef = useRef<THREE.WebGLRenderer | null>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(true);
  const [ready, setReady] = useState(false);
  const [supported] = useState(() => supportsWebGL2());
  const [reduced, setReduced] = useState(() => isReducedMotion());

  // Follow the OS setting and the in-app Reduce animations switch.
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(Boolean(media?.matches) || isReducedMotion());
    update();
    media?.addEventListener?.('change', update);
    window.addEventListener(REDUCE_MOTION_CHANGED_EVENT, update);
    return () => {
      media?.removeEventListener?.('change', update);
      window.removeEventListener(REDUCE_MOTION_CHANGED_EVENT, update);
    };
  }, []);

  const settings: Settings = {
    autoRotate,
    autoRotateSpeed,
    autoRotateDelay: Math.max(0, autoRotateDelay),
    dragRotate,
    turntable,
    zoom,
    minZoom: Math.min(minZoom, maxZoom),
    maxZoom: Math.max(minZoom, maxZoom),
    hoverTilt: Math.max(0, hoverTilt),
    float: Math.max(0, float),
    intro,
    startAngle,
    tilt,
    offsetX,
    offsetY,
    fit,
    resetOnDoubleClick,
    reducedMotion: reduced
  };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useImperativeHandle(
    ref,
    () => ({
      capture: (type = 'image/png') => glRef.current?.domElement.toDataURL(type) ?? null
    }),
    []
  );

  useEffect(() => {
    setReady(false);
  }, [url, skinUrl]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !supported) return undefined;
    const observer = new IntersectionObserver(entries => {
      visibleRef.current = entries.some(entry => entry.isIntersecting);
      if (visibleRef.current) invalidateRef.current?.();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [supported]);

  const handleReady = useCallback(() => {
    setReady(true);
    onModelLoaded?.();
  }, [onModelLoaded]);

  if (!supported) {
    return (
      <div
        ref={containerRef}
        className={`relative ${className}`.trim()}
        style={{ width, height, ...style }}
      >
        {fallback}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative ${className}`.trim()} style={{ width, height, ...style }}>
      <Canvas
        frameloop="demand"
        dpr={[1, 2]}
        camera={{ fov: FOV, position: [0, 0, 6], near: 0.01, far: 100 }}
        gl={{ antialias: true, alpha: true }}
        onCreated={state => {
          glRef.current = state.gl;
          invalidateRef.current = state.invalidate;
        }}
        style={{
          touchAction: 'pan-y',
          cursor: dragRotate ? 'grab' : 'default',
          opacity: ready || intro === 'none' ? 1 : 0,
          transition: intro === 'none' ? 'none' : 'opacity 200ms ease-out'
        }}
      >
        <Exposure value={exposure} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[3, 5, 6]} intensity={2.2} />
        <directionalLight position={[-4, 2, 2]} intensity={0.7} />
        <Refresh />
        <Suspense fallback={null}>
          {skinUrl ? (
            <SkinObject url={skinUrl} model={skinModel}>
              {object => (
                <Stage object={object} settingsRef={settingsRef} visibleRef={visibleRef} onReady={handleReady} />
              )}
            </SkinObject>
          ) : url ? (
            <Model url={url}>
              {object => (
                <Stage object={object} settingsRef={settingsRef} visibleRef={visibleRef} onReady={handleReady} />
              )}
            </Model>
          ) : null}
        </Suspense>
      </Canvas>
    </div>
  );
};

export default ModelViewer;
