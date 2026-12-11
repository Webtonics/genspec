/**
 * How each markup type is drawn, in PDF points around its anchor point. Colours
 * come from the theme tokens: markup red (amber in SCADA), temporary instruments
 * blue (cyan in SCADA), so the overlay follows the display mode.
 */
import type { ReactNode } from 'react';
import { CALLOUT_FONT, calloutLayout } from '@/markup/callout';
import { cloudPath, polylinePath, pointAlong } from '@/markup/geometry';
import { type SymbolType, isSymbolType } from '@/markup/ops';
import { type HouseStyle, PLAIN_STYLE, SCOPE_WIDTH, scopeColourFor } from '@/markup/houseStyle';
import { type Ink, type Prim, type SymbolSpec, type SymbolStyle, lineupBadge, symbolBox, symbolPrims, symbolTexts } from '@/markup/shapes';
import { newLineLabel, positionAbbrev, removalBox, removalHatch, removalLabel } from '@/markup/symbols';
import type { FittingKind, Markup, MarkupType, Point } from '@/model/types';

export { positionAbbrev };

/** Tag text with a halo in the sheet colour so it reads over drawing linework. */
export function TagText({
  x,
  y,
  anchor = 'start',
  size = 7,
  className = 'fill-markup',
  children,
}: {
  x: number;
  y: number;
  anchor?: 'start' | 'middle' | 'end';
  size?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={size}
      fontWeight={700}
      className={`${className} stroke-sheet`}
      strokeWidth={2.3}
      strokeLinejoin="round"
      paintOrder="stroke"
      style={{ userSelect: 'none' }}
    >
      {children}
    </text>
  );
}

const FILL: Record<Ink, string> = {
  markup: 'fill-markup',
  instrument: 'fill-instrument',
  sheet: 'fill-sheet',
  open: 'fill-valve-open',
  lineup: 'fill-lineup',
};
const STROKE: Record<Ink, string> = {
  markup: 'stroke-markup',
  instrument: 'stroke-instrument',
  sheet: 'stroke-sheet',
  open: 'stroke-valve-open',
  lineup: 'stroke-lineup',
};

/** One shape primitive in theme colours. */
function PrimShape({ prim }: { prim: Prim }) {
  if (prim.k === 'line') {
    return (
      <line
        x1={prim.a.x}
        y1={prim.a.y}
        x2={prim.b.x}
        y2={prim.b.y}
        className={STROKE[prim.ink]}
        strokeWidth={prim.w}
        strokeLinecap={prim.round ? 'round' : undefined}
      />
    );
  }
  const className = [prim.fill && FILL[prim.fill], prim.stroke && STROKE[prim.stroke]].filter(Boolean).join(' ');
  const common = { className, fill: prim.fill ? undefined : 'none', strokeWidth: prim.stroke ? prim.w : undefined };
  if (prim.k === 'circle') return <circle cx={prim.c.x} cy={prim.c.y} r={prim.r} {...common} />;
  return (
    <path
      d={polylinePath(prim.pts, prim.closed)}
      {...common}
      strokeLinejoin="round"
      strokeLinecap={prim.round ? 'round' : undefined}
    />
  );
}

/** The symbol itself, centred on (0, 0), before rotation. Shared with the PDF export through symbolPrims. */
export function SymbolShape({ spec, style }: { spec: Pick<SymbolSpec, 'type' | 'valvePosition' | 'fitting'>; style?: SymbolStyle }) {
  return (
    <>
      {symbolPrims(spec, style).map((prim, i) => (
        <PrimShape key={i} prim={prim} />
      ))}
    </>
  );
}

/** A complete symbol markup (shape, tag, valve state, sizes) at its point. */
export function SymbolGlyph({
  spec,
  point,
  showLabel = true,
  scale = 1,
  style,
  lineupNo,
  children,
}: {
  spec: SymbolSpec;
  point: Point;
  showLabel?: boolean;
  /** The drawing's symbol size: symbol and labels together. */
  scale?: number;
  /** House drawing style, such as green open valves. */
  style?: SymbolStyle;
  /** A valve's line-up number, boxed beside it. */
  lineupNo?: string;
  /** Extra layers drawn under the symbol, e.g. hover and selection. */
  children?: ReactNode;
}) {
  const rotation = spec.rotation ?? 0;
  const texts = symbolTexts(spec).filter((t) => showLabel || !t.halo);
  const badge = lineupNo && showLabel ? lineupBadge(spec, lineupNo) : null;
  return (
    <g transform={`translate(${point.x} ${point.y})${scale !== 1 ? ` scale(${scale})` : ''}`}>
      {children}
      <g transform={rotation ? `rotate(${rotation})` : undefined}>
        <SymbolShape spec={spec} style={style} />
      </g>
      {badge && (
        <g data-lineup-no={lineupNo}>
          <rect x={badge.box[0]} y={badge.box[1]} width={badge.box[2]} height={badge.box[3]} rx={1.5} className="fill-sheet stroke-lineup" strokeWidth={1.1} />
          <text
            x={badge.text.x}
            y={badge.text.y}
            textAnchor="middle"
            fontSize={badge.text.size}
            fontWeight={badge.text.weight}
            className={FILL[badge.text.ink]}
            style={{ userSelect: 'none' }}
          >
            {badge.text.text}
          </text>
        </g>
      )}
      {texts.map((t, i) =>
        t.halo ? (
          <TagText key={i} x={t.x} y={t.y} anchor={t.anchor} size={t.size} className={FILL[t.ink]}>
            {t.text}
          </TagText>
        ) : (
          <text
            key={i}
            x={t.x}
            y={t.y}
            textAnchor={t.anchor}
            fontSize={t.size}
            fontWeight={t.weight}
            className={FILL[t.ink]}
            style={{ userSelect: 'none' }}
          >
            {t.text}
          </text>
        ),
      )}
    </g>
  );
}

/** Test boundary: red revision cloud, closed and lightly tinted once it has three or more points. */
export function BoundaryGlyph({ points, label, scale = 1 }: { points: Point[]; label?: string; scale?: number }) {
  const closed = points.length >= 3;
  const top = points.reduce((best, p) => (p.y < best.y ? p : best), points[0]);
  return (
    <g>
      <path
        d={cloudPath(points, closed)}
        className="fill-markup stroke-markup"
        fillOpacity={closed ? 0.045 : 0}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      {label && (
        <TagText x={top.x} y={top.y - 9 * scale} size={8 * scale}>
          {label}
        </TagText>
      )}
    </g>
  );
}

/** Test pack scope: a translucent highlighter band along the pipe, in the section's colour. */
export function ScopeGlyph({ points, colour, scale = 1 }: { points: Point[]; colour: string; scale?: number }) {
  return (
    <path
      d={polylinePath(points)}
      fill="none"
      stroke={colour}
      strokeOpacity={0.5}
      strokeWidth={SCOPE_WIDTH * scale}
      strokeLinecap="round"
      strokeLinejoin="round"
      data-scope-colour={colour}
    />
  );
}

/** Purge route: highlighter band under a dashed line, with an arrow showing the flow direction. */
export function PurgeRouteGlyph({ points, label, scale = 1 }: { points: Point[]; label?: string; scale?: number }) {
  if (points.length < 2) return null;
  const d = polylinePath(points);
  const end = pointAlong(points, 1);
  const mid = pointAlong(points, 0.5);
  const a = end.angle;
  const tip = end.point;
  const back = { x: tip.x - Math.cos(a) * 9, y: tip.y - Math.sin(a) * 9 };
  const nx = -Math.sin(a) * 4.5;
  const ny = Math.cos(a) * 4.5;
  return (
    <g>
      <path d={d} fill="none" className="stroke-highlight" strokeOpacity={0.45} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" className="stroke-markup" strokeWidth={1.6} strokeDasharray="6 4" strokeLinejoin="round" />
      <polygon
        points={`${tip.x},${tip.y} ${back.x + nx},${back.y + ny} ${back.x - nx},${back.y - ny}`}
        className="fill-markup"
      />
      {label && (
        <TagText x={mid.point.x} y={mid.point.y - 9 * scale} anchor="middle" size={7.5 * scale}>
          {label}
        </TagText>
      )}
    </g>
  );
}

/** New pipe: a solid heavy line in markup colour, labelled with its size and line number. */
export function NewLineGlyph({ points, label, scale = 1 }: { points: Point[]; label?: string; scale?: number }) {
  if (points.length < 2) return null;
  const mid = pointAlong(points, 0.5).point;
  return (
    <g>
      <path d={polylinePath(points)} fill="none" className="stroke-markup" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
      {label && (
        <TagText x={mid.x} y={mid.y - 6 * scale} anchor="middle" size={7.5 * scale}>
          {label}
        </TagText>
      )}
    </g>
  );
}

/** Removal: dashed box struck through with hatching, so what goes stays readable underneath. */
export function RemovalGlyph({ points, label, scale = 1 }: { points: Point[]; label?: string; scale?: number }) {
  if (points.length < 2) return null;
  const box = removalBox(points);
  return (
    <g>
      <rect {...box} className="fill-markup stroke-markup" fillOpacity={0.05} strokeWidth={1.2} strokeDasharray="5 3" />
      {removalHatch(points).map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="stroke-markup" strokeWidth={0.9} strokeOpacity={0.7} />
      ))}
      {label && (
        <TagText x={box.x} y={box.y - 3 * scale} size={7 * scale}>
          {label}
        </TagText>
      )}
    </g>
  );
}

/** Ink for a highlighted note: dark on the yellow box in both display modes, as it prints. */
const HIGHLIGHT_TEXT = '#111827';

/**
 * Note callout: open arrow to the item, boxed note. Laid out by calloutLayout so it
 * wraps exactly as it prints. An empty note shows a muted placeholder (and prints nothing).
 */
export function CalloutGlyph({ points, text, highlight, scale = 1 }: { points: Point[]; text?: string; highlight?: boolean; scale?: number }) {
  const L = calloutLayout(points, text, scale);
  return (
    <g>
      {L.leader && (
        <line
          x1={L.leader[0].x}
          y1={L.leader[0].y}
          x2={L.leader[1].x}
          y2={L.leader[1].y}
          className="stroke-markup"
          strokeWidth={L.strokeWidth}
        />
      )}
      {L.arrow && (
        <polyline
          points={L.arrow.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          className="stroke-markup"
          strokeWidth={L.strokeWidth}
          strokeLinejoin="round"
        />
      )}
      <rect
        {...L.box}
        className={highlight ? 'fill-highlight stroke-markup' : 'fill-sheet stroke-markup'}
        strokeWidth={L.strokeWidth}
        strokeDasharray={L.empty ? `${3 * scale} ${2 * scale}` : undefined}
      />
      <text
        fontFamily={CALLOUT_FONT}
        fontSize={L.fontSize}
        fontStyle={L.empty ? 'italic' : undefined}
        className={L.empty ? 'fill-muted' : highlight ? undefined : 'fill-markup'}
        fill={!L.empty && highlight ? HIGHLIGHT_TEXT : undefined}
        style={{ userSelect: 'none', whiteSpace: 'pre' }}
      >
        {L.lines.map((l, i) => (
          <tspan key={i} x={l.x} y={l.y}>
            {l.text}
          </tspan>
        ))}
      </text>
    </g>
  );
}

/** Stand-alone icon of a markup type, for the toolbar, panel and legend. */
export function MarkupIcon({ type, fitting, className = 'size-6' }: { type: MarkupType; fitting?: FittingKind; className?: string }) {
  if (type === 'newLine') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d="M 4 24 L 14 24 L 14 9 L 28 9" fill="none" className="stroke-markup" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'removal') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <rect x={5} y={8} width={22} height={16} className="fill-markup stroke-markup" fillOpacity={0.06} strokeWidth={1.5} strokeDasharray="3.5 2" />
        <path d="M 5 18 L 15 8 M 9 24 L 25 8 M 17 24 L 27 14" className="stroke-markup" strokeWidth={1.2} />
      </svg>
    );
  }
  if (type === 'boundary') {
    const pts = [
      { x: 6, y: 9 },
      { x: 26, y: 9 },
      { x: 26, y: 23 },
      { x: 6, y: 23 },
    ];
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d={cloudPath(pts, true, 5)} className="fill-markup stroke-markup" fillOpacity={0.08} strokeWidth={1.7} />
      </svg>
    );
  }
  if (type === 'scope') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d="M 4 24 L 14 24 L 14 9 L 28 9" fill="none" className="stroke-sheet-line" strokeWidth={1.4} />
        <path d="M 4 24 L 14 24 L 14 9 L 28 9" fill="none" stroke="#C0FF00" strokeOpacity={0.75} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (type === 'purgeRoute') {
    const d = 'M 4 25 L 13 12 L 26 12';
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d={d} fill="none" className="stroke-highlight" strokeOpacity={0.5} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
        <path d={d} fill="none" className="stroke-markup" strokeWidth={1.7} strokeDasharray="4 2.5" />
        <path d="M 29 12 L 23.5 9 L 23.5 15 Z" className="fill-markup" />
      </svg>
    );
  }
  if (type === 'callout') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d="M 5 27 L 13 19" fill="none" className="stroke-markup" strokeWidth={1.6} />
        <path d="M 5.5 22 L 5 27 L 10 26.5" fill="none" className="stroke-markup" strokeWidth={1.6} strokeLinejoin="round" />
        <rect x={12} y={5} width={16} height={14} className="fill-sheet stroke-markup" strokeWidth={1.6} />
        <path d="M 15 9.5 L 25 9.5 M 15 14 L 22 14" className="stroke-markup" strokeWidth={1.5} />
      </svg>
    );
  }
  if (!isSymbolType(type)) return null;
  // The Fitting tool as a whole shows a tee: a reducer alone looks too like an off-sheet connector.
  const kind = type === 'fitting' ? (fitting ?? 'reducingTee') : undefined;
  const [x, y, w, h] = symbolBox(type, kind);
  const size = Math.max(w, h) + 5;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const tag = type === 'gauge' ? 'PI' : type === 'recorder' ? 'PR' : type === 'tieIn' ? 'TI' : '';
  return (
    <svg viewBox={`${cx - size / 2} ${cy - size / 2} ${size} ${size}`} className={className} aria-hidden>
      <SymbolGlyph spec={{ type, tag, valvePosition: 'closed', fitting: kind }} point={{ x: 0, y: 0 }} showLabel={false} />
    </svg>
  );
}

/** Markup ready to draw: symbol, line, removal box or callout, at the drawing's symbol size. */
const isSymbolMarkup = (m: Markup): m is Markup & { type: SymbolType } => isSymbolType(m.type);

export function MarkupGlyph({
  markup,
  sectionName,
  scale = 1,
  house = PLAIN_STYLE,
}: {
  markup: Markup;
  sectionName?: string;
  scale?: number;
  house?: HouseStyle;
}) {
  if (markup.type === 'boundary') {
    return <BoundaryGlyph points={markup.points} label={sectionName ? `${markup.tag} · ${sectionName}` : markup.tag} scale={scale} />;
  }
  if (markup.type === 'purgeRoute') return <PurgeRouteGlyph points={markup.points} label={markup.tag} scale={scale} />;
  if (markup.type === 'scope') return <ScopeGlyph points={markup.points} colour={scopeColourFor(house, markup.sectionId)} scale={scale} />;
  if (markup.type === 'newLine') return <NewLineGlyph points={markup.points} label={newLineLabel(markup)} scale={scale} />;
  if (markup.type === 'removal') return <RemovalGlyph points={markup.points} label={removalLabel(markup)} scale={scale} />;
  if (markup.type === 'callout') return <CalloutGlyph points={markup.points} text={markup.text} highlight={markup.highlight} scale={scale} />;
  if (!isSymbolMarkup(markup)) return null;
  return (
    <SymbolGlyph
      spec={markup}
      point={markup.points[0]}
      scale={scale}
      style={{ valveColours: house.valveColours }}
      lineupNo={house.lineup.get(markup.id)}
    />
  );
}
