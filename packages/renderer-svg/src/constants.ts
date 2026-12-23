// src/constants.ts - section 4 constants and the fixed theme (5.4). PROVISIONAL and UNMEASURED; changing one is igr-svg/2.

export const SVG_FORMAT = "igr-svg/1";
/** The derivation beside igr-svg/1 for the model of an EnrichedRenderModel under the option `igdm` (design 43 section 4, OD-32 (a)). DRAFT. */
export const SVG_IGDM_FORMAT = "igr-svg-igdm/1";

export const DEFAULT_SVG_LIMITS = Object.freeze({ maxSvgBytes: 67_108_864, maxDrawnLabelUnits: 1_048_576 } as const);
export const DEFAULT_READ_LIMITS = Object.freeze({ maxBytes: 67_108_864, maxLineUnits: 16_777_216, maxIdHexDigits: 4_194_304 } as const);

export const NODE_R = 10;
export const RING_SEL = 14;
export const RING_FOC = 18;
export const TRIM = 12;
export const DEGENERATE = 24;
export const LABEL_DY = 24;
export const ELABEL_DY = 4;
export const PAR_STEP = 16;
export const LOOP_END = 7;
export const PICK_W = 10;

/** The 19 lines of the fixed theme (5.4), nothing graph-derived. */
export const THEME_LINES: readonly string[] = Object.freeze([
  ".igr-svg{font:12px sans-serif}",
  ".igr-shape{stroke:#fff;stroke-width:2}",
  ".igr-k0 .igr-shape{fill:#2a78d6}",
  ".igr-k1 .igr-shape{fill:#eb6834}",
  ".igr-k2 .igr-shape{fill:#1baf7a}",
  ".igr-k3 .igr-shape{fill:#eda100}",
  ".igr-k4 .igr-shape{fill:#e87ba4}",
  ".igr-k5 .igr-shape{fill:#008300}",
  ".igr-k6 .igr-shape{fill:#4a3aa7}",
  ".igr-k7 .igr-shape{fill:#e34948}",
  ".igr-kx .igr-shape{fill:#7a7975}",
  ".igr-line{fill:none;stroke:currentColor;stroke-opacity:.6;stroke-width:2}",
  ".igr-pick{fill:none;stroke:transparent;stroke-width:10;pointer-events:stroke}",
  ".igr-arrow{fill:currentColor;fill-opacity:.6}",
  ".igr-ring-sel{fill:none;stroke:currentColor;stroke-width:3}",
  ".igr-ring-foc{fill:none;stroke:currentColor;stroke-width:2;stroke-dasharray:4 3}",
  ".igr-halo-sel{fill:none;stroke:currentColor;stroke-width:6;stroke-opacity:.35}",
  ".igr-halo-foc{fill:none;stroke:currentColor;stroke-width:10;stroke-opacity:.25;stroke-dasharray:6 4}",
  ".igr-label,.igr-elabel{fill:currentColor;unicode-bidi:isolate;pointer-events:none}",
]);

// ---- igr-svg-igdm/1 (design 43 sections 5.4-5.6; PROVISIONAL and UNMEASURED, OD-39; changing one is igr-svg-igdm/2) ------------------------
export const RING_HINT = 22;
export const BADGE_DX = 18;
export const BADGE_DY = -18;

/** The 15 theme lines CSSIGDM of design 43 section 5.4, written after the 19 lines above in an igr-svg-igdm/1 document; nothing graph-derived. */
export const THEME_IGDM_LINES: readonly string[] = Object.freeze([
  ".igr-hull{fill:currentColor;stroke:currentColor;stroke-width:56;stroke-linejoin:round;stroke-linecap:round;opacity:.08;pointer-events:none}",
  ".igr-ring-hint{fill:none;stroke:currentColor;stroke-width:2}",
  ".igr-role-active .igr-shape,.igr-role-active .igr-line,.igr-ringrole-active{stroke:#0b63c5;stroke-width:3}",
  ".igr-role-inactive .igr-shape,.igr-role-inactive .igr-line,.igr-ringrole-inactive{stroke:#7a7975;stroke-width:3;stroke-dasharray:1 3}",
  ".igr-role-selected .igr-shape,.igr-role-selected .igr-line,.igr-ringrole-selected{stroke:#4a3aa7;stroke-width:3;stroke-dasharray:8 3}",
  ".igr-role-warning .igr-shape,.igr-role-warning .igr-line,.igr-ringrole-warning{stroke:#b86e00;stroke-width:3;stroke-dasharray:5 2 1 2}",
  ".igr-role-negative .igr-shape,.igr-role-negative .igr-line,.igr-ringrole-negative{stroke:#d62b2b;stroke-width:3;stroke-dasharray:3 3}",
  ".igr-role-positive .igr-shape,.igr-role-positive .igr-line,.igr-ringrole-positive{stroke:#138a4f;stroke-width:3;stroke-dasharray:6 2 2 2 2 2}",
  ".igr-role-info .igr-shape,.igr-role-info .igr-line,.igr-ringrole-info{stroke:#1f7fa8;stroke-width:3;stroke-dasharray:1 1}",
  ".igr-role-emphasis-high .igr-shape,.igr-role-emphasis-high .igr-line,.igr-ringrole-emphasis-high{stroke:currentColor;stroke-width:4;stroke-dasharray:12 3}",
  ".igr-role-emphasis-low .igr-shape,.igr-role-emphasis-low .igr-line,.igr-ringrole-emphasis-low{stroke:currentColor;stroke-width:1;stroke-dasharray:2 4}",
  ".igr-emph-low .igr-shape,.igr-emph-low .igr-line,.igr-emph-low .igr-label,.igr-emph-low .igr-elabel,.igr-emph-low .igr-badge,.igr-emph-low .igr-ring-hint{opacity:.55}",
  ".igr-emph-medium .igr-label,.igr-emph-medium .igr-elabel{font-weight:bold}",
  ".igr-emph-high .igr-label,.igr-emph-high .igr-elabel{font-weight:bold;text-decoration:underline}",
  ".igr-badge{font-size:10px;font-weight:bold;fill:currentColor;unicode-bidi:isolate;pointer-events:none}",
]);

/** The closed token tables of design 43 section 5.5: nine non-neutral roles (class igr-role-R), ten ring roles, three emphasis values. */
export const ROLE9: readonly string[] = Object.freeze(["active", "inactive", "selected", "warning", "negative", "positive", "info", "emphasis-high", "emphasis-low"]);
export const ROLE10: readonly string[] = Object.freeze(["neutral", ...ROLE9]);
export const EMPH3: readonly string[] = Object.freeze(["low", "medium", "high"]);

export const XML_DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>';
