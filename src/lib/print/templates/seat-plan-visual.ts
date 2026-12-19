/**
 * Visual 2D Architectural & 3D Isometric Vector Floor Plan Engine
 * Generates crisp, infinitely scalable SVG classroom seating diagrams for both
 * interactive screen preview and 300 DPI physical printing (color & monochrome-safe).
 */

import { escapeHtml } from "@/lib/utils";
import {
  renderCompactHeader,
  renderDocTitle,
  renderDocFooter,
  renderSignatureBlocks,
  wrapInPrintHtml,
  type SchoolInfo,
} from "@/lib/print/core";
import {
  resolveRoomColumns,
  type BenchAssignment,
  type DoorPosition,
  type SeatingStrategy,
} from "@/lib/exam-seat-utils";

export type SeatAuditViewMode = "isometric3d" | "topdown2d";

export interface VisualClassLegendItem {
  classKey: string;
  className: string;
  sectionName: string;
  count: number;
  rollRange: string;
  colorIndex: number;
}

export interface VisualRoomAuditData {
  roomId: string;
  roomName: string;
  capacity: number;
  tablesCount: number;
  seatsPerTable: number;
  columnsCount?: number;
  rowsCount?: number;
  doorPosition?: DoorPosition;
  benches: BenchAssignment[];
  legend: VisualClassLegendItem[];
  totalSeated: number;
}

export interface VisualSeatAuditOptions {
  examName: string;
  examId: string;
  shiftLabel: string;
  academicYear?: string;
  viewMode: SeatAuditViewMode;
  seatingStrategy: SeatingStrategy;
  includeSignatureRoster: boolean;
}

// Distinct, high-contrast academic palettes with monochrome-safe badge patterns
const CLASS_PALETTES = [
  { fill: "#EEF2FF", stroke: "#3B49DF", accent: "#312E81", tagBg: "#3B49DF", tagText: "#FFFFFF", marker: "●" },
  { fill: "#ECFDF5", stroke: "#059669", accent: "#065F46", tagBg: "#059669", tagText: "#FFFFFF", marker: "■" },
  { fill: "#FFFBEB", stroke: "#D97706", accent: "#92400E", tagBg: "#D97706", tagText: "#FFFFFF", marker: "▲" },
  { fill: "#FDF2F8", stroke: "#DB2777", accent: "#9D174D", tagBg: "#DB2777", tagText: "#FFFFFF", marker: "◆" },
  { fill: "#F0F9FF", stroke: "#0284C7", accent: "#075985", tagBg: "#0284C7", tagText: "#FFFFFF", marker: "★" },
  { fill: "#F5F3FF", stroke: "#7C3AED", accent: "#5B21B6", tagBg: "#7C3AED", tagText: "#FFFFFF", marker: "✚" },
];

function getClassPalette(colorIndex: number) {
  return CLASS_PALETTES[Math.abs(colorIndex) % CLASS_PALETTES.length];
}

function compactClassLabel(className: string, sectionName: string): string {
  const shortClass = className
    .replace(/^Class\s+/i, "C-")
    .replace(/^Grade\s+/i, "G-")
    .trim();
  const shortSec = sectionName.replace(/^Section\s+/i, "").trim();
  if (!shortSec) return shortClass;
  return `${shortClass} (${shortSec})`;
}

function truncateText(text: string, maxLen: number): string {
  const clean = (text || "").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

/**
 * Generates an extruded 3D Isometric Vector SVG classroom map using Painter's Algorithm.
 */
export function renderRoomIsometricSvg(
  room: VisualRoomAuditData,
  opts?: { widthAttr?: string; heightAttr?: string }
): string {
  const benches = room.benches;
  const cols = resolveRoomColumns({
    tables_count: Math.max(1, benches.length),
    columns_count: room.columnsCount,
  });
  const maxBenchRow = benches.reduce((m, b) => Math.max(m, b.row + 1), 1);
  const rows = Math.max(
    1,
    Math.ceil(benches.length / cols),
    room.rowsCount ? Math.floor(room.rowsCount) : 1,
    maxBenchRow
  );
  const seatsPerBench = Math.max(1, room.seatsPerTable || 2);

  // World-space coordinates (in virtual mm-scale units)
  const benchW = seatsPerBench === 1 ? 80 : seatsPerBench === 2 ? 140 : 174;
  const benchD = 58;
  const aisleX = 32;
  const rowGapY = 30;
  const deskThickness = 16;

  const frontMargin = 92; // Space for Whiteboard + Invigilator Podium
  const sidePad = 38;
  const backPad = 26;

  const gridWidth = cols * benchW + (cols - 1) * aisleX;
  const gridDepth = rows * benchD + (rows - 1) * rowGapY;

  const roomW = gridWidth + sidePad * 2;
  const roomD = frontMargin + gridDepth + backPad;

  // Isometric projection helpers (30 deg angle: cos30 = 0.866, sin30 = 0.5)
  const COS30 = 0.8660254;
  const SIN30 = 0.5;
  const iso = (wx: number, wy: number, wz = 0): [number, number] => [
    (wx - wy) * COS30,
    (wx + wy) * SIN30 - wz,
  ];
  const pt = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  const poly = (pts: [number, number][]) => pts.map(pt).join(" ");

  // Compute exact bounding box around the 3D room shell + podium
  const corners: [number, number][] = [
    iso(0, 0, 26),
    iso(roomW, 0, 26),
    iso(roomW, roomD, 0),
    iso(0, roomD, 0),
    iso(0, 0, 0),
    iso(roomW, 0, 0),
  ];
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const minX = Math.min(...xs) - 22;
  const maxX = Math.max(...xs) + 22;
  const minY = Math.min(...ys) - 22;
  const maxY = Math.max(...ys) + 18;
  const vbW = maxX - minX;
  const vbH = maxY - minY;

  const parts: string[] = [];

  // Floor polygon
  const f0 = iso(0, 0, 0);
  const f1 = iso(roomW, 0, 0);
  const f2 = iso(roomW, roomD, 0);
  const f3 = iso(0, roomD, 0);
  parts.push(
    `<polygon points="${poly([f0, f1, f2, f3])}" fill="#F8FAFC" stroke="#94A3B8" stroke-width="1.6" stroke-linejoin="round" />`
  );

  // Subtle floor blueprint grid lines
  for (let c = 1; c < cols; c++) {
    const aisleCenterX = sidePad + c * benchW + (c - 0.5) * aisleX;
    const gStart = iso(aisleCenterX, frontMargin - 10, 0);
    const gEnd = iso(aisleCenterX, roomD - 8, 0);
    parts.push(
      `<line x1="${gStart[0].toFixed(1)}" y1="${gStart[1].toFixed(1)}" x2="${gEnd[0].toFixed(1)}" y2="${gEnd[1].toFixed(1)}" stroke="#CBD5E1" stroke-width="1" stroke-dasharray="5 5" />`
    );
  }

  // Front Accent Wall Strip (indicates front of room / chalkboard side)
  const wallH = 26;
  const w0 = iso(0, 0, 0);
  const w1 = iso(roomW, 0, 0);
  const w2 = iso(roomW, 0, wallH);
  const w3 = iso(0, 0, wallH);
  parts.push(
    `<polygon points="${poly([w0, w1, w2, w3])}" fill="#E2E8F0" stroke="#94A3B8" stroke-width="1.2" />`
  );

  // Whiteboard mounted on front wall
  const wbL = roomW * 0.28;
  const wbR = roomW * 0.72;
  const wbPts = [iso(wbL, 0, 4), iso(wbR, 0, 4), iso(wbR, 0, 22), iso(wbL, 0, 22)];
  parts.push(
    `<polygon points="${poly(wbPts)}" fill="#FFFFFF" stroke="#3B49DF" stroke-width="1.6" />`
  );
  const wbCenter = iso((wbL + wbR) / 2, 0, 13);
  parts.push(
    `<text x="${wbCenter[0].toFixed(1)}" y="${wbCenter[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="700" fill="#1E293B" data-emphasis="true" transform="rotate(30 ${wbCenter[0].toFixed(1)} ${wbCenter[1].toFixed(1)})">FRONT • WHITEBOARD</text>`
  );

  // Door indicator
  const doorPos = room.doorPosition || "front_left";
  const doorWx = doorPos.includes("left") ? 14 : roomW - 56;
  const doorWy = doorPos.startsWith("front") ? 20 : roomD - 34;
  const d0 = iso(doorWx, doorWy, 0);
  const d1 = iso(doorWx + 42, doorWy, 0);
  const d2 = iso(doorWx + 42, doorWy + 22, 0);
  const d3 = iso(doorWx, doorWy + 22, 0);
  parts.push(
    `<polygon points="${poly([d0, d1, d2, d3])}" fill="#FEF3C7" stroke="#D97706" stroke-width="1.2" stroke-dasharray="3 2" />`
  );
  const dMid = iso(doorWx + 21, doorWy + 11, 0);
  parts.push(
    `<text x="${dMid[0].toFixed(1)}" y="${dMid[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" fill="#92400E" data-emphasis="true" transform="rotate(30 ${dMid[0].toFixed(1)} ${dMid[1].toFixed(1)})">DOOR</text>`
  );

  // Teacher's Podium (3D Prism in front center, cleanly separated from front wall)
  const podW = 104;
  const podD = 30;
  const podX = (roomW - podW) / 2;
  const podY = 30;
  const podH = 14;
  const pTop = [
    iso(podX, podY, podH),
    iso(podX + podW, podY, podH),
    iso(podX + podW, podY + podD, podH),
    iso(podX, podY + podD, podH),
  ];
  const pFront = [
    iso(podX, podY + podD, podH),
    iso(podX + podW, podY + podD, podH),
    iso(podX + podW, podY + podD, 0),
    iso(podX, podY + podD, 0),
  ];
  const pRight = [
    iso(podX + podW, podY, podH),
    iso(podX + podW, podY + podD, podH),
    iso(podX + podW, podY + podD, 0),
    iso(podX + podW, podY, 0),
  ];
  parts.push(
    `<polygon points="${poly(pFront)}" fill="#334155" stroke="#1E293B" stroke-width="1" />`,
    `<polygon points="${poly(pRight)}" fill="#475569" stroke="#1E293B" stroke-width="1" />`,
    `<polygon points="${poly(pTop)}" fill="#FEF08A" stroke="#CA8A04" stroke-width="1.3" />`
  );
  const pMid = iso(podX + podW / 2, podY + podD / 2, podH);
  parts.push(
    `<text x="${pMid[0].toFixed(1)}" y="${pMid[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="8.2" font-weight="700" fill="#713F12" data-emphasis="true" transform="rotate(30 ${pMid[0].toFixed(1)} ${pMid[1].toFixed(1)})">TEACHER PODIUM</text>`
  );

  // Render benches back-to-front? Wait: in standard iso(wx, wy):
  // Larger (wx + wy) is closer to camera (bottom of screen).
  // So rendering in ascending row (0..rows-1) and ascending col (0..cols-1)
  // draws smaller (wx+wy) FIRST (back) and larger (wx+wy) LAST (front) — exact Painter's Algorithm!
  const sortedBenches = [...benches].sort((a, b) => a.row - b.row || a.col - b.col);

  for (const bench of sortedBenches) {
    const bx = sidePad + bench.col * (benchW + aisleX);
    const by = frontMargin + bench.row * (benchD + rowGapY);
    const bz = deskThickness;

    // Ground drop shadow
    const s0 = iso(bx + 4, by + 4, 0);
    const s1 = iso(bx + benchW + 4, by + 4, 0);
    const s2 = iso(bx + benchW + 4, by + benchD + 4, 0);
    const s3 = iso(bx + 4, by + benchD + 4, 0);
    parts.push(`<polygon points="${poly([s0, s1, s2, s3])}" fill="#CBD5E1" opacity="0.45" />`);

    // 3D Extruded Front Edge (wy = by + benchD) & Right Edge (wx = bx + benchW)
    const eFront = [
      iso(bx, by + benchD, bz),
      iso(bx + benchW, by + benchD, bz),
      iso(bx + benchW, by + benchD, 0),
      iso(bx, by + benchD, 0),
    ];
    const eRight = [
      iso(bx + benchW, by, bz),
      iso(bx + benchW, by + benchD, bz),
      iso(bx + benchW, by + benchD, 0),
      iso(bx + benchW, by, 0),
    ];
    const eLeft = [
      iso(bx, by, bz),
      iso(bx, by + benchD, bz),
      iso(bx, by + benchD, 0),
      iso(bx, by, 0),
    ];
    parts.push(
      `<polygon points="${poly(eLeft)}" fill="#94A3B8" stroke="#475569" stroke-width="0.9" stroke-linejoin="round" />`,
      `<polygon points="${poly(eRight)}" fill="#64748B" stroke="#334155" stroke-width="0.9" stroke-linejoin="round" />`,
      `<polygon points="${poly(eFront)}" fill="#475569" stroke="#1E293B" stroke-width="1" stroke-linejoin="round" />`
    );

    // Render each seat compartment on the desk top
    const seatW = benchW / seatsPerBench;
    for (let s = 0; s < seatsPerBench; s++) {
      const occ = bench.seats[s] || null;
      const sx0 = bx + s * seatW;
      const sx1 = sx0 + seatW;
      const pal = occ ? getClassPalette(occ.colorIndex) : null;

      const seatPoly = [
        iso(sx0, by, bz),
        iso(sx1, by, bz),
        iso(sx1, by + benchD, bz),
        iso(sx0, by + benchD, bz),
      ];

      parts.push(
        `<polygon points="${poly(seatPoly)}" fill="${pal ? pal.fill : "#FFFFFF"}" stroke="${pal ? pal.stroke : "#CBD5E1"}" stroke-width="1.2" stroke-linejoin="round" />`
      );

      // Class top color strip along back edge of seat
      if (pal) {
        const stripPoly = [
          iso(sx0 + 1, by + 1, bz),
          iso(sx1 - 1, by + 1, bz),
          iso(sx1 - 1, by + 8, bz),
          iso(sx0 + 1, by + 8, bz),
        ];
        parts.push(`<polygon points="${poly(stripPoly)}" fill="${pal.tagBg}" />`);
      }

      const center = iso(sx0 + seatW / 2, by + benchD * 0.48, bz);
      if (occ && pal) {
        const clsTag = truncateText(compactClassLabel(occ.className, occ.sectionName), 13);
        const rollStr = `R-${truncateText(occ.roll, 8)}`;
        const nameStr = truncateText(occ.name, 14);

        // Projected text: crisp horizontal labels anchored at seat center for instant readability
        parts.push(
          `<g class="pd-seat-label-group">
            <rect x="${(center[0] - 28).toFixed(1)}" y="${(center[1] - 19).toFixed(1)}" width="56" height="33" rx="3.5" fill="#FFFFFF" fill-opacity="0.94" stroke="${pal.stroke}" stroke-width="0.9" />
            <text x="${center[0].toFixed(1)}" y="${(center[1] - 10.5).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" fill="${pal.accent}" data-emphasis="true">${escapeHtml(pal.marker)} ${escapeHtml(clsTag)}</text>
            <text x="${center[0].toFixed(1)}" y="${(center[1] - 0.5).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="10.2" font-weight="700" fill="#111827" class="pd-seat-roll" data-emphasis="true">${escapeHtml(rollStr)}</text>
            <text x="${center[0].toFixed(1)}" y="${(center[1] + 9).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="6.8" fill="#475569">${escapeHtml(nameStr)}</text>
          </g>`
        );
      } else {
        parts.push(
          `<text x="${center[0].toFixed(1)}" y="${center[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="7.5" fill="#94A3B8">Empty</text>`
        );
      }
    }

    // Center divider between seats on multi-seat benches
    if (seatsPerBench > 1) {
      for (let div = 1; div < seatsPerBench; div++) {
        const dx = bx + div * seatW;
        const pA = iso(dx, by, bz);
        const pB = iso(dx, by + benchD, bz);
        parts.push(
          `<line x1="${pA[0].toFixed(1)}" y1="${pA[1].toFixed(1)}" x2="${pB[0].toFixed(1)}" y2="${pB[1].toFixed(1)}" stroke="#334155" stroke-width="1.3" stroke-dasharray="3 2" />`
        );
      }
    }

    // Bench number pill drawn LAST on top of the front extruded edge so it is never clipped
    const edgeMid = iso(bx + benchW / 2, by + benchD, bz / 2);
    parts.push(
      `<g class="pd-bench-badge">
        <rect x="${(edgeMid[0] - 22).toFixed(1)}" y="${(edgeMid[1] - 5.8).toFixed(1)}" width="44" height="11.6" rx="2.5" fill="#1E293B" stroke="#F8FAFC" stroke-width="0.6" />
        <text x="${edgeMid[0].toFixed(1)}" y="${edgeMid[1].toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="7.2" font-weight="700" fill="#FFFFFF" data-emphasis="true">BENCH #${bench.benchNo}</text>
      </g>`
    );
  }

  const widthAttr = opts?.widthAttr || "100%";
  const heightAttrSnippet =
    opts?.heightAttr && opts.heightAttr !== "auto"
      ? ` height="${opts.heightAttr}"`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(1)} ${minY.toFixed(1)} ${vbW.toFixed(1)} ${vbH.toFixed(1)}" width="${widthAttr}"${heightAttrSnippet} style="display:block;max-width:100%;height:auto;font-family:var(--p-font-sans, 'Google Sans', system-ui, sans-serif);">
    ${parts.join("\n")}
  </svg>`;
}

/**
 * Generates a clean 2D Architectural Top-Down Floor Plan SVG.
 */
export function renderRoomTopDownSvg(
  room: VisualRoomAuditData,
  opts?: { widthAttr?: string; heightAttr?: string }
): string {
  const benches = room.benches;
  const cols = resolveRoomColumns({
    tables_count: Math.max(1, benches.length),
    columns_count: room.columnsCount,
  });
  const maxBenchRow = benches.reduce((m, b) => Math.max(m, b.row + 1), 1);
  const rows = Math.max(
    1,
    Math.ceil(benches.length / cols),
    room.rowsCount ? Math.floor(room.rowsCount) : 1,
    maxBenchRow
  );
  const seatsPerBench = Math.max(1, room.seatsPerTable || 2);

  const seatW = seatsPerBench === 1 ? 110 : seatsPerBench === 2 ? 96 : 74;
  const benchW = seatW * seatsPerBench;
  const benchH = 56;
  const aisleX = 28;
  const rowGapY = 18;
  const padLeft = 38;
  const padRight = 28;
  const frontZoneH = 78;
  const padBottom = 22;

  const svgW = padLeft + padRight + cols * benchW + (cols - 1) * aisleX;
  const svgH = frontZoneH + rows * benchH + (rows - 1) * rowGapY + padBottom;

  const parts: string[] = [];

  // Room outer walls
  parts.push(
    `<rect x="6" y="6" width="${svgW - 12}" height="${svgH - 12}" rx="8" fill="#FFFFFF" stroke="#1E293B" stroke-width="2.5" />`
  );

  // Whiteboard & Invigilator Podium at top center
  const boardW = Math.min(280, svgW * 0.48);
  const boardX = (svgW - boardW) / 2;
  parts.push(
    `<rect x="${boardX}" y="12" width="${boardW}" height="14" rx="2" fill="#F1F5F9" stroke="#3B49DF" stroke-width="1.4" />`,
    `<text x="${svgW / 2}" y="19" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="700" fill="#1E293B">▲ WHITEBOARD ▲</text>`,
    `<rect x="${svgW / 2 - 68}" y="31" width="136" height="22" rx="4" fill="#FEF08A" stroke="#CA8A04" stroke-width="1.4" />`,
    `<text x="${svgW / 2}" y="42" text-anchor="middle" dominant-baseline="central" font-size="8.5" font-weight="700" fill="#713F12">INVIGILATOR DESK</text>`
  );

  // Door indicator
  const doorPos = room.doorPosition || "front_left";
  const doorX = doorPos.includes("left") ? 14 : svgW - 62;
  const doorY = doorPos.startsWith("front") ? 18 : svgH - 32;
  parts.push(
    `<rect x="${doorX}" y="${doorY}" width="48" height="16" rx="3" fill="#FEF3C7" stroke="#D97706" stroke-width="1.1" stroke-dasharray="3 2" />`,
    `<text x="${doorX + 24}" y="${doorY + 8}" text-anchor="middle" dominant-baseline="central" font-size="7.5" font-weight="700" fill="#92400E">DOOR</text>`
  );

  // Column labels
  for (let c = 0; c < cols; c++) {
    const cx = padLeft + c * (benchW + aisleX) + benchW / 2;
    parts.push(
      `<text x="${cx}" y="${frontZoneH - 8}" text-anchor="middle" font-size="8" font-weight="700" fill="#64748B">COLUMN ${c + 1}</text>`
    );
  }

  // Row labels along left margin
  for (let r = 0; r < rows; r++) {
    const ry = frontZoneH + r * (benchH + rowGapY) + benchH / 2;
    parts.push(
      `<text x="21" y="${ry}" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" fill="#64748B">R${r + 1}</text>`
    );
  }

  // Benches
  for (const bench of benches) {
    const bx = padLeft + bench.col * (benchW + aisleX);
    const by = frontZoneH + bench.row * (benchH + rowGapY);

    // Outer bench frame
    parts.push(
      `<rect x="${bx}" y="${by}" width="${benchW}" height="${benchH}" rx="5" fill="#F8FAFC" stroke="#334155" stroke-width="1.4" />`
    );

    // Bench number pill top-left overlapping frame
    parts.push(
      `<rect x="${bx + 6}" y="${by - 7}" width="38" height="13" rx="3" fill="#1E293B" />`,
      `<text x="${bx + 25}" y="${by - 0.5}" text-anchor="middle" dominant-baseline="central" font-size="7.5" font-weight="700" fill="#FFFFFF">B-${String(bench.benchNo).padStart(2, "0")}</text>`
    );

    for (let s = 0; s < seatsPerBench; s++) {
      const occ = bench.seats[s] || null;
      const sx = bx + s * seatW;
      const pal = occ ? getClassPalette(occ.colorIndex) : null;

      parts.push(
        `<rect x="${sx + 2}" y="${by + 6}" width="${seatW - 4}" height="${benchH - 9}" rx="3" fill="${pal ? pal.fill : "#FFFFFF"}" stroke="${pal ? pal.stroke : "#CBD5E1"}" stroke-width="1" />`
      );

      if (occ && pal) {
        const clsTag = truncateText(compactClassLabel(occ.className, occ.sectionName), 14);
        const rollStr = `Roll: ${truncateText(occ.roll, 8)}`;
        const nameStr = truncateText(occ.name, 18);
        const cx = sx + seatW / 2;

        parts.push(
          `<text x="${cx}" y="${by + 16}" text-anchor="middle" dominant-baseline="central" font-size="8" font-weight="700" fill="${pal.accent}" data-emphasis="true">${escapeHtml(pal.marker)} ${escapeHtml(clsTag)}</text>`,
          `<text x="${cx}" y="${by + 30}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#111827" class="pd-seat-roll" data-emphasis="true">${escapeHtml(rollStr)}</text>`,
          `<text x="${cx}" y="${by + 44}" text-anchor="middle" dominant-baseline="central" font-size="7.5" fill="#475569">${escapeHtml(nameStr)}</text>`,
          `<rect x="${sx + seatW - 14}" y="${by + 9}" width="8" height="8" rx="1.5" fill="#FFFFFF" stroke="#64748B" stroke-width="0.9" />`
        );
      } else {
        parts.push(
          `<text x="${sx + seatW / 2}" y="${by + benchH / 2 + 2}" text-anchor="middle" dominant-baseline="central" font-size="8" fill="#94A3B8">Empty Seat</text>`
        );
      }
    }
  }

  const widthAttr = opts?.widthAttr || "100%";
  const heightAttrSnippet =
    opts?.heightAttr && opts.heightAttr !== "auto"
      ? ` height="${opts.heightAttr}"`
      : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${widthAttr}"${heightAttrSnippet} style="display:block;max-width:100%;height:auto;font-family:var(--p-font-sans, 'Google Sans', system-ui, sans-serif);">
    ${parts.join("\n")}
  </svg>`;
}

/**
 * Generates the complete printable HTML for STUDENT SEAT AUDIT
 * featuring 3D Isometric or 2D Architectural floor plan + optional Page-2 Sign-Off Roster.
 */
export function generateVisualSeatAuditHtml(
  roomsData: VisualRoomAuditData[],
  schoolInfo: SchoolInfo | null,
  options: VisualSeatAuditOptions
): string {
  const { examName, examId, shiftLabel, academicYear, viewMode, includeSignatureRoster } = options;
  const yearStr = String(
    academicYear || schoolInfo?.current_academic_year || new Date().getFullYear()
  ).trim();
  const examSubtitle =
    yearStr && !examName.includes(yearStr) ? `${examName} — ${yearStr}` : examName;

  const pagesHtml = roomsData
    .map((room, roomIdx, arr) => {
      const hasRosterAfter = includeSignatureRoster;
      const isLastRoom = roomIdx === arr.length - 1;
      const svgMarkup =
        viewMode === "isometric3d"
          ? renderRoomIsometricSvg(room)
          : renderRoomTopDownSvg(room);

      const headerHtml = renderCompactHeader(schoolInfo);
      const titleHtml = renderDocTitle("STUDENT SEAT AUDIT", undefined, { hideAccent: true });

      const legendClasses = room.legend
        .map((item) => {
          const sec = item.sectionName.replace(/^Section\s+/i, "").trim();
          return sec ? `${item.className} (${sec})` : item.className;
        })
        .filter(Boolean);

      const fallbackClasses: string[] = [];
      if (legendClasses.length === 0) {
        const seen = new Set<string>();
        for (const bench of room.benches) {
          for (const occ of bench.seats) {
            if (!occ) continue;
            const sec = occ.sectionName.replace(/^Section\s+/i, "").trim();
            const label = sec ? `${occ.className} (${sec})` : occ.className;
            if (label && !seen.has(label)) {
              seen.add(label);
              fallbackClasses.push(label);
            }
          }
        }
      }

      const classText =
        legendClasses.length > 0
          ? legendClasses.join(", ")
          : fallbackClasses.length > 0
            ? fallbackClasses.join(", ")
            : "—";

      const mapPage = `
        <div class="pd-page pd-seat-audit-page" style="page-break-after: ${!isLastRoom || hasRosterAfter ? "always" : "auto"}; break-after: ${!isLastRoom || hasRosterAfter ? "page" : "auto"};">
          ${headerHtml}
          ${titleHtml}

          <div class="pd-meta-row" style="margin-bottom: 6px;">
            <div><strong>HALL NO.:</strong> ${escapeHtml(room.roomName)}</div>
            <div><strong>EXAMINATION:</strong> ${escapeHtml(examSubtitle)}</div>
            <div><strong>CLASS:</strong> ${escapeHtml(classText)}</div>
            <div><strong>SHIFT:</strong> ${escapeHtml(shiftLabel)}</div>
          </div>

          <div class="pd-seat-map-frame" style="border:0.75pt solid var(--p-hair);border-radius:6px;padding:6px;background:#FFFFFF;">
            ${svgMarkup}
          </div>
        </div>
      `;

      if (!includeSignatureRoster) {
        return mapPage;
      }

      const sigHtml = renderSignatureBlocks([
        { title: "Room Invigilator" },
        { title: "Hall Controller" },
      ]);
      const footerHtml = renderDocFooter({
        docNo: `AUDIT-${room.roomName.toUpperCase().replace(/\s+/g, "-")}-${examId.substring(0, 6).toUpperCase()}`,
        timestamp: new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Dhaka" }),
        website: schoolInfo?.website || undefined,
      });

      // Optional Page-2 Companion Candidate Sign-Off Roster
      const rosterRows: string[] = [];
      for (const bench of room.benches) {
        for (const occ of bench.seats) {
          if (!occ) continue;
          rosterRows.push(`
            <tr>
              <td style="text-align:center;" data-emphasis="true">B-${String(bench.benchNo).padStart(2, "0")} (${escapeHtml(occ.positionLabel)})</td>
              <td style="text-align:center;" class="pd-num" data-emphasis="true">${escapeHtml(occ.roll)}</td>
              <td data-emphasis="true">${escapeHtml(occ.name)}</td>
              <td style="text-align:center;">${escapeHtml(occ.className)} (${escapeHtml(occ.sectionName.replace(/^Section\s+/i, ""))})</td>
              <td style="border-bottom:0.85pt dashed var(--p-table-border, var(--p-hair));"></td>
              <td style="border-bottom:0.85pt dashed var(--p-table-border, var(--p-hair));"></td>
            </tr>
          `);
        }
      }

      const rosterPage = `
        <div class="pd-page pd-seat-roster-page" style="page-break-after: ${!isLastRoom ? "always" : "auto"}; break-after: ${!isLastRoom ? "page" : "auto"};">
          ${headerHtml}
          ${renderDocTitle("CANDIDATE ATTENDANCE & SIGNATURE ROSTER")}

          <div class="pd-meta-row">
            <div><strong>HALL NO.:</strong> ${escapeHtml(room.roomName)}</div>
            <div><strong>EXAMINATION:</strong> ${escapeHtml(examSubtitle)}</div>
            <div><strong>CLASS:</strong> ${escapeHtml(classText)}</div>
            <div><strong>SHIFT:</strong> ${escapeHtml(shiftLabel)}</div>
          </div>

          <table class="pd-table pd-seat-roster-table" style="margin-bottom: 6px;">
            <thead>
              <tr>
                <th style="width:16%;text-align:center;">Bench &amp; Seat</th>
                <th style="width:10%;text-align:center;">Roll</th>
                <th style="width:30%;">Candidate Name</th>
                <th style="width:18%;text-align:center;">Class &amp; Section</th>
                <th style="width:13%;text-align:center;">Candidate Sign</th>
                <th style="width:13%;text-align:center;">Invigilator Check</th>
              </tr>
            </thead>
            <tbody>
              ${rosterRows.join("")}
            </tbody>
          </table>

          ${sigHtml}
          ${footerHtml}
        </div>
      `;

      return `${mapPage}\n${rosterPage}`;
    })
    .join("");

  return wrapInPrintHtml({
    title: `Student Seat Audit - ${examName}`,
    orientation: "landscape",
    theme: "minimal",
    minimalVariant: "landscape",
    school: schoolInfo,
    body: pagesHtml,
    extraCss: `
      @page {
        @bottom-right {
          content: none;
        }
      }
      .pd-title-wrap {
        margin-bottom: 2.5mm;
      }
      .pd-seat-audit-page .pd-seat-map-frame svg {
        max-height: 145mm;
        width: 100%;
      }
      .pd-seat-roster-page .pd-seat-roster-table th {
        padding: 1.2mm 2mm !important;
        font-size: 8pt !important;
      }
      .pd-seat-roster-page .pd-seat-roster-table td {
        padding: 1mm 2mm !important;
        font-size: 8.5pt !important;
        line-height: 1.28 !important;
      }
      .pd-seat-roster-page .pd-signatures {
        margin-top: 3mm !important;
      }
      .pd-seat-roster-page .pd-sig-space {
        height: 10mm !important;
      }
      .pd-seat-roster-page .pd-footer {
        margin-top: 2.5mm !important;
      }
      .pd-seat-roll {
        font-variant-numeric: tabular-nums;
      }
      svg [data-emphasis="true"],
      svg .pd-seat-roll {
        font-weight: 660 !important;
      }
    `,
  });
}
