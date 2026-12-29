import { OrbitControls } from "@react-three/drei";
import { Canvas, type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { CUBE_TURN_DURATION_MS, FACE_NORMALS, multiplyMatVec } from "../cube";
import { COLOR_META, eventsForRhythm, rhythmForSticker } from "../music";
import type { RhythmKind } from "../types";
import type { Axis, CubieState, FaceKey, LocalFaceKey, Move, MoveAnimation, RhythmMode, Vec3 } from "../types";

interface CubeSceneProps {
  cubies: CubieState[];
  animation: MoveAnimation | null;
  rhythmRevision: number;
  rhythmMode: RhythmMode;
  activeCubieId: string | null;
  selectedFace: FaceKey;
  busy: boolean;
  onTurn: (move: Move) => void;
  onSelectFace: (face: FaceKey) => void;
  onEditSticker?: (cubie: CubieState, face: FaceKey) => void;
  pitchLabel?: (cubie: CubieState, face: FaceKey) => string;
}

const FACE_TRANSFORMS: Record<LocalFaceKey, { position: Vec3; rotation: Vec3; normal: Vec3 }> = {
  "+x": { position: [0.506, 0, 0], rotation: [0, Math.PI / 2, 0], normal: [1, 0, 0] },
  "-x": { position: [-0.506, 0, 0], rotation: [0, -Math.PI / 2, 0], normal: [-1, 0, 0] },
  "+y": { position: [0, 0.506, 0], rotation: [-Math.PI / 2, 0, 0], normal: [0, 1, 0] },
  "-y": { position: [0, -0.506, 0], rotation: [Math.PI / 2, 0, 0], normal: [0, -1, 0] },
  "+z": { position: [0, 0, 0.506], rotation: [0, 0, 0], normal: [0, 0, 1] },
  "-z": { position: [0, 0, -0.506], rotation: [0, Math.PI, 0], normal: [0, 0, -1] },
};

function vectorToFace(vector: Vec3): FaceKey {
  if (vector[0] === 1) return "right";
  if (vector[0] === -1) return "left";
  if (vector[1] === 1) return "up";
  if (vector[1] === -1) return "down";
  if (vector[2] === -1) return "back";
  return "front";
}

function vectorEquals(a: Vec3, b: Vec3) {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}


function textureForNotation(color: keyof typeof COLOR_META, rhythm: RhythmKind, label?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);
  const meta = COLOR_META[color];
  ctx.clearRect(0, 0, 256, 256);
  if (label) {
    ctx.fillStyle = meta.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const notes = label.split(" ");
    ctx.font = `700 ${notes.length > 3 ? 44 : 54}px system-ui`;
    notes.forEach((note, index) => ctx.fillText(note, 128, 128 + (index - (notes.length - 1) / 2) * 46));
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  const events = eventsForRhythm(rhythm);
  ctx.strokeStyle = meta.ink;
  ctx.fillStyle = meta.ink;
  ctx.lineCap = "round";
  ctx.lineWidth = 8;
  const xs = events.map((event, index) => events.length > 3
    ? 45 + index * 166 / (events.length - 1)
    : 54 + event.offset * 150);
  const noteY = 152;
  const dotIndex = rhythm === "dotted-front" ? 0 : rhythm === "dotted-back" ? 1 : -1;
  xs.forEach((x, index) => {
    ctx.save();
    ctx.translate(x, noteY);
    ctx.rotate(-0.24);
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(x + 14, noteY - 2);
    ctx.lineTo(x + 14, noteY - 70);
    ctx.stroke();
    if (index === dotIndex) {
      ctx.beginPath();
      ctx.arc(x + 33, noteY, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  if (xs.length > 1) {
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(xs[0] + 14, noteY - 68);
    ctx.lineTo(xs[xs.length - 1] + 14, noteY - 68);
    ctx.stroke();

    const sixteenths = events
      .map((event, index) => event.duration <= 0.25 ? index : -1)
      .filter((index) => index >= 0);
    ctx.lineWidth = 10;
    sixteenths.forEach((index, listIndex) => {
      const nextIsSixteenth = sixteenths[listIndex + 1] === index + 1;
      const startX = xs[index] + 14;
      const endX = nextIsSixteenth
        ? xs[index + 1] + 14
        : sixteenths[listIndex - 1] === index - 1
          ? startX
        : index === xs.length - 1
          ? startX - 28
          : startX + 28;
      if (endX === startX) return;
      ctx.beginPath();
      ctx.moveTo(startX, noteY - 51);
      ctx.lineTo(endX, noteY - 51);
      ctx.stroke();
    });
  }
  const tupletNumber = rhythm === "triplet" ? "3" : rhythm === "quintuplet" ? "5" : rhythm === "sextuplet" ? "6" : null;
  if (tupletNumber) {
    ctx.font = "700 30px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(tupletNumber, 128, 60);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const NOTATION_TEXTURES = new Map<string, THREE.CanvasTexture>();

function getNotationTexture(color: keyof typeof COLOR_META, rhythm: RhythmKind, label?: string) {
  const key = `${color}:${rhythm}:${label ?? ""}`;
  if (!NOTATION_TEXTURES.has(key)) NOTATION_TEXTURES.set(key, textureForNotation(color, rhythm, label));
  return NOTATION_TEXTURES.get(key)!;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  normal: Vec3;
  position: Vec3;
  moved: boolean;
}

interface CubieProps extends Omit<CubeSceneProps, "cubies"> {
  cubie: CubieState;
  setDragging: (dragging: boolean) => void;
}

interface StickerProps {
  transform: (typeof FACE_TRANSFORMS)[LocalFaceKey];
  color: keyof typeof COLOR_META;
  rhythm: RhythmKind | null;
  label?: string;
  active: boolean;
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void;
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void;
  onPointerUp: (event: ThreeEvent<PointerEvent>) => void;
}

function Sticker({ transform, color, rhythm, label, active, onPointerDown, onPointerMove, onPointerUp }: StickerProps) {
  const frame = useRef<THREE.Group>(null);
  const frameQuaternion = useRef(new THREE.Quaternion());
  const worldX = useRef(new THREE.Vector3());
  const worldY = useRef(new THREE.Vector3());
  const worldNormal = useRef(new THREE.Vector3());
  const screenUp = useRef(new THREE.Vector3());
  const { camera } = useThree();
  const notationTexture = useMemo(() => {
    if (!rhythm && !label) return null;
    const nextTexture = getNotationTexture(color, rhythm ?? "quarter", label).clone();
    nextTexture.center.set(0.5, 0.5);
    nextTexture.needsUpdate = true;
    return nextTexture;
  }, [color, rhythm, label]);
  const displayColor = COLOR_META[color].hex;

  useEffect(() => () => notationTexture?.dispose(), [notationTexture]);

  useFrame(() => {
    if (!frame.current || !notationTexture) return;
    frame.current.getWorldQuaternion(frameQuaternion.current);
    worldX.current.set(1, 0, 0).applyQuaternion(frameQuaternion.current);
    worldY.current.set(0, 1, 0).applyQuaternion(frameQuaternion.current);
    worldNormal.current.set(0, 0, 1).applyQuaternion(frameQuaternion.current);
    screenUp.current
      .set(0, 1, 0)
      .applyQuaternion(camera.quaternion)
      .addScaledVector(worldNormal.current, -screenUp.current.dot(worldNormal.current));
    if (screenUp.current.lengthSq() < 0.0001) return;
    screenUp.current.normalize();
    notationTexture.rotation = -Math.atan2(
      screenUp.current.dot(worldX.current),
      screenUp.current.dot(worldY.current),
    );
  });

  return (
    <group
      ref={frame}
      position={transform.position}
      rotation={transform.rotation}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <mesh position={[0, 0, 0.001]}>
        <planeGeometry args={[0.86, 0.86]} />
        <meshStandardMaterial color="#d9e0e3" roughness={0.32} metalness={0.16} />
      </mesh>
      <mesh position={[0, 0, 0.004]}>
        <planeGeometry args={[0.8, 0.8]} />
        <meshStandardMaterial
          color={displayColor}
          roughness={0.28}
          metalness={0.08}
          emissive={displayColor}
          emissiveIntensity={active ? 1.45 : 0.05}
        />
      </mesh>
      {notationTexture && (
        <mesh position={[0, 0, 0.008]}>
          <planeGeometry args={[0.8, 0.8]} />
          <meshBasicMaterial map={notationTexture} transparent alphaTest={0.08} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

function Cubie({ cubie, animation, rhythmRevision, rhythmMode, activeCubieId, selectedFace, busy, onTurn, onSelectFace, onEditSticker, pitchLabel, setDragging }: CubieProps) {
  const group = useRef<THREE.Group>(null);
  const drag = useRef<DragState | null>(null);
  const turnMotion = useRef<{
    elapsed: number;
    duration: number;
    angle: number;
    axis: THREE.Vector3;
    startPosition: THREE.Vector3;
    startQuaternion: THREE.Quaternion;
  } | null>(null);
  const scratchPosition = useRef(new THREE.Vector3());
  const scratchQuaternion = useRef(new THREE.Quaternion());
  const { camera } = useThree();
  const targetQuaternion = useMemo(() => {
    const m = cubie.orientation;
    const matrix = new THREE.Matrix4().set(
      m[0], m[1], m[2], 0,
      m[3], m[4], m[5], 0,
      m[6], m[7], m[8], 0,
      0, 0, 0, 1,
    );
    return new THREE.Quaternion().setFromRotationMatrix(matrix);
  }, [cubie.orientation]);
  const targetPosition = useMemo(
    () => new THREE.Vector3(...cubie.position).multiplyScalar(1.045),
    [cubie.position],
  );

  useEffect(() => {
    if (!group.current) return;
    if (!animation) {
      turnMotion.current = null;
      group.current.position.copy(targetPosition);
      group.current.quaternion.copy(targetQuaternion);
      return;
    }
    const axisIndex = animation.move.axis === "x" ? 0 : animation.move.axis === "y" ? 1 : 2;
    if (cubie.position[axisIndex] !== animation.move.layer) {
      turnMotion.current = null;
      group.current.position.copy(targetPosition);
      group.current.quaternion.copy(targetQuaternion);
      return;
    }
    const axis = new THREE.Vector3(
      animation.move.axis === "x" ? 1 : 0,
      animation.move.axis === "y" ? 1 : 0,
      animation.move.axis === "z" ? 1 : 0,
    );
    const angle = animation.move.direction * Math.PI / 2;
    const inverseRotation = new THREE.Quaternion().setFromAxisAngle(axis, -angle);
    const startPosition = targetPosition.clone().applyQuaternion(inverseRotation);
    const startQuaternion = inverseRotation.clone().multiply(targetQuaternion);
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    turnMotion.current = {
      elapsed: 0,
      duration: reduceMotion ? 0.01 : CUBE_TURN_DURATION_MS / 1000,
      angle,
      axis,
      startPosition,
      startQuaternion,
    };
    group.current.position.copy(startPosition);
    group.current.quaternion.copy(startQuaternion);
  }, [animation?.id, cubie.position, targetPosition, targetQuaternion]);

  useFrame((_, delta) => {
    if (!group.current) return;
    const motion = turnMotion.current;
    if (!motion) return;
    motion.elapsed += delta;
    const progress = Math.min(1, motion.elapsed / motion.duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    scratchQuaternion.current.setFromAxisAngle(motion.axis, motion.angle * eased);
    scratchPosition.current.copy(motion.startPosition).applyQuaternion(scratchQuaternion.current);
    group.current.position.copy(scratchPosition.current);
    group.current.quaternion.copy(scratchQuaternion.current).multiply(motion.startQuaternion);
    if (progress >= 1) {
      group.current.position.copy(targetPosition);
      group.current.quaternion.copy(targetQuaternion);
      turnMotion.current = null;
    }
  });

  const pointerDown = (event: ThreeEvent<PointerEvent>, localNormal: Vec3) => {
    if (busy) return;
    event.stopPropagation();
    const normal = multiplyMatVec(cubie.orientation, localNormal);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      normal,
      position: cubie.position,
      moved: false,
    };
    (event.target as Element).setPointerCapture?.(event.pointerId);
    setDragging(true);
  };

  const pointerMove = (event: ThreeEvent<PointerEvent>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId || current.moved || busy) return;
    event.stopPropagation();
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (Math.hypot(dx, dy) < 14) return;
    current.moved = true;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const normal = new THREE.Vector3(...current.normal);
    const tangent = right.multiplyScalar(dx).add(up.multiplyScalar(-dy));
    tangent.addScaledVector(normal, -tangent.dot(normal));
    const axisVector = normal.clone().cross(tangent);
    const components = [Math.abs(axisVector.x), Math.abs(axisVector.y), Math.abs(axisVector.z)];
    const axisIndex = components.indexOf(Math.max(...components));
    const axis = (["x", "y", "z"] as Axis[])[axisIndex];
    const direction = axisVector.getComponent(axisIndex) >= 0 ? 1 : -1;
    onTurn({
      axis,
      layer: current.position[axisIndex] as -1 | 0 | 1,
      direction,
      label: `${axis.toUpperCase()} ${direction > 0 ? "↻" : "↺"}`,
    });
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    drag.current = null;
    setDragging(false);
  };

  const pointerUp = (event: ThreeEvent<PointerEvent>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (!current.moved) {
      const face = vectorToFace(current.normal);
      onSelectFace(face);
      onEditSticker?.(cubie, face);
    }
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    drag.current = null;
    setDragging(false);
  };

  return (
    <group ref={group} position={targetPosition} quaternion={targetQuaternion}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.98, 0.98, 0.98]} />
        <meshStandardMaterial color="#08090b" roughness={0.42} metalness={0.65} />
      </mesh>
      {(Object.entries(cubie.stickers) as Array<[LocalFaceKey, keyof typeof COLOR_META]>).map(([face, color]) => {
        const transform = FACE_TRANSFORMS[face];
        const worldNormal = multiplyMatVec(cubie.orientation, transform.normal);
        const active = cubie.id === activeCubieId && vectorEquals(worldNormal, FACE_NORMALS[selectedFace]);
        const isCenter = Object.keys(cubie.stickers).length === 1;
        const rhythm = isCenter ? null : rhythmForSticker(cubie.id, color, rhythmRevision, rhythmMode);
        return (
          <Sticker
            key={face}
            transform={transform}
            color={color}
            rhythm={pitchLabel ? null : rhythm}
            label={pitchLabel?.(cubie, vectorToFace(worldNormal))}
            active={active}
            onPointerDown={(event) => pointerDown(event, transform.normal)}
            onPointerMove={pointerMove}
            onPointerUp={pointerUp}
          />
        );
      })}
    </group>
  );
}

function CubeWorld(props: CubeSceneProps) {
  const [dragging, setDragging] = useState(false);
  return (
    <>
      <color attach="background" args={["#0b0e12"]} />
      <fog attach="fog" args={["#0b0e12", 10, 19]} />
      <ambientLight intensity={1.15} />
      <directionalLight position={[5, 7, 5]} intensity={2.6} castShadow shadow-mapSize={[1024, 1024]} />
      <pointLight position={[-5, -2, 4]} color="#7ee7f2" intensity={28} distance={15} />
      <group rotation={[0.04, 0, 0]}>
        {props.cubies.map((cubie) => (
          <Cubie key={cubie.id} cubie={cubie} {...props} setDragging={setDragging} />
        ))}
      </group>
      <mesh position={[0, -2.42, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[4.2, 64]} />
        <meshStandardMaterial color="#0a0c0f" roughness={0.92} metalness={0.1} />
      </mesh>
      <OrbitControls
        enabled={!dragging}
        enablePan={false}
        minDistance={6.2}
        maxDistance={11}
        minPolarAngle={0.42}
        maxPolarAngle={Math.PI - 0.42}
        rotateSpeed={0.72}
        dampingFactor={0.08}
        enableDamping
      />
    </>
  );
}

export function CubeScene(props: CubeSceneProps) {
  return (
    <Canvas
      className="cube-canvas"
      camera={{ position: [6.4, 5.1, 7.2], fov: 39, near: 0.1, far: 40 }}
      dpr={[1, 1.8]}
      shadows
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      <CubeWorld {...props} />
    </Canvas>
  );
}
