import { ArrowClockwise, ArrowCounterClockwise } from "@phosphor-icons/react";
import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CUBE_TURN_DURATION_MS, faceTurn, getStickerColor, stickerId } from "../cube";
import { COLOR_META } from "../music";
import { FACE_LABELS_LOCALIZED, type Language } from "../i18n";
import {
  GRAPH_CENTERS, GRAPH_RADII, graphFlights, graphFlightPoint, graphNodes,
  dragRingAt, graphSlotId, ringDragMove, signedAngleDelta, type GraphFlight, type GraphPoint,
} from "../stateGraph";
import type { Axis, CubieState, FaceKey, Move, MoveAnimation } from "../types";

const NODES = graphNodes();
const FACES: FaceKey[] = ["up", "left", "back", "front", "right", "down"];
const LABELS: Record<FaceKey, [number, number]> = {
  up: [300, 175], down: [300, 632], left: [65, 270],
  right: [440, 495], front: [160, 495], back: [535, 270],
};
interface RingDrag {
  pointer: number;
  axis: Axis;
  layer: number;
  lastAngle: number;
  totalAngle: number;
  startX: number;
  startY: number;
  startPoint: GraphPoint;
  tolerance: number;
  moved: boolean;
}
interface CubeStateGraphProps {
  cubies: CubieState[];
  animation: MoveAnimation | null;
  selectedFace: FaceKey;
  activeCubieId: string | null;
  busy: boolean;
  language: Language;
  onTurn: (move: Move) => void;
  onSelectFace: (face: FaceKey) => void;
  onEdit?: (cubie: CubieState, face: FaceKey) => void;
  pitchLabel?: (cubie: CubieState, face: FaceKey) => string;
}

function pointerPoint(event: ReactPointerEvent<SVGSVGElement>) {
  const svg = event.currentTarget;
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  const screen = svg.getScreenCTM();
  if (!screen) return null;
  const local = point.matrixTransform(screen.inverse());
  return { point: [local.x, local.y] as GraphPoint, tolerance: 10 / Math.hypot(screen.a, screen.b) };
}

export function CubeStateGraph({
  cubies, animation, selectedFace, activeCubieId, busy, language,
  onTurn, onSelectFace, onEdit, pitchLabel,
}: CubeStateGraphProps) {
  const [clockwise, setClockwise] = useState(true);
  const [flights, setFlights] = useState<GraphFlight[]>([]);
  const [selectedRing, setSelectedRing] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastAnimation = useRef(animation?.id);
  const flightLayer = useRef<SVGGElement>(null);
  const drag = useRef<RingDrag | null>(null);
  const marker = useRef<SVGCircleElement>(null);
  const suppressClick = useRef(false);
  const zh = language === "zh";

  useLayoutEffect(() => {
    if (animation?.id === lastAnimation.current) return;
    lastAnimation.current = animation?.id;
    setFlights(animation && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? graphFlights(cubies, animation.move) : []);
  }, [animation?.id, cubies]);

  useLayoutEffect(() => {
    if (!flights.length) return;
    const elements = Array.from(flightLayer.current!.children);
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 1 : Math.min(1, (now - started) / CUBE_TURN_DURATION_MS);
      const eased = 1 - Math.pow(1 - progress, 3);
      flights.forEach((flight, index) => {
        const [x, y] = graphFlightPoint(flight, eased);
        elements[index].setAttribute("transform", `translate(${x} ${y})`);
      });
      flightLayer.current?.setAttribute("data-progress", String(progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
      else setFlights([]);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [flights]);

  const hiddenSlots = new Set(flights.flatMap((flight) => [graphSlotId(flight.from), graphSlotId(flight.to)]));
  const startDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (drag.current || busy || flights.length || (event.pointerType === "mouse" && event.button !== 0)) return;
    const local = pointerPoint(event);
    if (!local) return;
    const ring = dragRingAt(local.point, local.point, local.tolerance);
    if (!ring) return;
    const { axis, layer } = ring;
    const [cx, cy] = GRAPH_CENTERS[axis];
    const angle = Math.atan2(local.point[1] - cy, local.point[0] - cx);
    event.preventDefault();
    event.stopPropagation();
    suppressClick.current = false;
    drag.current = {
      pointer: event.pointerId, axis, layer, lastAngle: angle, totalAngle: 0,
      startX: event.clientX, startY: event.clientY,
      startPoint: local.point, tolerance: local.tolerance, moved: false,
    };
    setSelectedRing(`${axis}-${layer}`);
    setDragging(true);
  };
  const updateDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const local = pointerPoint(event);
    if (!local) return;
    if (!current.moved) {
      if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) < 6) return;
      const ring = dragRingAt(current.startPoint, local.point, current.tolerance)!;
      current.axis = ring.axis; current.layer = ring.layer;
      const [cx, cy] = GRAPH_CENTERS[current.axis];
      current.lastAngle = Math.atan2(current.startPoint[1] - cy, current.startPoint[0] - cx);
      current.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      suppressClick.current = true;
      setSelectedRing(`${current.axis}-${current.layer}`);
    }
    const [cx, cy] = GRAPH_CENTERS[current.axis];
    const angle = Math.atan2(local.point[1] - cy, local.point[0] - cx);
    current.totalAngle += signedAngleDelta(current.lastAngle, angle);
    current.lastAngle = angle;
    const radius = GRAPH_RADII[current.layer + 1];
    marker.current?.setAttribute("cx", String(cx + radius * Math.cos(angle)));
    marker.current?.setAttribute("cy", String(cy + radius * Math.sin(angle)));
  };
  const endDrag = (event: ReactPointerEvent<SVGSVGElement>, cancelled = false) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    if (!cancelled) updateDrag(event);
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancelled && !busy && current.moved && Math.abs(current.totalAngle) >= 0.06) {
      onTurn(ringDragMove(current.axis, current.layer, current.totalAngle));
    }
  };
  const markerPosition = drag.current ? (() => {
    const current = drag.current!;
    const center = GRAPH_CENTERS[current.axis], radius = GRAPH_RADII[current.layer + 1];
    return [center[0] + radius * Math.cos(current.lastAngle), center[1] + radius * Math.sin(current.lastAngle)];
  })() : [0, 0];

  return <section className="state-graph" aria-label={zh ? "魔方图论状态图" : "Cube state graph"}>
    <div className="state-graph__head">
      <h3>{zh ? "图论状态图" : "Cube state graph"}</h3>
      <div className="rhythm-mode-switch">
        <button aria-pressed={clockwise} onClick={() => setClockwise(true)} aria-label={zh ? "顺时针" : "Clockwise"}><ArrowClockwise /></button>
        <button aria-pressed={!clockwise} onClick={() => setClockwise(false)} aria-label={zh ? "逆时针" : "Counterclockwise"}><ArrowCounterClockwise /></button>
      </div>
    </div>
    <p>{zh ? "沿圆环拖动，旋转对应层；" : "Drag along a ring to turn its layer; "}{onEdit
      ? (zh ? "点击交点切换音高。" : "click a node to cycle pitch.")
      : (zh ? "点击交点按所选方向转面。" : "click a node to turn its face.")}</p>
    <svg viewBox="-25 -20 650 680" className={`state-graph__drawing${dragging ? " is-dragging" : ""}`}
      onPointerDown={startDrag} onPointerMove={updateDrag} onPointerUp={(event) => endDrag(event)}
      onPointerCancel={(event) => endDrag(event, true)}
      onLostPointerCapture={(event) => {
        if (event.target === event.currentTarget && !event.currentTarget.hasPointerCapture(event.pointerId)) endDrag(event, true);
      }}
      onPointerLeave={(event) => { if (drag.current && !drag.current.moved) endDrag(event, true); }}
      onClickCapture={(event) => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); suppressClick.current = false; } }}
      aria-label={zh ? "可拖动的三组同心圆平面等价图" : "Three draggable families of concentric circles"}>
      {(Object.entries(GRAPH_CENTERS) as Array<[Axis, [number, number]]>).map(([axis, [cx, cy]]) => GRAPH_RADII.map((r, index) => {
        const layer = index - 1, key = `${axis}-${layer}`;
        return <g key={key}>
          <circle cx={cx} cy={cy} r={r} className={`graph-ring graph-ring--${axis}${selectedRing === key ? " is-selected" : ""}`} />
          <circle cx={cx} cy={cy} r={r} className="graph-ring-hit" data-axis={axis} data-layer={layer}
            role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy}
            aria-label={`${zh ? "拖动圆环" : "Drag ring"} ${axis.toUpperCase()} ${layer}`}
            onFocus={() => setSelectedRing(key)}
            onKeyDown={(event) => {
              if (busy || !["ArrowLeft", "ArrowRight", "Enter", " "].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              onTurn(ringDragMove(axis, layer, event.key === "ArrowLeft" ? -1 : 1));
            }}><title>{zh ? "沿圆环拖动转层；键盘左右方向键控制方向" : "Drag along this ring; use left/right arrow keys for direction"}</title></circle>
        </g>;
      }))}
      {FACES.map((face) => <text key={face} x={LABELS[face][0]} y={LABELS[face][1]} textAnchor="middle" className="graph-face-label">{FACE_LABELS_LOCALIZED[language][face]}</text>)}
      {NODES.map((node) => {
        const cubie = cubies.find((cell) => cell.position.every((value, i) => value === node.position[i]))!;
        const color = getStickerColor(cubie, node.face);
        const label = `${FACE_LABELS_LOCALIZED[language][node.face]} ${node.position.join(",")} · ${pitchLabel?.(cubie, node.face) ?? color}`;
        const activate = () => {
          if (busy || flights.length) return;
          onSelectFace(node.face);
          if (onEdit) onEdit(cubie, node.face); else onTurn(faceTurn(node.face, clockwise));
        };
        return <g key={graphSlotId(node)} role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} aria-label={label}
          data-sticker-id={stickerId(cubie, node.face)} data-color={color}
          opacity={hiddenSlots.has(graphSlotId(node)) ? 0 : 1}
          className={`graph-node${selectedFace === node.face ? " is-selected" : ""}${activeCubieId === cubie.id && selectedFace === node.face ? " is-active" : ""}`}
          onClick={activate} onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
          }}>
          <title>{label}</title><circle cx={node.x} cy={node.y} r="14" fill="transparent" />
          <circle cx={node.x} cy={node.y} r="9" fill={COLOR_META[color].hex} />
        </g>;
      })}
      <g ref={flightLayer} className="graph-flight-layer" aria-hidden="true">
        {flights.map((flight) => <g key={flight.sticker} data-moving-sticker={flight.sticker} transform={`translate(${flight.from.x} ${flight.from.y})`}>
          <circle r="9" fill={COLOR_META[flight.color].hex} className="graph-flight-dot" />
        </g>)}
      </g>
      <circle ref={marker} cx={markerPosition[0]} cy={markerPosition[1]} r="7" className="graph-drag-marker" visibility={dragging ? "visible" : "hidden"} />
    </svg>
    <div className="graph-face-controls">{FACES.map((face) => <div key={face}>
      <button className={selectedFace === face ? "is-selected" : ""} disabled={busy} onClick={() => onSelectFace(face)}>{FACE_LABELS_LOCALIZED[language][face]}</button>
      <button disabled={busy} aria-label={`${FACE_LABELS_LOCALIZED[language][face]} ${zh ? "逆时针转动" : "counterclockwise turn"}`} onClick={() => onTurn(faceTurn(face, false))}><ArrowCounterClockwise /></button>
      <button disabled={busy} aria-label={`${FACE_LABELS_LOCALIZED[language][face]} ${zh ? "顺时针转动" : "clockwise turn"}`} onClick={() => onTurn(faceTurn(face))}><ArrowClockwise /></button>
    </div>)}</div>
  </section>;
}
