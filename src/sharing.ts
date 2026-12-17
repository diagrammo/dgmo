import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from 'lz-string';

const DEFAULT_BASE_URL = 'https://online.diagrammo.app';
const COMPRESSED_SIZE_LIMIT = 8192; // 8 KB

/**
 * Compact view state schema (ADR-6).
 * All fields optional. Only non-default values are encoded.
 * `tag: null` means "user chose none"; absent `tag` means "use DSL default" (ADR-5).
 */
export interface CompactViewState {
  tag?: string | null; // active tag override (null = "none")
  /**
   * Collapsed sections, by line number. For a sequence (divider lines) it is
   * the WHOLE set when present and replaces the source's `collapsed` markers,
   * so a link can carry a section the reader opened (`[]` = every section
   * open) (#2959); absent, the source decides. RACI phases and comparison
   * groups ride the same key with their own rule.
   */
  cs?: number[];
  /**
   * Folded sequence blocks (`if` / `loop` / `parallel` …) and `if` branches.
   * A whole block is its line; a folded `else` / `else if` branch is the line
   * of its label; the `if` arm, which has no label line, is the NEGATIVE of
   * its block's line (#2960). Like `cs`, the whole set when present: it
   * carries a block or branch the reader opened that the source folds (#2959).
   * When every branch that holds a message is in the set, the block draws as
   * folded whole.
   */
  cb?: number[];
  /**
   * Picked `if` branches of a sequence (#2961), one key per block as `cb`
   * keys a branch: an `else` / `else if` label's line, the `if` arm the
   * negative of its block's line. The picked branch stays open under a filled
   * target; the block's other branches fold to faded strips. Has no source
   * form, so it rides the link alone.
   */
  pb?: number[];
  /**
   * Branches of a picked block the reader opened from their faded strip
   * (#2961): the pick stays on the others. Same keys as `pb`.
   */
  po?: number[];
  /**
   * The named view a sequence opens on (#2966): the `view` block's name.
   * The reader's own state rides beside it; a name no block carries draws
   * the diagram as written.
   */
  vw?: string;
  cg?: string[]; // collapsed groups/nodes (IDs or names)
  /**
   * Sequence step-through (#2970): the SOURCE LINE of the last step shown,
   * never a count, so the link still lands on the same message when a tag is
   * hidden; `0` is step 0. Present, the reader lands in step-through there; a
   * line that is no longer a step falls back to the nearest one above it.
   */
  st?: number;
  swim?: string | null; // swimlane tag group
  cl?: string[]; // collapsed lanes
  cc?: string[]; // collapsed columns (kanban)
  rm?: string; // render mode override
  htv?: Record<string, string[]>; // hidden tag values
  ha?: string[]; // hidden attributes
  sem?: boolean; // semantic colors (ER)
  c4l?: string; // C4 level
  c4s?: string; // C4 system
  c4c?: string; // C4 container
  rps?: number; // RPS multiplier (infra)
  spd?: number; // playback speed (infra)
  io?: Record<string, number>; // instance overrides (infra)
  hd?: boolean; // hide descriptions (mindmap)
  cbd?: boolean; // color by depth (mindmap)
  rq?: string; // radar quadrant focus (tech-radar position)
  an?: boolean; // analysis layer on (PERT: tornado + S-curve)
  fl?: boolean; // field-labels reference card included (PERT)
}

export interface DecodedDiagramUrl {
  dsl: string;
  viewState: CompactViewState;
  palette?: string;
  theme?: 'light' | 'dark';
  filename?: string;
}

export interface EncodeDiagramUrlOptions {
  baseUrl?: string;
  viewState?: CompactViewState;
  palette?: string;
  theme?: 'light' | 'dark';
  filename?: string;
  /**
   * Where this link was generated, carried through to the editor (#718).
   *
   * The only value in use is `embed`, written by the toolbar link an embedded
   * diagram renders. It exists because that last hop is otherwise unmeasurable:
   * the anchor carries `rel="noopener noreferrer"`, so the editor sees no
   * referrer, and every other `?dgmo=` arrival — a pasted snapshot link, a
   * shared file — is byte-identical without it.
   *
   * 🔴 It is a LABEL on a link, not a fact about a person. Nothing about who
   * followed it is recorded; the editor counts arrivals carrying this and
   * nothing else. And like every part of this URL it can be pasted onward, so
   * a second reader opening the same link counts too — which is still the embed
   * link being followed, one hop later, and is the honest reading of the number.
   */
  via?: 'embed';
}

export type EncodeDiagramUrlResult =
  | { url: string; error?: undefined }
  | {
      url?: undefined;
      error: 'too-large';
      compressedSize: number;
      limit: number;
    };

/**
 * Encode a CompactViewState to a compressed string for URL embedding.
 * Returns empty string if state has no keys (ADR-4).
 */
export function encodeViewState(state: CompactViewState): string {
  const keys = Object.keys(state);
  if (keys.length === 0) return '';
  return compressToEncodedURIComponent(JSON.stringify(state));
}

/**
 * Decode a compressed view state string back to CompactViewState.
 * Returns empty object on failure (no crash).
 */
export function decodeViewState(encoded: string): CompactViewState {
  if (!encoded) return {};
  try {
    const json = decompressFromEncodedURIComponent(encoded);
    if (!json) return {};
    const parsed = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
      return {};
    return parsed as CompactViewState;
  } catch {
    return {};
  }
}

/**
 * Compress a DGMO DSL string into a shareable URL.
 * Returns `{ url }` on success, or `{ error: 'too-large', compressedSize, limit }` if the
 * compressed payload exceeds the 8 KB limit.
 */
export function encodeDiagramUrl(
  dsl: string,
  options?: EncodeDiagramUrlOptions
): EncodeDiagramUrlResult {
  const baseUrl = options?.baseUrl ?? DEFAULT_BASE_URL;
  const compressed = compressToEncodedURIComponent(dsl);
  const byteSize = new TextEncoder().encode(compressed).byteLength;

  if (byteSize > COMPRESSED_SIZE_LIMIT) {
    return {
      error: 'too-large',
      compressedSize: byteSize,
      limit: COMPRESSED_SIZE_LIMIT,
    };
  }

  let hash = `dgmo=${compressed}`;

  // View state as single compressed blob (ADR-1)
  if (options?.viewState) {
    const vsEncoded = encodeViewState(options.viewState);
    if (vsEncoded) {
      hash += `&vs=${vsEncoded}`;
    }
  }

  // Palette and theme are app-level, kept as separate params
  if (options?.palette && options.palette !== 'nord') {
    hash += `&pal=${encodeURIComponent(options.palette)}`;
  }

  if (options?.theme && options.theme !== 'dark') {
    hash += `&th=${encodeURIComponent(options.theme)}`;
  }

  if (options?.filename) {
    hash += `&fn=${encodeURIComponent(options.filename)}`;
  }

  // Last, so it never sits between the payload and the params that decode it.
  if (options?.via) {
    hash += `&via=${encodeURIComponent(options.via)}`;
  }

  // Fragment only, never the query string (diagrammo/diagrammo#2363). A
  // browser sends the query to the server and keeps the fragment to itself, so
  // a `?dgmo=` copy uploaded the whole diagram to online.diagrammo.app on
  // every open — while the terms, /ai/ and the MCP `share_diagram` tool all
  // promise that nothing is uploaded. The editor reads the fragment first and
  // still accepts the query, so links made before this keep opening.
  return { url: `${baseUrl}#${hash}` };
}

/**
 * Decode a DGMO DSL string and view state from a URL query string or hash.
 * Accepts any of:
 *   - `#dgmo=<payload>&vs=<state>` (what `encodeDiagramUrl` writes)
 *   - `?dgmo=<payload>&vs=<state>` (links made before #2363)
 *   - `dgmo=<payload>`
 *   - `<bare payload>`
 *
 * Returns `{ dsl, viewState }`. The DSL is empty string on invalid input.
 */
export function decodeDiagramUrl(hash: string): DecodedDiagramUrl {
  const empty: DecodedDiagramUrl = { dsl: '', viewState: {} };
  let filename: string | undefined;
  let palette: string | undefined;
  let theme: 'light' | 'dark' | undefined;
  if (!hash) return empty;

  let raw = hash;

  // Strip leading '#' or '?'
  if (raw.startsWith('#') || raw.startsWith('?')) {
    raw = raw.slice(1);
  }

  // Split on '&' to separate dgmo payload from extra params.
  // lz-string's compressToEncodedURIComponent alphabet (A-Za-z0-9+-$) never
  // produces '&', so this split is safe.
  const parts = raw.split('&');
  // In-bounds: split() always returns at least one element.
  let payload = parts[0]!;

  // Parse extra params
  let viewState: CompactViewState = {};
  for (let i = 1; i < parts.length; i++) {
    // In-bounds by loop guard (i < parts.length).
    const part = parts[i]!;
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq);
    const val = part.slice(eq + 1);
    if (key === 'vs' && val) {
      viewState = decodeViewState(val);
    }
    if (key === 'pal' && val) palette = decodeURIComponent(val);
    if (key === 'th') {
      const decoded = decodeURIComponent(val);
      if (decoded === 'light' || decoded === 'dark') theme = decoded;
    }
    if (key === 'fn' && val) filename = decodeURIComponent(val);
  }

  // Strip 'dgmo=' prefix
  if (payload.startsWith('dgmo=')) {
    payload = payload.slice(5);
  }

  const extras = {
    ...(palette !== undefined && { palette }),
    ...(theme !== undefined && { theme }),
    ...(filename !== undefined && { filename }),
  };

  if (!payload) return { dsl: '', viewState, ...extras };

  try {
    const result = decompressFromEncodedURIComponent(payload);
    return { dsl: result ?? '', viewState, ...extras };
  } catch {
    return { dsl: '', viewState, ...extras };
  }
}
