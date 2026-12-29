import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box3, BufferGeometry, CubicBezierCurve3, Color, Sphere, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MOUSE, Vector3 } from "three";
import { ArrowCounterClockwise, ArrowsOutCardinal, Crosshair, Shuffle } from "@phosphor-icons/react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { COLOR_META } from "../music";
import { FACE_LABELS_LOCALIZED, type Language } from "../i18n";
import { canonicalState, createSpace, cubeColors, edgeControlPoints, MAX_SPACE_NODES, normalizeColors, SOLVED_COLORS, SOLVED_KEY, SPACE_FACES, SPACE_MOVES, stateFingerprint, stepColor, type SpaceView, type SpaceNode } from "../stateSpace";
import { requestSpace } from "../stateSpaceClient";
import type { CubieState, Move, MoveAnimation } from "../types";

function connectionCurve(from: SpaceNode, to: SpaceNode) {
  const points = edgeControlPoints(from, to).map((point) => new Vector3(...point));
  return new CubicBezierCurve3(points[0], points[1], points[2], points[3]);
}
function connectionSegments(from: SpaceNode, to: SpaceNode): number[] {
  const points = connectionCurve(from, to).getPoints(12);
  return points.slice(1).flatMap((point, index) => [...points[index].toArray(), ...point.toArray()]);
}

function GraphWorld({ graph, current, animation, route, originRoute, selected, shared, reset, focusOrigin, busy, onSelect }: {
  graph: SpaceView; current: number; animation: MoveAnimation | null; route: number[]; originRoute: number[]; selected: number; shared: boolean; reset: number; focusOrigin: boolean; busy: boolean; onSelect: (id: number) => void;
}) {
  const instances = useRef<InstancedMesh>(null);
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera, gl, invalidate, size } = useThree();
  const framed = useRef("");
  const followed = useRef(new Vector3());
  const cameraMotion = useRef<{ from: Vector3; to: Vector3; targetFrom: Vector3; targetTo: Vector3; elapsed: number } | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const points = useMemo(() => graph.nodes.map((node) => new Vector3(...node.position)), [graph]);
  const lines = useMemo(() => {
    const make = (cross: boolean) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(graph.edges.filter((edge) => edge.shared === cross)
        .flatMap((edge) => connectionSegments(graph.nodes[edge.a], graph.nodes[edge.b])), 3));
      return geometry;
    };
    return [make(false), make(true)];
  }, [graph]);
  useEffect(() => () => lines.forEach((line) => line.dispose()), [lines]);
  const routeLine = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(route.slice(1).flatMap((id, index) =>
      connectionSegments(graph.nodes[route[index]], graph.nodes[id])), 3));
    return geometry;
  }, [graph, route]);
  useEffect(() => () => routeLine.dispose(), [routeLine]);
  const originLine = useMemo(() => originRoute.slice(1).flatMap((id, index) =>
    connectionCurve(graph.nodes[originRoute[index]], graph.nodes[id]).getPoints(12)), [graph, originRoute]);
  useEffect(() => {
    const matrix = new Matrix4(), color = new Color();
    const initializeColors = !instances.current!.instanceColor;
    graph.nodes.forEach((node, index) => {
      const scale = node.expanded ? 0.55 : 0.65;
      matrix.makeScale(scale, scale, scale).setPosition(...node.position);
      instances.current!.setMatrixAt(index, matrix);
      instances.current!.setColorAt(index, color.set(stepColor(node.depth)));
    });
    instances.current!.instanceMatrix.needsUpdate = true;
    if (instances.current!.instanceColor) instances.current!.instanceColor.needsUpdate = true;
    if (initializeColors) {
      const material = instances.current!.material;
      (Array.isArray(material) ? material : [material]).forEach((item) => { item.needsUpdate = true; });
    }
    instances.current!.computeBoundingSphere();
    invalidate();
  }, [graph, invalidate]);
  useEffect(() => {
    if (current < 0 || graph.nodes.length < 2 || !controls.current) return;
    const token = `${reset}:${graph.metric ? "metric" : "branch"}:${graph.radius}:${graph.nodes.length}:${graph.nodes[0].key}:${size.width}x${size.height}`;
    const forced = framed.current !== token;
    const candidates = graph.nodes.filter((node) => focusOrigin || node.key !== SOLVED_KEY || graph.nodes[current].depth <= graph.radius);
    const clipped = candidates.some((node) => {
      const point = new Vector3(...node.position).project(camera);
      return Math.abs(point.x) > .9 || Math.abs(point.y) > .9 || point.z < -1 || point.z > 1;
    });
    if (!forced && !clipped) return;
    const sphere = new Box3().setFromPoints(candidates.map((node) => new Vector3(...node.position))).getBoundingSphere(new Sphere());
    const halfFov = Math.min(24 * Math.PI / 180, Math.atan(Math.tan(24 * Math.PI / 180) * size.width / size.height));
    const distance = Math.max(50, sphere.radius / Math.sin(halfFov) * 1.2);
    const direction = forced && framed.current.split(":")[0] !== String(reset)
      ? new Vector3(38, 32, 75).normalize()
      : camera.position.clone().sub(controls.current.target).normalize();
    const center = focusOrigin ? new Vector3() : sphere.center;
    framed.current = token;
    cameraMotion.current = null;
    followed.current.set(...graph.nodes[current].position);
    camera.position.copy(center).addScaledVector(direction, distance + center.distanceTo(sphere.center));
    controls.current.target.copy(center);
    controls.current.update(); invalidate();
  }, [reset, focusOrigin, current, graph, camera, invalidate, size.width, size.height]);
  useEffect(() => {
    if (current < 0 || !controls.current) return;
    const target = new Vector3(...graph.nodes[current].position);
    const shift = target.clone().sub(followed.current);
    followed.current.copy(target);
    if (focusOrigin || shift.lengthSq() < .0001) return;
    cameraMotion.current = {
      from: camera.position.clone(), to: camera.position.clone().add(shift),
      targetFrom: controls.current.target.clone(), targetTo: controls.current.target.clone().add(shift),
      elapsed: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0,
    };
    invalidate();
  }, [current, graph, focusOrigin, camera, invalidate]);
  useFrame((_, delta) => {
    const motion = cameraMotion.current;
    if (!motion || !controls.current) return;
    motion.elapsed = Math.min(1, motion.elapsed + delta / .28);
    const progress = 1 - (1 - motion.elapsed) ** 3;
    camera.position.lerpVectors(motion.from, motion.to, progress);
    controls.current.target.lerpVectors(motion.targetFrom, motion.targetTo, progress);
    controls.current.update();
    if (motion.elapsed < 1) invalidate(); else cameraMotion.current = null;
  });
  // Pick the closest projected node within a fixed CSS-pixel radius, independently
  // of its tiny rendered sphere. This stays usable at any zoom and avoids 280
  // raycast meshes. The bounded scan runs on pointer events, never per frame.
  useEffect(() => {
    const canvas = gl.domElement;
    const projected = new Vector3();
    let down: { x: number; y: number; id: number; moved: boolean } | null = null;
    const closest = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      let best = (event.pointerType === "touch" ? 22 : 14) ** 2;
      let id: number | null = null;
      points.forEach((point, index) => {
        projected.copy(point).project(camera);
        if (projected.z < -1 || projected.z > 1) return;
        const dx = rect.left + (projected.x + 1) * rect.width / 2 - event.clientX;
        const dy = rect.top + (1 - projected.y) * rect.height / 2 - event.clientY;
        const distance = dx * dx + dy * dy;
        if (distance < best) { best = distance; id = index; }
      });
      return id;
    };
    const start = (event: PointerEvent) => {
      down = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY, id: event.pointerId, moved: false } : null;
    };
    const move = (event: PointerEvent) => {
      if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) down.moved = true;
      const id = busy || down?.moved ? null : closest(event);
      setHovered(id);
      canvas.style.cursor = busy ? "wait" : id === null ? "grab" : "pointer";
    };
    const finish = (event: PointerEvent) => {
      if (!busy && down?.id === event.pointerId && !down.moved && Math.hypot(event.clientX - down.x, event.clientY - down.y) <= 5) {
        const id = closest(event);
        if (id !== null) onSelect(id);
      }
      down = null;
    };
    const cancel = () => { down = null; setHovered(null); };
    const leave = () => setHovered(null);
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", finish);
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("pointerleave", leave);
    setHovered(null);
    return () => {
      canvas.removeEventListener("pointerdown", start);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", finish);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("pointerleave", leave);
      canvas.style.cursor = "";
    };
  }, [points, camera, gl, busy, onSelect]);
  return <>
    <color attach="background" args={["#0b0e12"]} />
    <lineSegments geometry={lines[0]}><lineBasicMaterial color="#697d8a" transparent opacity={0.58} /></lineSegments>
    {shared && <lineSegments geometry={lines[1]}><lineBasicMaterial color="#71848e" transparent opacity={0.18} /></lineSegments>}
    {originLine.length >= 2 && <Line points={originLine} color="#edc575" lineWidth={2.5} depthTest={false} toneMapped={false} renderOrder={2} raycast={() => {}} />}
    <lineSegments geometry={routeLine}><lineBasicMaterial color="#7ee7f2" transparent opacity={.8} /></lineSegments>
    <instancedMesh ref={instances} args={[undefined, undefined, graph.nodes.length]} raycast={() => {}}>
      <sphereGeometry args={[1, 12, 8]} /><meshBasicMaterial color="white" />
    </instancedMesh>
    {current >= 0 && <CurrentMarker node={graph.nodes[current]} animation={animation} />}
    <Html position={[0, -2, 0]} center className="space-origin-label" style={{ pointerEvents: "none" }}>0</Html>
    {selected !== current && graph.nodes[selected] && <mesh position={graph.nodes[selected].position} raycast={() => {}}>
      <sphereGeometry args={[0.4, 16, 10]} /><meshBasicMaterial color="#7ee7f2" wireframe />
    </mesh>}
    {hovered !== null && hovered !== selected && graph.nodes[hovered] && <mesh position={graph.nodes[hovered].position} raycast={() => {}}>
      <sphereGeometry args={[0.42, 16, 10]} /><meshBasicMaterial color="#7ee7f2" wireframe />
    </mesh>}
    <OrbitControls ref={controls} onStart={() => { cameraMotion.current = null; }} makeDefault enablePan screenSpacePanning mouseButtons={{ LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.PAN }} enableDamping={false} minDistance={12} maxDistance={1400} />
  </>;
}

function CurrentMarker({ node, animation }: { node: SpaceNode; animation: MoveAnimation | null }) {
  const mesh = useRef<Mesh>(null);
  const previous = useRef(node);
  const previousAnimation = useRef(animation?.id);
  const motion = useRef({ curve: connectionCurve(node, node), elapsed: 1 });
  const { invalidate } = useThree();
  useEffect(() => {
    const animate = animation && animation.id !== previousAnimation.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    motion.current = { curve: connectionCurve(previous.current, node), elapsed: animate ? 0 : 1 };
    previousAnimation.current = animation?.id;
    previous.current = node; invalidate();
  }, [node, animation?.id, invalidate]);
  useFrame((_, delta) => {
    const value = motion.current;
    value.elapsed = Math.min(1, value.elapsed + delta / .28);
    motion.current.curve.getPoint(1 - (1 - value.elapsed) ** 3, mesh.current!.position);
    if (value.elapsed < 1) invalidate();
  });
  return <mesh ref={mesh} raycast={() => {}}><sphereGeometry args={[.9, 16, 12]} /><meshBasicMaterial color="#7ee7f2" wireframe /></mesh>;
}

export default function StateSpacePage({ cubies, history, cubeView, language, busy, animation, travel, onNavigate, onCancel, onScramble }: {
  cubies: CubieState[]; history: Move[]; cubeView: ReactNode; language: Language; busy: boolean; animation: MoveAnimation | null;
  travel: { done: number; total: number } | null;
  onNavigate: (moves: Move[], mode: "walk" | "jump", expectedCube: CubieState[]) => Promise<void>; onCancel: () => void; onScramble: () => void;
}) {
  const zh = language === "zh";
  const colors = useMemo(() => cubeColors(cubies), [cubies]);
  const state = useMemo(() => normalizeColors(colors).key, [colors]);
  const key = useMemo(() => canonicalState(state), [state]);
  const [graph, setGraph] = useState(createSpace);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [routeKeys, setRouteKeys] = useState<string[]>([]);
  const [mode, setMode] = useState<"walk" | "jump">("walk");
  const [radius, setRadius] = useState(2);
  const [layout, setLayout] = useState<"metric" | "branch">("metric");
  const [refresh, setRefresh] = useState(0);
  const [shared, setShared] = useState(true);
  const [attraction, setAttraction] = useState(.18);
  const [forceDraft, setForceDraft] = useState(.18);
  const [reset, setReset] = useState(0);
  const [focusOrigin, setFocusOrigin] = useState(false);
  const [computing, setComputing] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0), navigating = useRef(false);
  const current = graph.nodes.findIndex((node) => node.key === key);
  const selected = graph.nodes.findIndex((node) => node.key === selectedKey);
  const route = useMemo(() => {
    const offset = travel ? Math.min(travel.done + (routeKeys[travel.done] === key ? 0 : 1), routeKeys.length - 1) : Math.max(0, routeKeys.indexOf(key));
    return routeKeys.slice(Math.max(0, offset)).map((value) => graph.nodes.findIndex((node) => node.key === value)).filter((id) => id >= 0);
  }, [routeKeys, graph, key, travel]);
  const originRoute = useMemo(() => {
    const source = graph.nodes.findIndex((node) => node.key === SOLVED_KEY);
    if (source < 0 || current < 0) return [];
    const links = graph.nodes.map(() => new Set<number>());
    const link = (a: number, b: number) => { if (a >= 0 && b >= 0) { links[a].add(b); links[b].add(a); } };
    graph.edges.forEach(({ a, b }) => link(a,b));
    // During a walk the route can include off-screen edges supplied by the
    // worker. Include them so the highlighted path follows every actual turn.
    routeKeys.slice(1).forEach((next, i) => link(graph.nodes.findIndex((node) => node.key === routeKeys[i]), graph.nodes.findIndex((node) => node.key === next)));
    const parents = new Map<number, number>([[source, -1]]), queue = [source];
    for (let i = 0; i < queue.length && !parents.has(current); i++) for (const next of links[queue[i]]) {
      if (!parents.has(next)) { parents.set(next, queue[i]); queue.push(next); }
    }
    if (!parents.has(current)) return [];
    const path = [current]; while (path[0] !== source) path.unshift(parents.get(path[0])!);
    return path;
  }, [graph, current, routeKeys]);
  const locked = busy || computing;
  const currentNode = graph.nodes[current];
  const selectedNode = graph.nodes[selected];
  const nodeName = (value: string) => stateFingerprint(value.split(""));
  useEffect(() => {
    if (travel || navigating.current) return;
    const version = ++generation.current;
    setComputing(true); setError("");
    void requestSpace({ kind: "view", state, history, radius, attraction, layout }).then((result) => {
      if (version === generation.current && result.graph) setGraph(result.graph);
    }).catch((reason) => { if (version === generation.current) setError(String(reason)); })
      .finally(() => { if (version === generation.current) setComputing(false); });
    return () => { generation.current++; };
  }, [state, history, radius, travel, refresh, attraction, layout]);
  const travelTo = useCallback(async (targetKey: string, restore = false) => {
    if (busy || computing || navigating.current || (!restore && targetKey === key)) return;
    navigating.current = true;
    const version = ++generation.current;
    setSelectedKey(targetKey); setComputing(true); setError("");
    try {
      const result = await requestSpace({ kind: restore ? "restore" : "route", state, history, target: targetKey, attraction, layout });
      if (version !== generation.current) return;
      setRouteKeys(result.keys!);
      // A route may use an already discovered shortcut outside the current
      // radius. Keep its nodes temporarily visible until the walk finishes.
      setGraph((previous) => {
        const nodes = [...previous.nodes];
        for (const node of result.routeNodes!) {
          const index = nodes.findIndex((item) => item.key === node.key);
          if (index < 0) nodes.push({ ...node, id: nodes.length }); else nodes[index] = { ...node, id: index };
        }
        const edges = [...previous.edges];
        const existing = new Set(edges.map(({a,b}) => `${Math.min(a,b)}/${Math.max(a,b)}`));
        result.keys!.slice(1).forEach((next, i) => {
          const a = nodes.findIndex((node) => node.key === result.keys![i]), b = nodes.findIndex((node) => node.key === next);
          const identity = `${Math.min(a,b)}/${Math.max(a,b)}`;
          if (a >= 0 && b >= 0 && a !== b && !existing.has(identity)) { edges.push({a,b,shared:true}); existing.add(identity); }
        });
        return { ...previous, nodes, edges };
      });
      setComputing(false);
      await onNavigate(result.restoreMoves ?? result.moves!.map((index) => SPACE_MOVES[index]), restore ? "walk" : mode, cubies);
    } catch (reason) { setError(String(reason)); }
    finally { navigating.current = false; setComputing(false); setRouteKeys([]); setRefresh((value) => value + 1); }
  }, [busy, computing, key, state, history, onNavigate, mode, cubies, attraction, layout]);
  const selectNode = (id: number) => { const target = graph.nodes[id]; if (target) void travelTo(target.key); };
  const solved = colors.every((color, index) => color === SOLVED_COLORS[index]);
  return <section className="space-page" aria-labelledby="space-heading">
    <div className="space-heading"><div><h1 id="space-heading">{zh ? "魔方状态空间" : "Cube state space"}</h1>
      <p>{zh ? "整齐状态是固定原点。点击节点即刻前往，沿同一张图探索；颜色表示距原点的已知最少步数。" : "The solved cube is the fixed origin. Click a node to travel through one continuous map; color shows its shortest known distance from solved."}</p></div>
      <div className="space-heading-actions">
        <button className="secondary-button" disabled={locked || solved} onClick={() => void travelTo(SOLVED_KEY, true)}><ArrowCounterClockwise />{zh ? "旋转复原" : "Restore cube"}</button>
        <button className="secondary-button" onClick={onScramble} disabled={locked}><Shuffle />{zh ? "打乱魔方" : "Scramble cube"}</button>
      </div></div>
    <div className="space-workspace">
      <aside className="space-cube">
        <div className="space-panel-heading"><h2>{zh ? "实时魔方" : "Live cube"}</h2><span className="space-live">{zh ? "同步" : "Linked"}</span></div>
        <div className="space-cube-stage">{cubeView}</div>
        <p className="space-cube-help">{zh ? "青色圈标记当前位置；拖动贴纸时，位置随实际魔方变化。" : "The cyan ring marks your position and follows the actual cube as you turn stickers."}</p>
        <div className="space-inspector">
          <div className="space-panel-heading"><h3>{zh ? "当前状态" : "Current state"}</h3><code data-testid="space-fingerprint">{stateFingerprint(colors)}</code></div>
          <div className="space-net" aria-label={zh ? "六面贴纸状态" : "Six-face sticker state"}>
            {SPACE_FACES.map((face, faceIndex) => <div className={`space-net-face space-net-face--${face}`} key={face}>
              <span>{FACE_LABELS_LOCALIZED[language][face]}</span><div>{colors.slice(faceIndex * 9, faceIndex * 9 + 9).map((color, index) => <i key={index} data-color={color} style={{ background: COLOR_META[color].hex }} />)}</div>
            </div>)}
          </div>
          <p>{zh ? "同构排布仍然合并，每类的代表排布固定。这里保留实际魔方的配色与朝向。" : "Equivalent arrangements still share a fixed representative. This net retains the actual cube’s colors and orientation."}</p>
        </div>
      </aside>
      <section className="space-map" aria-label={zh ? "三维状态图" : "3D state graph"}>
        <div className="space-map-toolbar">
          <div className="space-depth" role="group" aria-label={zh ? "切换模式" : "Travel mode"}>
            <button aria-pressed={mode === "walk"} disabled={locked} onClick={() => setMode("walk")}>{zh ? "逐步变化" : "Walk"}</button>
            <button aria-pressed={mode === "jump"} disabled={locked} onClick={() => setMode("jump")}>{zh ? "直接跳变" : "Jump"}</button>
          </div>
          <label className="space-radius">{zh ? "布局" : "Layout"}<select aria-label={zh ? "布局方式" : "Layout method"} value={layout} disabled={locked} onChange={(event) => setLayout(event.target.value as "metric" | "branch")}><option value="metric">{zh ? "路径等距（近似）" : "Path distance (approx.)"}</option><option value="branch">{zh ? "分支层级" : "Branch layers"}</option></select></label>
          <label className="space-radius">{zh ? "周围可见" : "Show nearby"}<select aria-label={zh ? "可见层数" : "Visible layers"} value={radius} disabled={busy} onChange={(event) => setRadius(Number(event.target.value))}>{[1, 2, 3, 4].map((value) => <option key={value} value={value}>{zh ? `${value} 层` : `${value} layers`}</option>)}</select></label>
          <button className="secondary-button" onClick={() => { setFocusOrigin(false); setReset((value) => value + 1); }}><Crosshair />{zh ? "视角复位" : "Reset view"}</button>
          <button className="text-button" onClick={() => { setFocusOrigin(true); setReset((value) => value + 1); }}>{zh ? "查看原点" : "View origin"}</button>
        </div>
        <div className="space-map-canvas">
          <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [38, 32, 75], fov: 48, near: .1, far: 10000 }} gl={{ antialias: true, powerPreference: "high-performance" }}>
            <GraphWorld graph={graph} current={current} animation={animation} route={route} originRoute={originRoute} selected={selected} shared={shared} reset={reset} focusOrigin={focusOrigin} busy={locked} onSelect={(id) => void selectNode(id)} />
          </Canvas>
          <div className="space-map-caption" data-current-key={key}><span className="space-node-key" />{currentNode ? (zh ? `当前 · 已知最少 ${currentNode.depth} 步` : `Current · ${currentNode.depth} known turns from solved`) : (zh ? "正在定位当前状态…" : "Locating current state…")}</div>
          <span className="space-map-gesture"><ArrowsOutCardinal />{zh ? "点击前往 · 左键旋转 · 中键平移 · 滚轮缩放" : "Click to travel · left drag to orbit · middle drag to pan · scroll to zoom"}</span>
        </div>
        <div className="space-color-legend" aria-label={zh ? "距整齐状态的步数颜色" : "Distance color scale"}>
          <span>{zh ? "金色线：整齐状态 → 当前" : "Gold path: solved → current"}</span><span>{zh ? "已知最少步数" : "Shortest known turns"}</span>{[0, 1, 2, 3, 4, 6, 8, 10, 12].map((value) => <span key={value}><i style={{ background: stepColor(value) }} />{value === 12 ? "12+" : value}</span>)}
          {layout === "branch" && <label className="space-force">{zh ? "连接拉力" : "Link attraction"}<input aria-label={zh ? "连接拉力" : "Link attraction"} type="range" min="0" max="1" step="0.02" value={forceDraft} disabled={locked}
            onChange={(event) => setForceDraft(Number(event.target.value))} onPointerUp={(event) => setAttraction(Number(event.currentTarget.value))} onKeyUp={(event) => setAttraction(Number(event.currentTarget.value))} onBlur={(event) => setAttraction(Number(event.currentTarget.value))} /><output>{Math.round(forceDraft * 100)}%</output></label>}
          <label className="space-shared"><input type="checkbox" checked={shared} onChange={(event) => setShared(event.target.checked)} />{zh ? "其他连线" : "Other links"}</label>
        </div>
        {layout === "metric" && graph.metric && <div className="space-distance-report" aria-live="polite">
          <span>{zh ? `拟合样本：${graph.metric.nodeCount} 节点 / ${graph.metric.pairCount} 对（含隐藏节点）` : `Fit sample: ${graph.metric.nodeCount} nodes / ${graph.metric.pairCount} pairs (includes hidden nodes)`}</span>
          <span>{zh ? "标尺：1 步 ≈ 1 模型 cm" : "Scale: 1 turn ≈ 1 model cm"}</span>
          <span>{zh ? "分步数组平衡误差" : "Distance-balanced RMS error"} {(graph.metric.error * 100).toFixed(1)}%</span>
          {graph.metric.groups.filter((group) => group.steps === 3).map((group) => <span key={group.steps}>{zh ? "3 步节点对" : "3-turn pairs"} {group.mean.toFixed(2)} ± {group.deviation.toFixed(2)} cm{zh ? `（${group.count} 对，均值 ± 标准差）` : ` (${group.count} pairs, mean ± SD)`}</span>)}
          <details><summary>{zh ? "距离拟合比较（斥力前）" : "Compare distance fits (before repulsion)"}</summary><p>{graph.metric.errors.map((item) => `${zh ? ({scaled: "整体缩放", edges: "单步弹簧", stress: "多步距离应力"}[item.method]) : item.method}: ${(item.error * 100).toFixed(1)}%${item.method === graph.metric!.method ? (zh ? "（采用）" : " (selected)") : ""}`).join(" · ")}</p></details>
        </div>}
        <div className="space-travel" aria-live="polite">
          <label className="space-preview-select">{zh ? "选择即前往" : "Choose to travel"}<select value={selectedNode?.key ?? currentNode?.key ?? SOLVED_KEY} disabled={locked} onChange={(event) => { const id = graph.nodes.findIndex((node) => node.key === event.target.value); void selectNode(id); }}>
            {graph.nodes.map((node) => <option key={node.key} value={node.key} data-position={node.position.join(",")} data-depth={node.depth} data-neighbors={node.neighborCount}>{node.key === SOLVED_KEY ? (zh ? "整齐状态 · 原点" : "Solved · origin") : `${nodeName(node.key)} · ${node.depth}${zh ? " 步" : " turns"}`}{node.key === key ? (zh ? " · 当前" : " · current") : ""}</option>)}
          </select></label>
          <span>{travel ? (zh ? `已走 ${travel.done} / ${travel.total} 步` : `${travel.done} / ${travel.total} turns`) : (zh ? "点击节点直接按所选模式变化" : "Click any node to travel in the selected mode")}</span>
          {travel && <button className="secondary-button" onClick={onCancel}>{zh ? "停在下一节点" : "Stop at next node"}</button>}
        </div>
        <div className="space-map-footer" aria-live="polite"><span>{zh ? `可见 ${graph.nodes.length} 个节点 · ${graph.edges.length} 条连线 · 边界外 ${graph.haloCount} 个邻居` : `${graph.nodes.length} nodes · ${graph.edges.length} links · ${graph.haloCount} outside neighbors`}</span><span>{computing ? (zh ? "正在补全邻居并平衡布局…" : "Completing neighbors and balancing layout…") : (layout === "metric" ? (zh ? "节点斥力与父分支避让已启用" : "Node repulsion and parent-branch separation active") : (zh ? "所有连接参与拉力" : "Every link contributes attraction"))}</span></div>
        {graph.truncated && <p className="space-notice">{zh ? `此范围超过单次 ${MAX_SPACE_NODES} 个节点的预算，外层暂未完整显示。可减小层数，或点击边界继续前进。` : `This radius exceeds the ${MAX_SPACE_NODES}-node budget; its outer layer is partial. Reduce the radius or travel to a boundary node.`}</p>}
        {error && <p className="space-notice" role="alert">{error}</p>}
        <div className="space-map-guide"><p>{zh ? "路径等距布局以任意两节点间的已知最短步数为目标距离，比较三种方法后采用样本误差较小者。节点之间增加短程斥力，父分支携带子节点整体避让，以减少穿插。三维中通常无法同时严格等距；模型 cm 不代表屏幕上的物理厘米。分支层级布局可用于对照。" : "Path layout targets the shortest known path between each sampled pair and selects the lowest-error of three methods. Short-range node repulsion and parent-family separation reduce branch interleaving. Exact equality is generally impossible in 3D; model cm are not physical screen centimetres. Use branch layers for comparison."}</p>
          <p>{zh ? "步数来自已发现路径；若其他转动提供更短路线，会向原点修正层级和颜色。尚未证明是完整空间的最短距离。" : "Distances use discovered routes. A shorter alternative corrects the layer and color toward the origin. Global optimality is not yet proven."}</p></div>
      </section>
    </div>
    <p className="space-scope">{zh ? "只绘制周围可见层与固定原点；边界节点再计算一圈邻居后停止递归。布局在后台有限轮次计算；距离拟合最多使用 2400 个节点，大图采样 24 个参照点与直接连接，不在每帧持续计算。" : "Only the selected neighborhood and fixed origin are drawn. Boundary nodes compute one extra neighbor ring without further recursion. Layout runs bounded background passes. Distance fitting uses at most 2400 nodes, with 24 landmarks plus direct edges for large graphs; no per-frame simulation."}</p>
  </section>;
}
