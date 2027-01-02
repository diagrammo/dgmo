/* eslint-disable no-console */
import { applyHighlightOverride } from './utils/emphasis';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  globSync,
  lstatSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { homedir, platform } from 'node:os';
import { resolve, join, dirname, basename, extname } from 'node:path';
import { render } from './render';
import {
  parseDgmo,
  getAllChartTypes,
  CHART_TYPE_DESCRIPTIONS,
} from './dgmo-router';
import { parseDgmoChartType } from './dgmo-router';
import {
  isBetaChartType,
  withoutInternalChartTypes,
} from './utils/offered-types';
import { formatDgmoError, type DgmoError } from './diagnostics';
import { renderErrorCard } from './error-card';
import { validateDiagram } from './validate-diagram';
import { listDiagnosticCodes } from './diagnostics-registry';
import { getPalette, getAvailablePalettes } from './palettes';
import { choosePalette, extractPaletteDirective } from './palettes/directive';
import { setPinnedNow } from './utils/now';
import { svgToPng, outlineText, DEFAULT_PNG_SCALE } from './svg-to-png';
import { svgToPdf } from './svg-to-pdf';
import { embedFonts, bundledFaces } from './svg-embed-font';
import { encodeDiagramUrl } from './sharing';
import { resolveOrgImports } from './org/resolver';
import { containedReader } from './cli-contained-read';
import { renderBanner } from './cli-banner';
import { parseSize, parseDpi, loadThemeFile } from './cli-flags';
import { skillsInstallNote } from './cli-install-notes';
import { cwdHoldsHome, symlinkOutside } from './cli-install-guard';
import {
  COPILOT_MCP_ENTRY,
  MCP_LAUNCH,
  withDgmoMcpServer,
} from './cli-mcp-config';
import { owningPackageManager, linuxClipboardCommand } from './cli-host';
import { runCloudCommand } from './cli-cloud';
import {
  OPENCODE_MCP_ENTRY,
  opencodeConfigDir,
  opencodeConfigFile,
  opencodeMajor,
  opencodeShape,
  readJsonc,
  withOpencodeDgmoServer,
} from './cli-opencode-config';
import { installCodexPlugin } from './cli-codex-plugin';
import {
  codexPluginEnabled,
  legacyCodexSkillDir,
  SHARED_SKILL_NAME,
  sharedSkillPath,
} from './cli-shared-skill';
import { searchMapLocations } from './map/completion';
import { loadMapData } from './map/load-data';
import { regionNamed } from './map/resolver';

// Derived from the palette registry so new palettes are auto-included.
const PALETTES = getAvailablePalettes().map((p) => p.id);

const THEMES = ['light', 'dark', 'transparent'] as const;

// The Claude Code skill (~/.claude/commands/dgmo.md) and the Codex skill
// (SKILL.md — gen-ai-core covered, with a gate-enforced COMPLETE chart-type
// index) are SHIPPED in this package via the "files" allowlist and are the
// single source of truth. The installers below read those files rather than
// carrying inline copies, so the chart-type list and syntax can never drift
// from the maintained originals (the stale inline table was the root cause of
// agents wrongly reporting that a chart type "does not exist").
const PKG_ROOT = resolve(__dirname, '..');

function readPackagedFile(...parts: string[]): string {
  const p = join(PKG_ROOT, ...parts);
  try {
    return readFileSync(p, 'utf-8');
  } catch {
    console.error(`Could not read packaged file: ${p}`);
    console.error(
      'Your @diagrammo/dgmo install may be incomplete — try reinstalling it.'
    );
    process.exit(1);
  }
}

// Claude Code skill source. Carries NO static chart-type table — it directs the
// agent to query list_chart_types (MCP) / dgmo types (CLI) for the
// authoritative, complete list.
const readClaudeSkill = (): string =>
  readPackagedFile('.claude', 'commands', 'dgmo.md');

// Codex skill source. Already includes the dgmo-diagramming frontmatter and the
// gen-ai-core 45-type index.
const readCodexSkill = (): string => readPackagedFile('SKILL.md');

// Sibling Claude Code slash-command files shipped alongside dgmo.md
// (dgmo-diagram-this, dgmo-document-project, ...). dgmo.md
// is single-sourced via readClaudeSkill(); these are copied verbatim. Returns
// the *.md basenames in .claude/commands, dgmo.md excluded.
const listPackagedCommands = (): string[] => {
  try {
    return readdirSync(join(PKG_ROOT, '.claude', 'commands'))
      .filter((f) => f.endsWith('.md') && f !== 'dgmo.md')
      .sort();
  } catch {
    return [];
  }
};

const CODEX_AGENTS_NOTE_MARKER = '<!-- dgmo-integration -->';
const CODEX_AGENTS_NOTE = `${CODEX_AGENTS_NOTE_MARKER}
## Diagrams

For architecture diagrams, sequence diagrams, flowcharts, and charts, use the \`dgmo-diagramming\` skill and the configured \`dgmo\` MCP tools (\`open_in_app\`, \`share_diagram\`, \`render_diagram\`, etc.).
`;

function printHelp(): void {
  console.log(renderBanner());
  console.log(`Usage: dgmo <input> [options]          Render a .dgmo file to PNG (default) or SVG
       dgmo <file...> [options]         Render several files; a quoted glob
                                        ('docs/**/*.dgmo') is expanded by dgmo
       cat input.dgmo | dgmo [options]  Render from stdin

Commands:
  dgmo share <input>       Print a Snapshot link (a frozen copy) and copy it to the clipboard
  dgmo validate <file...>  Check diagrams without rendering; exit codes as below.
                           Reads stdin with no file. --json for a report
                           that gives each diagnostic's code
  dgmo types               List all supported chart types
  dgmo diagnostics         List every error/warning code (add --json for full catalog)
  dgmo install [target]    Set up AI assistants (auto-detects all if no target).
                           Targets: claude-code, codex, claude-desktop,
                           cursor, windsurf, copilot, gemini,
                           antigravity, opencode, agents.
                           --scope user|project
  dgmo mcp                 Run the MCP server (invoked by AI client configs)
  dgmo map-search <query>  Find the map place token (city or IATA code)
  dgmo put <file> --space <id> [--folder <path>] [--title <title>]
                           Write a diagram to a Cloud space (updates the
                           folder's diagram of that title, else creates it;
                           folders missing from --folder are created)
  dgmo get --space <id> [--folder <path>] --title <title> | --id <id>
                           Print a diagram's source from a Cloud space
  dgmo ls --space <id>     List the diagrams in a Cloud space
                           put, get and ls read the space API key from
                           DGMO_API_KEY, and take --json

Render options:
  -o <file>            Output file (default: <input>.png in cwd)
                       Format inferred from extension: .svg → SVG,
                       .pdf → PDF (one page, the canvas size), else PNG
                       With stdin and no -o, PNG is written to stdout
                       With several files: a directory (created if missing);
                       each file is written there as <basename>.<ext>.
                       Without -o, each is written beside its input
  --format <fmt>       svg, png or pdf, where -o names no extension, and for
                       several files (default: png)
  --theme <theme>      Theme: ${THEMES.join(', ')} (default: light)
  --palette <name>     Palette: ${PALETTES.join(', ')} — beats the file's own palette line (default: the file's, else slate)
  --highlight <names>  Story view for this export: replaces the file's own
                       highlight line (comma-separate several names);
                       --highlight none clears it
  --theme-file <path>  Use a theme JSON file's colours (the app's theme-file
                       format). Beats the file's own palette line; not
                       with --palette
  --width <size>       Canvas width: 1200, 1200px, 89mm or 3.5in. mm and in
                       become pixels at --dpi. Chart types that size themselves from
                       their content treat it as a maximum and warn if their
                       content does not fit
  --height <size>      Canvas height, same units as --width. With --width too, chart types that lay
                       out onto the canvas (data charts, pie, radar, venn, …)
                       come back exactly that size; types that size
                       themselves from their content ignore it and warn
  --dpi <n>            Pixels per inch for mm and in sizes (default: 96).
                       89mm at --dpi 300 is a 1051 px canvas; --scale then
                       multiplies that into the PNG or PDF image
  --scale <n>          PNG pixels per canvas pixel (default: ${DEFAULT_PNG_SCALE}). A
                       1200x800 diagram at --scale 3 is a 3600x2400 PNG.
                       In a PDF it sets the image's resolution, not the
                       page size. PNG and PDF only; SVG has no pixel size
  --outline-text       SVG only: draw every label as filled paths instead of
                       text, for print and vector editors. The file then needs
                       no font; its text can no longer be selected or edited
  --now <instant>      Pin "now" to a fixed date-time for chart types that
                       draw the current instant (clock, countdown), so their
                       output is reproducible. Any Date-parseable string,
                       e.g. 2026-01-15T09:00:00Z
  --json               Output structured JSON to stdout. With several files:
                       an array of {input, output, exit, diagnostics}
  --help               Show this help
  --version            Show version

Exit codes (render and validate):
  0  rendered with no diagnostics
  1  an error: the image written is the error card, or nothing was written
  2  rendered, but with warnings (printed as ⚠ on stderr, and listed under
     "warnings" with --json). CI that must catch typos fails on any non-zero
  With several files every file is attempted and the exit is the worst one:
  1 if any failed, else 2 if any warned, else 0. Two files that would write
  the same output are refused before anything renders`);
}

function printVersion(): void {
  const pkg = JSON.parse(
    readFileSync(resolve(__dirname, '..', 'package.json'), 'utf-8')
  ) as { version: string };
  console.log(pkg.version);
}

type OutputFormat = 'svg' | 'png' | 'pdf';
const FORMATS: readonly OutputFormat[] = ['svg', 'png', 'pdf'];

function parseArgs(argv: string[]): {
  /** The first input; the whole render when there is only one (today's path). */
  input: string | undefined;
  /** Every positional, in order — several, or a glob, render as a batch (#3273). */
  inputs: string[];
  output: string | undefined;
  /** `--format`: the output format when `-o` does not name one by its extension. */
  format: OutputFormat | undefined;
  theme: (typeof THEMES)[number];
  /** Only when `--palette` was given: it then beats the file's own line. */
  palette: string | undefined;
  /** `--highlight`: replaces the file's own `highlight` line (#2042). */
  highlight: string | undefined;
  help: boolean;
  version: boolean;
  json: boolean;
  width: number | undefined;
  height: number | undefined;
  scale: number | undefined;
  outlineText: boolean;
} {
  const result = {
    input: undefined as string | undefined,
    inputs: [] as string[],
    output: undefined as string | undefined,
    format: undefined as OutputFormat | undefined,
    theme: 'light' as (typeof THEMES)[number],
    palette: undefined as string | undefined,
    highlight: undefined as string | undefined,
    help: false,
    version: false,
    json: false,
    width: undefined as number | undefined,
    height: undefined as number | undefined,
    scale: undefined as number | undefined,
    outlineText: false,
  };

  const args = argv.slice(2); // skip node + script
  let i = 0;
  // Sizes resolve after the loop so `--dpi` may come before or after them.
  const rawSize: Record<string, string> = {};
  let dpi: number | undefined;
  let themeFile: string | undefined;

  while (i < args.length) {
    const arg = args[i];

    if (arg === '--help' || arg === '-h') {
      result.help = true;
      i++;
    } else if (arg === '--version' || arg === '-v') {
      result.version = true;
      i++;
    } else if (arg === '-o') {
      result.output = args[++i];
      i++;
    } else if (arg === '--format') {
      const val = args[++i];
      if (!FORMATS.includes(val as OutputFormat)) {
        console.error(
          `Error: --format needs one of ${FORMATS.join(', ')}, got "${val ?? ''}".`
        );
        process.exit(1);
      }
      result.format = val as OutputFormat;
      i++;
    } else if (arg === '--theme') {
      const val = args[++i];
      if (!THEMES.includes(val as (typeof THEMES)[number])) {
        console.error(
          `Error: Invalid theme "${val}". Valid themes: ${THEMES.join(', ')}`
        );
        process.exit(1);
      }
      result.theme = val as (typeof THEMES)[number];
      i++;
    } else if (arg === '--palette') {
      const val = args[++i];
      if (val === undefined || !PALETTES.includes(val)) {
        console.error(
          `Error: Unknown palette "${val}". Valid palettes: ${PALETTES.join(', ')}`
        );
        process.exit(1);
      }
      result.palette = val;
      i++;
    } else if (arg === '--highlight') {
      const val = args[i + 1];
      if (val === undefined || val.startsWith('-')) {
        console.error('Error: --highlight needs a name, a comma list, or none');
        process.exit(1);
      }
      result.highlight = val;
      i += 2;
    } else if (arg === '--width' || arg === '--height') {
      rawSize[arg] = args[++i] ?? '';
      i++;
    } else if (arg === '--dpi') {
      try {
        dpi = parseDpi(args[++i]);
      } catch (e) {
        console.error(`Error: ${(e as Error).message}`);
        process.exit(1);
      }
      i++;
    } else if (arg === '--theme-file') {
      themeFile = args[++i] ?? '';
      i++;
    } else if (arg === '--outline-text') {
      result.outlineText = true;
      i++;
    } else if (arg === '--scale') {
      const val = args[++i];
      const n = Number(val);
      if (
        val === undefined ||
        val.trim() === '' ||
        !Number.isFinite(n) ||
        n <= 0
      ) {
        console.error(
          `Error: --scale needs a positive number, got "${val ?? ''}". Try --scale 3 for a PNG three times the canvas size.`
        );
        process.exit(1);
      }
      result.scale = n;
      i++;
    } else if (arg === '--now') {
      const val = args[++i];
      const ms = val === undefined ? NaN : Date.parse(val);
      if (!Number.isFinite(ms)) {
        console.error(
          `Error: --now needs a date-time this runtime can parse, got "${val ?? ''}". Try an ISO instant like 2026-01-15T09:00:00Z.`
        );
        process.exit(1);
      }
      setPinnedNow(ms);
      i++;
    } else if (arg === '--json') {
      result.json = true;
      i++;
    } else if (arg !== undefined && arg.startsWith('-') && arg !== '-') {
      console.error(`Error: Unknown option "${arg}". Run dgmo --help.`);
      process.exit(1);
    } else {
      if (arg !== undefined) result.inputs.push(arg);
      result.input ??= arg;
      i++;
    }
  }

  // `-o out.svg --format png` contradicts itself; say so rather than pick one.
  if (result.format && result.output && result.inputs.length <= 1) {
    const ext = extname(result.output).toLowerCase().slice(1);
    if (FORMATS.includes(ext as OutputFormat) && ext !== result.format) {
      console.error(
        `Error: -o ${result.output} names .${ext} but --format is ${result.format}.`
      );
      process.exit(1);
    }
  }

  try {
    for (const flag of ['--width', '--height'] as const) {
      const raw = rawSize[flag];
      if (raw === undefined) continue;
      const px = parseSize(flag, raw, dpi);
      if (flag === '--width') result.width = px;
      else result.height = px;
    }
    if (themeFile !== undefined) {
      if (result.palette !== undefined) {
        throw new Error('--theme-file and --palette cannot be used together.');
      }
      result.palette = loadThemeFile(themeFile);
    }
  } catch (e) {
    console.error(`Error: ${(e as Error).message}`);
    process.exit(1);
  }
  return result;
}

function inferFormat(outputPath: string | undefined): 'svg' | 'png' | 'pdf' {
  const ext = outputPath ? extname(outputPath).toLowerCase() : '';
  if (ext === '.svg') return 'svg';
  if (ext === '.pdf') return 'pdf';
  return 'png';
}

const IMAGE_MIME: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

/**
 * Whiteboard images for the CLI (spec §39.5). A relative ref is read from
 * beside the input file and inlined as a data URI, so the SVG and the PNG
 * both carry it. A URL never reaches here — the parser refuses one (#2720) —
 * and anything unreadable is the placeholder, never an error.
 */
let warnedWebpPng = false;

function cliImageResolver(
  inputPath: string | undefined,
  format: 'svg' | 'png'
): (ref: string) => string | undefined {
  return (ref) => {
    if (!inputPath) return undefined;
    const mime = IMAGE_MIME[extname(ref).toLowerCase()];
    if (!mime) return undefined;
    // resvg-js cannot decode WebP, so in a PNG the image would be a blank
    // gap. The placeholder plus one warning says what happened instead.
    if (format === 'png' && mime === 'image/webp') {
      if (!warnedWebpPng) {
        warnedWebpPng = true;
        console.error(
          '⚠ WebP images cannot be drawn into a PNG or PDF — they show as placeholders. Export to .svg to keep them.'
        );
      }
      return undefined;
    }
    try {
      const bytes = containedReader(dirname(inputPath))(ref);
      return `data:${mime};base64,${bytes.toString('base64')}`;
    } catch {
      return undefined;
    }
  };
}

function noInput(): never {
  console.error(renderBanner());
  const samplePath = resolve('sample.dgmo');
  if (existsSync(samplePath)) {
    console.error('Error: No input file specified');
    console.error(`Try: dgmo ${basename(samplePath)}`);
    console.error('Run dgmo --help for all options.');
    process.exit(1);
  }
  writeFileSync(
    samplePath,
    [
      'sequence',
      'no-activations',
      '',
      'Client -POST /login-> API',
      '  API -validate credentials-> Auth',
      '    Auth -SELECT user-> DB',
      '    DB -user record-> Auth',
      '  Auth -JWT token-> API',
      'API -200 OK-> Client',
      '',
    ].join('\n'),
    'utf-8'
  );
  console.error(`Created ${samplePath}`);
  console.error('');
  console.error('  Render it:  dgmo sample.dgmo');
  console.error('  As SVG:     dgmo sample.dgmo -o sample.svg');
  console.error('');
  console.error(
    'Edit sample.dgmo to make it your own, or run dgmo --help for all options.'
  );
  process.exit(0);
}

// Best-effort clipboard copy across platforms. Returns true on success.
function copyToClipboard(text: string): boolean {
  try {
    if (process.platform === 'darwin') {
      execSync('pbcopy', { input: text });
    } else if (process.platform === 'win32') {
      execSync('clip', { input: text });
    } else {
      const cmd = linuxClipboardCommand(commandExists);
      if (!cmd) return false;
      // wl-copy forks a daemon to hold the selection and xclip stays in the
      // background. A child that inherits execSync's output pipes keeps them
      // open, so EOF never comes and the command hangs (#1692).
      execSync(cmd, { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    }
    return true;
  } catch {
    return false;
  }
}

// `dgmo map-search <query>` — discover the exact place token the map resolver
// expects (city name or bundled IATA airport code), so authors never guess
// (e.g. "New York" → `New York City`; "kennedy" → `JFK`). Searches cities +
// the bundled airport set; `--json` for machine output, `--limit N` to widen.
async function runMapSearchCommand(args: string[]): Promise<void> {
  const json = args.includes('--json');
  const limFlag = args.indexOf('--limit');
  const limit =
    limFlag >= 0 ? Math.max(1, Number(args[limFlag + 1]) || 20) : 20;
  // The query is the positional args (allow unquoted multi-word: `... New York`).
  const query = args
    .filter(
      (a, i, arr) =>
        a !== '--json' && a !== '--limit' && arr[i - 1] !== '--limit'
    )
    .join(' ')
    .trim();

  if (!query) {
    console.log('Usage: dgmo map-search <query> [--json] [--limit N]');
    console.log(
      '  Find the place token the map resolver expects (city or IATA airport code).'
    );
    console.log('  Examples:');
    console.log(
      '    dgmo map-search "new york"     # → New York City (+ JFK/LGA/EWR airports)'
    );
    console.log('    dgmo map-search kennedy        # → JFK by airport name');
    console.log('    dgmo map-search heathrow --json');
    process.exitCode = 1;
    return;
  }

  const data = await loadMapData();
  const results = searchMapLocations(query, data.gazetteer, {
    limit,
    ...(data.airports && { airports: data.airports }),
  });

  if (json) {
    process.stdout.write(JSON.stringify({ query, results }, null, 2) + '\n');
    return;
  }
  if (!results.length) {
    const region = regionNamed(query, data);
    if (region) {
      console.log(
        `"${query}" is ${region.kind}, not a point — a poi takes a city, an airport code or coordinates.\n` +
          `To shade it, write \`${query}\` on its own line in a map, without \`poi\`.` +
          (region.city
            ? `\nTo pin a place in it, name a city: \`poi ${region.city}\`.`
            : '')
      );
      return;
    }
    console.log(
      `No cities or airports match "${query}". Use coordinates: poi <lat> <lon> as <alias>`
    );
    return;
  }
  console.log(
    `Places matching "${query}" — use the token column in your DGMO:`
  );
  for (const r of results) {
    const tag = r.kind === 'airport' ? '✈' : '•';
    console.log(`  ${tag} ${r.token.padEnd(22)} ${r.detail}`);
  }
}

// `dgmo types [--json]` — list every supported chart type. Was the
// `--chart-types` render flag; promoted to a subcommand since it's a
// query, not a rendering option.
function runTypesCommand(args: string[]): void {
  const json = args.includes('--json');
  // `getAllChartTypes()` means "everything routable" and deliberately keeps
  // internal types. `CHART_TYPE_DESCRIPTIONS` is a bare Record and carries no
  // metadata, so the flag is only visible through the shared cross-lookup.
  const types = withoutInternalChartTypes(getAllChartTypes());
  if (json) {
    const listed = types.map((id) => ({
      id,
      description: CHART_TYPE_DESCRIPTIONS[id] ?? id,
      // Present on every entry rather than only the beta ones, so a consumer
      // can tell "not beta" from "this dgmo is too old to know" (issue #221).
      beta: isBetaChartType(id),
    }));
    process.stdout.write(
      JSON.stringify({ chartTypes: listed }, null, 2) + '\n'
    );
  } else {
    for (const id of types) {
      const desc = CHART_TYPE_DESCRIPTIONS[id];
      // Spelled out, not a glyph: this goes to a terminal that may be piped,
      // read by a screen reader, or copied into an issue.
      const mark = isBetaChartType(id) ? ' [beta]' : '';
      console.log(desc ? `${id}${mark} — ${desc}` : `${id}${mark}`);
    }
  }
}

// `dgmo diagnostics [--json]` — enumerate the diagnostic catalog: every
// error/warning code dgmo can emit, its severity, owning chart type,
// canonical message, fix hint, and a triggering example. Plain mode
// prints one line per code; `--json` emits the full catalog (consumed by
// the console error-review surface, MCP, and the language-spec docs).
/** Render and validate exit code: drawn, but with warnings (#3209). See `--help`. */
const EXIT_WARNINGS = 2;

/** One file's result from `dgmo validate`. */
interface ValidateReport {
  file: string;
  chartType: string | null;
  errors: string[];
  warnings: string[];
  /**
   * Every diagnostic as a structured record, so `--json` carries each one's
   * code and hint (#3427). `errors` and `warnings` hold the same diagnostics
   * as formatted text.
   */
  diagnostics: DgmoError[];
}

// `dgmo validate <file...>` — every diagnostic the render would raise, without
// drawing anything, so CI and a pre-commit hook can check a repo of diagrams
// with one command (diagrammo/diagrammo#3209). Maps are resolved against the
// bundled place data, so an unknown or ambiguous place is caught here as it is
// in the app. Exit codes match render: 0 clean, 1 any error, 2 warnings only.
async function runValidateCommand(args: string[]): Promise<number> {
  const json = args.includes('--json');
  const files = args.filter((a) => a !== '--json');
  const unknown = files.find((a) => a.startsWith('-') && a !== '-');
  if (unknown) {
    console.error(`Error: Unknown option "${unknown}" for validate.`);
    console.error('Usage: dgmo validate <file...> [--json]');
    return 1;
  }
  if (files.length === 0) {
    if (process.stdin.isTTY) {
      console.error('Usage: dgmo validate <file...> [--json]');
      console.error('       cat diagram.dgmo | dgmo validate');
      return 1;
    }
    files.push('-');
  }

  let mapData: Awaited<ReturnType<typeof loadMapData>> | undefined;
  const reports: ValidateReport[] = [];
  for (const file of files) {
    const name = file === '-' ? '<stdin>' : file;
    let content: string;
    try {
      content = readFileSync(file === '-' ? 0 : resolve(file), 'utf-8');
    } catch {
      reports.push({
        file: name,
        chartType: null,
        errors: [`Cannot read ${name}`],
        warnings: [],
        diagnostics: [],
      });
      continue;
    }
    // eslint-disable-next-line no-control-regex
    content = content.replace(/\x1b\[[0-9;]*m/g, '');
    const extra: DgmoError[] = [];
    if (file !== '-' && parseDgmoChartType(content) === 'org') {
      const path = resolve(file);
      const read = containedReader(dirname(path));
      const resolved = await resolveOrgImports(content, path, (p) =>
        read(p).toString('utf-8')
      );
      extra.push(...resolved.diagnostics);
      content = resolved.content;
    }
    if (parseDgmoChartType(content) === 'map') mapData ??= await loadMapData();
    const v = validateDiagram(content, mapData ? { mapData } : {});
    // Split on severity, as render's exit code does. validateDiagram also
    // blocks on an invalid colour; render draws it and warns, and so do we.
    const all = [...extra, ...v.errors, ...v.warnings];
    reports.push({
      file: name,
      chartType: v.chartType,
      errors: all.filter((d) => d.severity === 'error').map(formatDgmoError),
      warnings: all.filter((d) => d.severity !== 'error').map(formatDgmoError),
      diagnostics: all,
    });
  }

  const errors = reports.reduce((n, r) => n + r.errors.length, 0);
  const warnings = reports.reduce((n, r) => n + r.warnings.length, 0);
  if (json) {
    process.stdout.write(
      JSON.stringify({ files: reports, errors, warnings }, null, 2) + '\n'
    );
  } else {
    for (const r of reports) {
      for (const e of r.errors) console.error(`${r.file}: ✖ ${e}`);
      for (const w of r.warnings) console.error(`${r.file}: ⚠ ${w}`);
    }
    const n = reports.length;
    console.error(
      `Checked ${n} file${n === 1 ? '' : 's'}: ${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}.`
    );
  }
  return errors > 0 ? 1 : warnings > 0 ? EXIT_WARNINGS : 0;
}

function runDiagnosticsCommand(args: string[]): void {
  const json = args.includes('--json');
  const specs = listDiagnosticCodes();
  if (json) {
    const catalog = specs.map((s) => ({
      code: s.code,
      severity: s.severity,
      chartType: s.chartType,
      title: s.title,
      message: typeof s.message === 'function' ? s.message({}) : s.message,
      hint: s.hint,
      example: s.example,
    }));
    process.stdout.write(
      JSON.stringify({ diagnostics: catalog }, null, 2) + '\n'
    );
  } else {
    for (const s of specs) {
      const badge = s.severity === 'error' ? 'ERR ' : 'WARN';
      const chart = s.chartType ?? 'global';
      console.log(`${badge} ${s.code}  [${chart}]  ${s.title}`);
    }
  }
}

// `dgmo share <input> [--no-copy] [--json]` — encode the diagram into a
// shareable diagrammo.app URL. Replaces the old `-o url [--copy]` pair: the
// URL is printed to stdout (pipeable) and copied to the clipboard by default
// unless --no-copy is given.
function runShareCommand(args: string[]): void {
  const json = args.includes('--json');
  const noCopy = args.includes('--no-copy');
  const inputArg = args.find((a) => a !== '-' && !a.startsWith('-'));

  let content: string;
  if (inputArg) {
    try {
      content = readFileSync(resolve(inputArg), 'utf-8');
    } catch {
      console.error(`Error: Cannot read file "${resolve(inputArg)}"`);
      process.exit(1);
    }
  } else if (!process.stdin.isTTY) {
    try {
      content = readFileSync(0, 'utf-8');
    } catch {
      console.error('Error: No input provided to dgmo share');
      console.error('Usage: dgmo share <input> [--no-copy] [--json]');
      process.exit(1);
    }
  } else {
    console.error('Error: dgmo share requires an input file or piped stdin');
    console.error('Usage: dgmo share <input> [--no-copy] [--json]');
    process.exit(1);
  }

  // eslint-disable-next-line no-control-regex
  content = content.replace(/\x1b\[[0-9;]*m/g, '');

  const chartType = parseDgmoChartType(content);
  // `now` travels as written: the recipient's draw reads its own today
  // (§2B, #2816). Write the date to fix one.
  const result = encodeDiagramUrl(content);

  if (result.error) {
    const msg = `Error: Diagram too large for URL sharing (${result.compressedSize} bytes, limit ${result.limit} bytes)`;
    if (json) {
      process.stdout.write(
        JSON.stringify({ success: false, error: msg }, null, 2) + '\n'
      );
    } else {
      console.error(msg);
    }
    process.exit(1);
  }

  if (!noCopy) {
    console.error(
      copyToClipboard(result.url)
        ? 'URL copied to clipboard'
        : 'Warning: Could not copy to clipboard'
    );
  }

  if (json) {
    process.stdout.write(
      JSON.stringify(
        { success: true, url: result.url, ...(chartType ? { chartType } : {}) },
        null,
        2
      ) + '\n'
    );
  } else if (process.stdout.isTTY) {
    process.stdout.write('Snapshot link: ' + result.url + '\n');
    process.stdout.write(
      'Frozen. A free Diagrammo account turns it into a live link that follows your edits: Share (⌘E) → Live link → Show on the web in the Diagrammo app (https://diagrammo.app).\n'
    );
  } else {
    process.stdout.write(result.url + '\n');
  }
}

// Single source of truth for how every AI client launches the MCP server: the
// `dgmo` binary the user already has, plus the `mcp` subcommand. No generated
// config ever references a separate `dgmo-mcp` command — the user installs one
// binary and that's it. (The server itself still lives in the
// @diagrammo/dgmo-mcp package, which depends on this library; `dgmo mcp` locates
// and execs it, so there's no dependency cycle and no extra deps bundled here.)
// MCP_LAUNCH lives in cli-mcp-config.ts.

const INSTALL_TARGETS = [
  'claude-code',
  'codex',
  'claude-desktop',
  'cursor',
  'windsurf',
  'copilot',
  'gemini',
  'antigravity',
  'opencode',
  'agents',
] as const;
type InstallTarget = (typeof INSTALL_TARGETS)[number];

interface InstallOpts {
  scope: 'user' | 'project';
  dryRun: boolean;
  // Set once this run has handled the shared skills folder, so auto-detect
  // with Codex present writes it once.
  sharedSkillDone?: boolean;
  // Set when this run took the Codex plugin route (true even under --dry-run,
  // where config.toml does not yet say so).
  codexPlugin?: boolean;
}

// `dgmo mcp` — run the MCP server. This is what AI client configs invoke. It
// runs the server bundled next to this CLI if present, otherwise fetches and
// runs it on demand via npx so a config pointing at `dgmo mcp` works even before
// the server package has been installed. stdio is inherited so the stdio MCP
// transport is fully transparent.
function runMcpCommand(args: string[]): never {
  const onWin = process.platform === 'win32';
  const run = (cmd: string, cmdArgs: string[]) =>
    spawnSync(cmd, cmdArgs, { stdio: 'inherit', shell: onWin });
  // npx path is pinned to @latest so the on-demand server is never stale.
  const npx = () => run('npx', ['-y', '@diagrammo/dgmo-mcp@latest', ...args]);
  // Default: prefer the server bundled next to this CLI (Homebrew installs both
  // into one prefix; a co-located npm-global lands it as a sibling too) — fast,
  // works offline, and `dgmo install` keeps it on @latest. Resolving it by
  // absolute path means the Homebrew formula never puts a `dgmo-mcp` binary on
  // PATH, so it can't collide with a stale `npm i -g @diagrammo/dgmo-mcp`
  // symlink and abort `brew link`. Fall back to a `dgmo-mcp` already on PATH
  // (older global installs), then npx. Set DGMO_MCP_LATEST=1 to always fetch
  // the newest server via npx instead (needs network; adds cold-start).
  const bundled = bundledMcpEntry();
  const res =
    process.env['DGMO_MCP_LATEST'] === '1'
      ? npx()
      : bundled
        ? run(process.execPath, [bundled, ...args])
        : commandExists('dgmo-mcp')
          ? run('dgmo-mcp', args)
          : npx();
  if (res.error) {
    console.error(
      'Could not launch the dgmo MCP server. Install it with: npm install -g @diagrammo/dgmo-mcp'
    );
    process.exit(1);
  }
  process.exit(res.status ?? 0);
}

// Cross-platform "is this command on PATH?" check.
function commandExists(cmd: string): boolean {
  try {
    const probe =
      process.platform === 'win32' ? `where ${cmd}` : `command -v ${cmd}`;
    execSync(probe, { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

// Claude Desktop config path for the current platform. macOS/Windows use the
// documented locations; Linux follows the XDG convention community builds use.
function claudeDesktopConfigPath(): string {
  const os = platform();
  if (os === 'darwin') {
    return join(
      homedir(),
      'Library',
      'Application Support',
      'Claude',
      'claude_desktop_config.json'
    );
  }
  if (os === 'win32') {
    const appData =
      process.env['APPDATA'] ?? join(homedir(), 'AppData', 'Roaming');
    return join(appData, 'Claude', 'claude_desktop_config.json');
  }
  return join(homedir(), '.config', 'Claude', 'claude_desktop_config.json');
}

// Best-effort, NON-fatal pre-install of the MCP server so the first tool call
// has no cold-start. Not required for correctness — `dgmo mcp` falls back to
// npx — so any failure is a note, not an error. Memoized: in auto mode we set
// up several surfaces in one run and only need to check once.
// Which package manager owns this install, if any — `owningPackageManager` in
// `cli-host.ts` decides it from PKG_ROOT. When something owns it, that manager
// owns the MCP server too, because it came down as an ordinary dependency of
// this package.

// Absolute path to the MCP server, or null if it is not installed.
//
// `@diagrammo/dgmo-mcp` is an ordinary dependency of `@diagrammo/dgmo-cli`, so
// this is plain node resolution — no assumption about how a package manager
// laid out `node_modules`, and nothing to keep in step with the Homebrew
// formula. It replaced a `resolve(PKG_ROOT, '..', 'dgmo-mcp', …)` directory
// walk that only worked when the two packages happened to be siblings.
//
// npm links bins for the top-level install only, never a dependency's, so the
// server still never lands on PATH — which is the stale-symlink collision that
// aborts `brew link`, and it stays avoided.
function bundledMcpEntry(): string | null {
  try {
    return require.resolve('@diagrammo/dgmo-mcp/dist/index.js');
  } catch {
    return null;
  }
}

let mcpEnsured = false;
function ensureDgmoMcp(opts: InstallOpts): void {
  if (mcpEnsured) return;
  mcpEnsured = true;
  // A package manager that owns this install owns the MCP server with it, and
  // upgrades the two together. Don't npm-install a second global copy: under
  // Homebrew it would fight `brew upgrade dgmo`, and under a distribution
  // package at a `/usr` prefix it would need root and write files outside the
  // package manager's database.
  const owner = owningPackageManager(PKG_ROOT);
  if (owner) {
    const upgradesWith =
      owner === 'homebrew'
        ? 'Homebrew (upgrades with `brew upgrade dgmo`)'
        : 'your system package manager (upgrades with the dgmo package)';
    console.log(
      bundledMcpEntry()
        ? `✓ MCP server managed by ${upgradesWith}`
        : '  MCP server not found — it will be fetched on first use via npx.'
    );
    return;
  }
  if (opts.dryRun) {
    console.log('  [dry-run] would install/upgrade @diagrammo/dgmo-mcp@latest');
    return;
  }
  // Always pull @latest, not just install-if-absent: the MCP tools live in a
  // separately-versioned package, so re-running `dgmo install` (e.g. after a
  // `dgmo` upgrade) is what refreshes the server. Non-fatal — `dgmo mcp` falls
  // back to `npx …@latest`.
  try {
    const verb = commandExists('dgmo-mcp') ? 'Updating' : 'Installing';
    console.log(`${verb} the MCP server (@diagrammo/dgmo-mcp@latest)…`);
    execSync('npm install -g @diagrammo/dgmo-mcp@latest', { stdio: 'inherit' });
    console.log('✓ MCP server up to date');
  } catch {
    console.log(
      '  Could not install now — it will be fetched on first use via npx.'
    );
  }
}

// A path in the current directory that runs through a symlink to somewhere
// outside it is refused, not followed: the repo could have committed the link
// to point at a file of the user's (#1867). Throws, so the install stops and
// exits non-zero. Run from the home directory, nothing is checked: those files
// are the user's own.
function refuseSymlinkInCwd(path: string): void {
  const cwd = process.cwd();
  if (cwdHoldsHome(cwd, homedir())) return;
  const link = symlinkOutside(cwd, path);
  if (link) {
    throw new Error(
      `refusing to write ${path}: ${link} is a symbolic link to outside ${cwd}. Remove it or replace it with a regular file, then re-run.`
    );
  }
}

// Write helper that honors --dry-run and creates parent dirs.
function writeOut(
  opts: InstallOpts,
  path: string,
  content: string,
  label: string
): void {
  if (opts.dryRun) {
    console.log(`  [dry-run] would write ${label}`);
    return;
  }
  refuseSymlinkInCwd(path);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, 'utf-8');
  console.log(`✓ ${label}`);
}

// Merge `{ mcpServers: { dgmo: dgmo mcp } }` into a JSON config (Claude Code /
// Claude Desktop style), preserving any other entries.
function upsertJsonMcp(
  opts: InstallOpts,
  path: string,
  entry: object = MCP_LAUNCH
): void {
  if (!opts.dryRun) refuseSymlinkInCwd(path);
  let cfg: Record<string, unknown> = {};
  if (existsSync(path)) {
    const raw = readFileSync(path, 'utf-8');
    if (raw.trim().length > 0) {
      try {
        cfg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        console.error(
          `Error: ${path} is not valid JSON — fix it and re-run (skipping it for now).`
        );
        return;
      }
    }
  }
  cfg = withDgmoMcpServer(cfg, entry);
  writeOut(
    opts,
    path,
    JSON.stringify(cfg, null, 2) + '\n',
    `MCP server → ${path}`
  );
}

// Which AI surfaces are present on this machine? Drives zero-prompt auto setup.
function detectSurfaces(): InstallTarget[] {
  const found: InstallTarget[] = [];
  if (existsSync(join(homedir(), '.claude'))) found.push('claude-code');
  if (existsSync(join(homedir(), '.codex')) || commandExists('codex'))
    found.push('codex');
  if (existsSync(dirname(claudeDesktopConfigPath())))
    found.push('claude-desktop');
  if (existsSync(join(homedir(), '.cursor'))) found.push('cursor');
  if (
    existsSync(join(homedir(), '.windsurf')) ||
    existsSync(join(homedir(), '.codeium'))
  )
    found.push('windsurf');
  // Copilot: its CLI's config dir, or a repo with a .github dir to hold the
  // instructions file.
  if (
    existsSync(join(homedir(), '.copilot')) ||
    existsSync(join(process.cwd(), '.github'))
  )
    found.push('copilot');
  // Gemini CLI and its successor Antigravity CLI share ~/.gemini, so each is
  // told apart by its own config file or binary, not by the directory.
  if (
    existsSync(join(homedir(), '.gemini', 'settings.json')) ||
    commandExists('gemini')
  )
    found.push('gemini');
  if (existsSync(join(homedir(), '.gemini', 'config')) || commandExists('agy'))
    found.push('antigravity');
  if (
    existsSync(opencodeConfigDir(homedir(), process.env)) ||
    commandExists('opencode')
  )
    found.push('opencode');
  return found;
}

function runOneInstall(target: InstallTarget, opts: InstallOpts): void {
  switch (target) {
    case 'claude-code':
      return installClaudeCode(opts);
    case 'codex':
      return installCodex(opts);
    case 'claude-desktop':
      return installClaudeDesktop(opts);
    case 'cursor':
      return installCursor(opts);
    case 'windsurf':
      return installWindsurf(opts);
    case 'copilot':
      return installCopilot(opts);
    case 'gemini':
      return installGemini(opts);
    case 'antigravity':
      return installAntigravity(opts);
    case 'opencode':
      return installOpencode(opts);
    case 'agents':
      return installSharedSkill(opts);
  }
}

function printInstallHelp(): void {
  console.log(`Usage: dgmo install [target] [--scope user|project] [--dry-run]

With no target, auto-detects every installed AI assistant and sets up each one
(no prompts). The only binary you ever install is \`dgmo\` — it provides the MCP
server via \`dgmo mcp\`.

Targets:   ${INSTALL_TARGETS.join(', ')}
           agents = the skill alone, into ~/.agents/skills (read by Gemini CLI,
           OpenCode, Amp, Goose and others). Auto-detect always writes it.
           gemini, antigravity = the MCP server, plus the skill in
           ~/.gemini/skills at either scope. antigravity has one config
           file, so --scope does not apply to it.
           opencode = the MCP server in ~/.config/opencode/opencode.json
           (./opencode.json with --scope project), plus the skill in
           ~/.agents/skills. A config with comments is left alone.
--scope    user = configure globally for all projects (default)
           project = write config into the current directory
--dry-run  print what would change without writing anything`);
}

// `dgmo install [target] [--scope ...] [--dry-run]`. No target → auto-detect.
function runInstallCommand(args: string[]): void {
  if (args.includes('--help') || args.includes('-h')) {
    printInstallHelp();
    return;
  }
  const scopeIdx = args.indexOf('--scope');
  const scope: 'user' | 'project' =
    scopeIdx >= 0 && args[scopeIdx + 1] === 'project' ? 'project' : 'user';
  const opts: InstallOpts = { scope, dryRun: args.includes('--dry-run') };

  const positional = args.filter(
    (a, i) => !a.startsWith('-') && args[i - 1] !== '--scope'
  );
  const target = positional[0] as InstallTarget | undefined;

  console.log(renderBanner());

  if (target) {
    if (!INSTALL_TARGETS.includes(target)) {
      console.error(`Error: Unknown install target "${target}".`);
      console.error(`Valid targets: ${INSTALL_TARGETS.join(', ')}`);
      process.exit(1);
    }
    runOneInstall(target, opts);
    console.log('\nRestart the assistant to activate the dgmo tools.');
    console.log('(Re-run `dgmo install` after upgrading dgmo to refresh.)');
    for (const line of skillsInstallNote()) console.log(line);
    return;
  }

  const detected = detectSurfaces();
  if (detected.length === 0) {
    console.log(
      'No AI assistants detected (looked for Claude Code, Codex, Claude Desktop, Cursor, Windsurf, Gemini CLI, Antigravity CLI, OpenCode, a .github dir).'
    );
    // The shared folder serves harnesses detection does not look for.
    installSharedSkill(opts);
    console.log('Install one and re-run `dgmo install`, or name a target:');
    console.log(`  dgmo install <${INSTALL_TARGETS.join('|')}>`);
    return;
  }
  console.log(`Detected: ${detected.join(', ')} — setting up each.\n`);
  for (const t of detected) {
    console.log(`── ${t} ──`);
    runOneInstall(t, opts);
    console.log('');
  }
  console.log('── agents (shared ~/.agents/skills) ──');
  installSharedSkill(opts);
  console.log('');
  console.log('Done. Restart your AI assistant(s) to activate the dgmo tools.');
  console.log('(Re-run `dgmo install` after upgrading dgmo to refresh.)');
  for (const line of skillsInstallNote()) console.log(line);
}

function installClaudeCode(opts: InstallOpts): void {
  const claudeDir = join(homedir(), '.claude');
  // Skill — single-sourced and always refreshed to the maintained latest.
  writeOut(
    opts,
    join(claudeDir, 'commands', 'dgmo.md'),
    readClaudeSkill(),
    'Skill → ~/.claude/commands/dgmo.md'
  );
  // Sibling slash commands (/dgmo-diagram-this, /dgmo-document-project). They ship in the package but were previously never
  // installed — copy them so the commands actually land for the user.
  for (const name of listPackagedCommands()) {
    writeOut(
      opts,
      join(claudeDir, 'commands', name),
      readPackagedFile('.claude', 'commands', name),
      `Command → ~/.claude/commands/${name}`
    );
  }
  ensureDgmoMcp(opts);
  if (opts.scope === 'user') {
    // Claude Code reads user-scoped MCP servers from ~/.claude.json, not
    // ~/.claude/settings.json (#2317). That file is Claude Code's own state, so
    // upsertJsonMcp keeps every other key and skips it if it is not valid JSON.
    upsertJsonMcp(opts, join(homedir(), '.claude.json'));
    console.log('  (scope: all projects)');
  } else {
    upsertJsonMcp(opts, join(process.cwd(), '.mcp.json'));
    console.log('  (scope: this project)');
  }
  console.log('  Then type /dgmo in any Claude Code session.');
  console.log(
    '  Optional: see diagrams in a pane as Claude draws them (experimental; Ghostty or kitty):'
  );
  console.log(
    '    /plugin install dgmo-pane --marketplace diagrammo/dgmo-pane'
  );
}

function installCodex(opts: InstallOpts): void {
  const usedPlugin =
    opts.scope === 'user' &&
    commandExists('codex') &&
    installCodexPlugin({
      dryRun: opts.dryRun,
      home: homedir(),
      codex: (args) =>
        spawnSync('codex', args, {
          stdio: 'pipe',
          encoding: 'utf-8',
          shell: process.platform === 'win32',
        }),
      log: (line) => console.log(line),
    });
  if (usedPlugin) {
    opts.codexPlugin = true;
    appendCodexAgentsNote(opts);
    return;
  }
  ensureDgmoMcp(opts);

  // MCP config (TOML). The block migrates in place if a legacy entry exists.
  const tomlEntry = '[mcp_servers.dgmo]\ncommand = "dgmo"\nargs = ["mcp"]\n';
  const configPath =
    opts.scope === 'user'
      ? join(homedir(), '.codex', 'config.toml')
      : join(process.cwd(), '.codex', 'config.toml');
  const existing = existsSync(configPath)
    ? readFileSync(configPath, 'utf-8')
    : '';
  let next: string;
  if (existing.includes('[mcp_servers.dgmo]')) {
    next = existing.replace(/\[mcp_servers\.dgmo\][^[]*/, tomlEntry);
  } else {
    const sep = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
    next = existing + sep + tomlEntry;
  }
  writeOut(opts, configPath, next, `MCP server → ${configPath}`);

  // Skill — Codex reads the shared ~/.agents/skills folder.
  installSharedSkill(opts);
  appendCodexAgentsNote(opts);
}

// The skill, once, into the shared skills folder (#2380): ~/.agents/skills for
// user scope, ./.agents/skills for project scope. Skipped when the Codex plugin
// is enabled, because Codex would list the plugin's copy and this one. Why the
// other dual-folder readers load it once: cli-shared-skill.ts.
function installSharedSkill(opts: InstallOpts): void {
  if (opts.sharedSkillDone) return;
  opts.sharedSkillDone = true;
  const home = homedir();
  if (opts.scope === 'user' && (opts.codexPlugin || codexPluginEnabled(home))) {
    console.log(
      '  Skipped ~/.agents/skills: the Codex plugin carries the skill, and Codex would list it twice.'
    );
    return;
  }
  const base = opts.scope === 'user' ? home : process.cwd();
  const shown = opts.scope === 'user' ? '~/' : './';
  writeOut(
    opts,
    sharedSkillPath(base),
    readCodexSkill(),
    `Skill → ${shown}.agents/skills/dgmo-diagramming/SKILL.md`
  );
  // Codex reads ~/.codex/skills too, so an older install's copy there is a
  // second entry for the same skill.
  const legacy = legacyCodexSkillDir(home);
  if (opts.scope === 'user' && existsSync(legacy)) {
    if (opts.dryRun) {
      console.log(`  [dry-run] would remove ${legacy}`);
    } else {
      rmSync(legacy, { recursive: true, force: true });
      console.log('✓ Removed the old ~/.codex/skills/dgmo-diagramming copy');
    }
  }
}

// Non-destructive AGENTS.md note: only append to an existing file, never create.
function appendCodexAgentsNote(opts: InstallOpts): void {
  const agentsPath = join(process.cwd(), 'AGENTS.md');
  if (!opts.dryRun && existsSync(agentsPath)) {
    refuseSymlinkInCwd(agentsPath);
    const existingAgents = readFileSync(agentsPath, 'utf-8');
    if (!existingAgents.includes(CODEX_AGENTS_NOTE_MARKER)) {
      const separator = existingAgents.endsWith('\n') ? '\n' : '\n\n';
      writeFileSync(
        agentsPath,
        existingAgents + separator + CODEX_AGENTS_NOTE,
        'utf-8'
      );
      console.log('✓ Appended dgmo note to AGENTS.md');
    }
  }
}

function installClaudeDesktop(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  // Claude Desktop config is always the per-user app config (scope is N/A).
  upsertJsonMcp(opts, claudeDesktopConfigPath());
}

// Cursor speaks MCP via ~/.cursor/mcp.json (user) or .cursor/mcp.json (project),
// using the same { mcpServers } schema as Claude — so it gets the full tools,
// not just syntax guidance. We also drop the shipped .cursorrules so the model
// has inline context without a tool round-trip.
function installCursor(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  const path =
    opts.scope === 'project'
      ? join(process.cwd(), '.cursor', 'mcp.json')
      : join(homedir(), '.cursor', 'mcp.json');
  upsertJsonMcp(opts, path);
  writeOut(
    opts,
    join(process.cwd(), '.cursorrules'),
    readPackagedFile('.cursorrules'),
    'Cursor rules → .cursorrules'
  );
}

// Windsurf (Codeium) reads MCP from ~/.codeium/windsurf/mcp_config.json.
function installWindsurf(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  upsertJsonMcp(
    opts,
    join(homedir(), '.codeium', 'windsurf', 'mcp_config.json')
  );
  writeOut(
    opts,
    join(process.cwd(), '.windsurfrules'),
    readPackagedFile('.windsurfrules'),
    'Windsurf rules → .windsurfrules'
  );
}

// Copilot CLI reads MCP servers from ~/.copilot/mcp-config.json (user) or
// .github/mcp.json (project). The instructions file it auto-loads goes in only
// for a repo — never a stray .github/ in whatever directory install ran from.
function installCopilot(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  const path =
    opts.scope === 'project'
      ? join(process.cwd(), '.github', 'mcp.json')
      : join(homedir(), '.copilot', 'mcp-config.json');
  upsertJsonMcp(opts, path, COPILOT_MCP_ENTRY);
  if (opts.scope !== 'project' && !existsSync(join(process.cwd(), '.github')))
    return;
  writeOut(
    opts,
    join(process.cwd(), '.github', 'copilot-instructions.md'),
    readPackagedFile('.github', 'copilot-instructions.md'),
    'Copilot context → .github/copilot-instructions.md'
  );
}

// The dgmo-diagramming skill for Google's CLIs, in ~/.gemini/skills at every
// scope: the user folder both read (diagrammo/diagrammo#2372's research).
// Antigravity CLI reads no user-level ~/.agents/skills, so the shared copy
// (#2380) alone would leave it without the skill. Gemini CLI reads both
// folders but loads a name once — "Within the same tier, the .agents/skills/
// alias takes precedence over the .gemini/skills/ directory"
// (Gemini CLI docs, cli/skills) — so the two identical copies give it one
// dgmo-diagramming skill.
function installGeminiSkill(opts: InstallOpts): void {
  writeOut(
    opts,
    join(homedir(), '.gemini', 'skills', SHARED_SKILL_NAME, 'SKILL.md'),
    readCodexSkill(),
    `Skill → ~/.gemini/skills/${SHARED_SKILL_NAME}/SKILL.md`
  );
}

// Gemini CLI reads MCP servers from the `mcpServers` key of
// ~/.gemini/settings.json (user) or .gemini/settings.json (project), the same
// { command, args } shape as Cursor. That file holds the rest of Gemini CLI's
// settings, so upsertJsonMcp keeps every other key.
function installGemini(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  const path =
    opts.scope === 'project'
      ? join(process.cwd(), '.gemini', 'settings.json')
      : join(homedir(), '.gemini', 'settings.json');
  upsertJsonMcp(opts, path);
  installGeminiSkill(opts);
}

// Antigravity CLI (`agy`, Gemini CLI's successor) reads MCP servers from
// ~/.gemini/config/mcp_config.json, key `mcpServers`. That user file is the
// only one its docs name, so --scope does not apply (as for Claude Desktop).
function installAntigravity(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  upsertJsonMcp(opts, join(homedir(), '.gemini', 'config', 'mcp_config.json'));
  installGeminiSkill(opts);
}

// `path` as the install prints it: under the home directory, from `~/`.
function shownPath(path: string): string {
  const home = homedir();
  return path.startsWith(home + '/') ? '~' + path.slice(home.length) : path;
}

// The major version of the `opencode` on the PATH, or null when there is none
// or it does not say.
function installedOpencodeMajor(): number | null {
  const r = spawnSync('opencode', ['--version'], {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 10_000,
  });
  if (r.error || r.status !== 0) return null;
  return opencodeMajor(`${r.stdout}`);
}

// OpenCode 2.x reads MCP servers from `mcp.servers` (1.x from `mcp`, and the
// file's own shape is kept: opencodeShape) in
// ~/.config/opencode/opencode.json (or .jsonc), or ./opencode.json with
// --scope project; the shape is cli-opencode-config.ts's. That file is JSONC
// whatever its extension, and rewriting one with comments would drop them, so
// it is left alone and the user is told what to add (diagrammo/diagrammo#2379).
function installOpencode(opts: InstallOpts): void {
  ensureDgmoMcp(opts);
  const dir =
    opts.scope === 'project'
      ? process.cwd()
      : opencodeConfigDir(homedir(), process.env);
  const path = opencodeConfigFile(dir);
  if (!opts.dryRun) refuseSymlinkInCwd(path);
  let cfg: Record<string, unknown> = {};
  let comments = false;
  if (existsSync(path)) {
    const raw = readFileSync(path, 'utf-8');
    if (raw.trim().length > 0) {
      try {
        ({ cfg, comments } = readJsonc(raw));
      } catch {
        console.error(
          `Error: ${path} is not valid JSON — fix it and re-run (skipping it for now).`
        );
        process.exitCode = 1;
        installOpencodeSkill(opts);
        return;
      }
    }
  }
  const shape = opencodeShape(cfg, installedOpencodeMajor());
  const next = withOpencodeDgmoServer(cfg, shape);
  if (JSON.stringify(next) === JSON.stringify(cfg)) {
    console.log(`✓ MCP server already in ${shownPath(path)}`);
  } else if (comments) {
    console.error(
      `Error: ${path} has comments, and writing the dgmo server into it would drop them, so it was left as it is.\n` +
        `  Add it with OpenCode, which keeps them: opencode mcp add${opts.scope === 'project' ? '' : ' --global'} dgmo -- dgmo mcp\n` +
        `  or put this under ${shape === 'flat' ? '"mcp"' : '"mcp" → "servers"'} yourself: "dgmo": ${JSON.stringify(OPENCODE_MCP_ENTRY)}`
    );
    process.exitCode = 1;
  } else {
    writeOut(
      opts,
      path,
      JSON.stringify(next, null, 2) + '\n',
      `MCP server → ${shownPath(path)}`
    );
  }
  installOpencodeSkill(opts);
}

// OpenCode reads the shared ~/.agents/skills folder (or ./.agents/skills), so
// the shared copy is its skill. When the Codex plugin skips that copy, the
// skill goes to OpenCode's own skills folder instead, so it still has one.
function installOpencodeSkill(opts: InstallOpts): void {
  const home = homedir();
  if (opts.scope === 'user' && (opts.codexPlugin || codexPluginEnabled(home))) {
    const path = join(
      opencodeConfigDir(home, process.env),
      'skills',
      SHARED_SKILL_NAME,
      'SKILL.md'
    );
    writeOut(opts, path, readCodexSkill(), `Skill → ${shownPath(path)}`);
    return;
  }
  installSharedSkill(opts);
}

// `dgmo __batch <manifest>` — internal, for scripts/gallery-snapshot.mjs only
// (diagrammo/diagrammo#2546). The manifest is one JSON array of CLI arguments
// per line; each line runs through `main()` exactly as its own `dgmo …`
// invocation would, in this one process. A fresh process spends about 1.5 s
// warming up before it draws anything and a later draw takes 30–300 ms
// (measured 2026-11-30), so 217 fixtures in 217 processes was mostly warm-up.
//
// After each line it prints `batch-done <index> <exit code>`. A line that calls
// `process.exit()` ends the batch there: the caller re-runs every line it got
// no `batch-done 0` for on its own, which is also how it reads that line's error.
async function runBatch(manifestPath: string | undefined): Promise<void> {
  if (!manifestPath) throw new Error('__batch needs a manifest path');
  const [node = 'node', script = 'dgmo'] = process.argv;
  const lines = readFileSync(resolve(manifestPath), 'utf-8')
    .split('\n')
    .filter((l) => l.trim() !== '');
  for (const [i, line] of lines.entries()) {
    process.argv = [node, script, ...(JSON.parse(line) as string[])];
    process.exitCode = 0;
    let code: number;
    try {
      await main();
      code = Number(process.exitCode ?? 0);
    } catch (err) {
      console.error(`Error: ${(err as Error).message}`);
      code = 1;
    }
    process.stdout.write(`batch-done ${i} ${code}\n`);
  }
  process.exitCode = 0;
}

async function main(): Promise<void> {
  // Subcommand dispatch — each is parsed independently from the rendering
  // flags so their surface doesn't pollute `parseArgs`.
  const sub = process.argv[2];
  if (sub === '__batch') {
    await runBatch(process.argv[3]);
    return;
  }
  if (sub === 'map-search') {
    await runMapSearchCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'share') {
    runShareCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'validate') {
    process.exitCode = await runValidateCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'types') {
    runTypesCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'diagnostics') {
    runDiagnosticsCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'install') {
    runInstallCommand(process.argv.slice(3));
    return;
  }
  if (sub === 'mcp') {
    runMcpCommand(process.argv.slice(3));
  }
  if (sub === 'put' || sub === 'get' || sub === 'ls') {
    // exitCode, not exit(): a piped `get` can still be flushing stdout.
    process.exitCode = await runCloudCommand(sub, process.argv.slice(3), {
      env: process.env,
      fetch: globalThis.fetch,
      readFile: (p) => readFileSync(resolve(p), 'utf-8'),
      stdout: (t) => process.stdout.write(t),
      stderr: (t) => process.stderr.write(t),
    });
    return;
  }

  const opts = parseArgs(process.argv);

  if (opts.help) {
    printHelp();
    return;
  }

  if (opts.version) {
    printVersion();
    return;
  }

  if (opts.inputs.length > 1 || opts.inputs.some(isGlobPattern)) {
    process.exitCode = await renderMany(opts);
    return;
  }

  // One file: `--format` with no `-o` names `<basename>.<format>` in the
  // working directory, where the default PNG goes.
  if (opts.format && !opts.output && opts.input) {
    const name = basename(opts.input);
    const ext = extname(name);
    opts.output = `${ext ? name.slice(0, -ext.length) : name}.${opts.format}`;
  }
  await renderOne(opts, null);
}

type RenderOpts = ReturnType<typeof parseArgs>;

/** One file's entry in a batch's `--json` array (#3273). */
interface BatchResult {
  input: string;
  /** Absolute path written, or null when nothing was. */
  output: string | null;
  exit: number;
  diagnostics: { severity: 'error' | 'warning'; message: string }[];
}

/** Ends one file of a batch where the lone render would have exited. */
class BatchStop extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

const GLOB_SKIP = ['node_modules', '.git'];

/** A glob character, in an argument that is not itself an existing file. */
function isGlobPattern(arg: string): boolean {
  return /[*?[\]{}]/.test(arg) && !existsSync(arg);
}

const worstExit = (a: number, b: number): number =>
  a === 1 || b === 1 ? 1 : a === EXIT_WARNINGS || b === EXIT_WARNINGS ? 2 : 0;

// Several inputs, or a glob, in one process (diagrammo/diagrammo#3273). Each
// `a/b.dgmo` writes `a/b.<ext>` beside itself, or `<dir>/b.<ext>` under
// `-o <dir>`. Everything that can be refused is refused before the first
// render; after that every file is attempted and the exit is the worst one.
async function renderMany(opts: RenderOpts): Promise<number> {
  const inputs: string[] = [];
  const seen = new Set<string>();
  for (const arg of opts.inputs) {
    let matches = [arg];
    if (isGlobPattern(arg)) {
      // `**` would otherwise descend into installed packages and git's own
      // store; a pattern that names one of them still reaches it.
      const skip = GLOB_SKIP.filter((d) => !arg.split(/[\\/]/).includes(d));
      matches = globSync(arg, {
        exclude: (p: string) => skip.includes(basename(p)),
      })
        .filter((m) => statSync(m, { throwIfNoEntry: false })?.isFile())
        .sort();
      if (matches.length === 0) {
        console.error(`Error: No files match "${arg}".`);
        return 1;
      }
    }
    for (const m of matches) {
      if (seen.has(resolve(m))) continue;
      seen.add(resolve(m));
      inputs.push(m);
    }
  }

  const ext = opts.format ?? 'png';
  let outDir: string | undefined;
  if (opts.output !== undefined) {
    outDir = resolve(opts.output);
    if (statSync(outDir, { throwIfNoEntry: false })?.isDirectory() === false) {
      console.error(
        `Error: -o must be a directory when rendering several files; ${opts.output} is a file.`
      );
      return 1;
    }
  }
  const stem = (p: string) => {
    const name = basename(p);
    const e = extname(name);
    return e ? name.slice(0, -e.length) : name;
  };
  const jobs = inputs.map((input) => ({
    input,
    output: join(outDir ?? dirname(resolve(input)), `${stem(input)}.${ext}`),
  }));

  const byOutput = new Map<string, string[]>();
  for (const j of jobs) {
    byOutput.set(j.output, [...(byOutput.get(j.output) ?? []), j.input]);
  }
  const clashes = [...byOutput].filter(([, ins]) => ins.length > 1);
  const overwrite = jobs.filter((j) => j.output === resolve(j.input));
  if (clashes.length > 0 || overwrite.length > 0) {
    for (const [out, ins] of clashes) {
      console.error(
        `Error: ${ins.join(' and ')} would ${ins.length === 2 ? 'both' : 'all'} write ${out}. Rename one, or render them in separate runs.`
      );
    }
    for (const j of overwrite) {
      console.error(
        `Error: ${j.input} would be overwritten by its own render.`
      );
    }
    console.error('Nothing was rendered.');
    return 1;
  }
  if (outDir !== undefined) {
    try {
      mkdirSync(outDir, { recursive: true });
    } catch (e) {
      console.error(`Error: Cannot create ${outDir}: ${(e as Error).message}`);
      return 1;
    }
  }

  const results: BatchResult[] = [];
  for (const job of jobs) {
    const result: BatchResult = {
      input: job.input,
      output: null,
      exit: 0,
      diagnostics: [],
    };
    try {
      result.exit = await renderOne(
        { ...opts, input: job.input, inputs: [job.input], output: job.output },
        result
      );
    } catch (e) {
      result.exit = e instanceof BatchStop ? e.code : 1;
      if (!(e instanceof BatchStop)) {
        const message = `Error: ${(e as Error).message}`;
        result.diagnostics.push({ severity: 'error', message });
        if (!opts.json) console.error(`${job.input}: ✖ ${message}`);
      }
    }
    results.push(result);
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify(results, null, 2) + '\n');
  } else {
    const failed = results.filter((r) => r.exit === 1).length;
    const warned = results.filter((r) => r.exit === EXIT_WARNINGS).length;
    const n = results.length;
    console.error(
      `Rendered ${n} file${n === 1 ? '' : 's'}: ${failed} failed, ${warned} with warnings.`
    );
  }
  return results.reduce((w, r) => worstExit(w, r.exit), 0);
}

/**
 * Render one diagram. `batch` null is the lone `dgmo <file>` run, which exits
 * and prints exactly as it always has. In a batch, an exit becomes a thrown
 * `BatchStop`, stderr lines carry the input's name, and the result is filled
 * in instead of printed. Returns the exit code.
 */
async function renderOne(
  opts: RenderOpts,
  batch: BatchResult | null
): Promise<number> {
  const fail = (code: number): never => {
    if (batch) throw new BatchStop(code);
    process.exit(code);
  };
  const say = (line: string) =>
    console.error(batch ? `${batch.input}: ${line}` : line);
  const note = (severity: 'error' | 'warning', message: string) =>
    batch?.diagnostics.push({ severity, message });

  // Determine input source
  let content: string;
  let inputBasename: string | undefined;
  const stdinIsPiped = !process.stdin.isTTY;

  if (opts.input) {
    // File argument provided
    const inputPath = resolve(opts.input);
    try {
      content = readFileSync(inputPath, 'utf-8');
    } catch {
      const message = `Error: Cannot read file "${inputPath}"`;
      note('error', message);
      if (!opts.json || !batch) say(message);
      return fail(1);
    }
    // Strip extension for default output name
    const name = basename(opts.input);
    const ext = extname(name);
    inputBasename = ext ? name.slice(0, -ext.length) : name;
  } else if (stdinIsPiped) {
    // Read from stdin
    try {
      content = readFileSync(0, 'utf-8');
    } catch {
      noInput();
    }
  } else {
    noInput();
  }

  // Strip any ANSI escape codes that may have leaked into input
  // (e.g. from shell aliases like cat=bat with --color always)
  // eslint-disable-next-line no-control-regex
  content = content.replace(/\x1b\[[0-9;]*m/g, '');

  // Resolve org chart imports (tags and import directives)
  if (opts.input && parseDgmoChartType(content) === 'org') {
    const inputPath = resolve(opts.input);
    const read = containedReader(dirname(inputPath));
    const resolved = await resolveOrgImports(content, inputPath, (p) =>
      read(p).toString('utf-8')
    );
    for (const diag of resolved.diagnostics) {
      say(formatDgmoError(diag));
    }
    content = resolved.content;
  }

  // A per-export `--highlight` replaces the file's own line (#2042). Applied
  // here so validation, warnings and the render all see the same source.
  content = applyHighlightOverride(content, opts.highlight);

  // `-o url` was replaced by `dgmo share`; catch the old usage with a helpful
  // redirect instead of writing a file literally named "url".
  if (opts.output === 'url') {
    console.error('Error: `-o url` was replaced by `dgmo share <input>`.');
    console.error(`Try: dgmo share ${opts.input ?? '<input>'}`);
    fail(1);
  }

  const format = opts.format ?? inferFormat(opts.output);

  const chartType = parseDgmoChartType(content);

  // Helper for JSON error output
  function exitWithJsonError(error: string, line?: number): never {
    if (batch) {
      note('error', error);
      if (!opts.json) say(error);
      return fail(1);
    }
    if (opts.json) {
      process.stdout.write(
        JSON.stringify(
          {
            success: false,
            error,
            ...(line != null ? { line } : {}),
            ...(chartType ? { chartType } : {}),
          },
          null,
          2
        ) + '\n'
      );
    } else {
      console.error(error);
    }
    return fail(1);
  }

  // An explicit `--palette` is a per-embed override and beats the file's own
  // `palette` line; with no flag the file wins over the Slate default. The
  // PNG background and the error card follow the same choice as the render.
  const chosen = choosePalette(extractPaletteDirective(content), {
    ...(opts.palette !== undefined && { paletteOverride: opts.palette }),
    theme: opts.theme,
  });
  const chosenPalette = chosen.palette ?? getPalette(chosen.paletteId);
  const paletteColors =
    chosenPalette[chosen.theme === 'dark' ? 'dark' : 'light'];

  // Parse first to collect diagnostics
  const { diagnostics } = parseDgmo(content);
  const errors = diagnostics.filter((d) => d.severity === 'error');
  const warnings = diagnostics.filter((d) => d.severity === 'warning');

  // Print warnings even if rendering succeeds
  for (const w of warnings) note('warning', formatDgmoError(w));
  if (!opts.json) {
    for (const w of warnings) {
      say(`⚠ ${formatDgmoError(w)}`);
    }
  }

  // Print errors and exit
  for (const e of errors) note('error', formatDgmoError(e));
  if (errors.length > 0 && !(batch && opts.json)) {
    if (opts.json && !batch) {
      const firstError = errors[0]!; // In-bounds by length > 0 check above.
      exitWithJsonError(formatDgmoError(firstError), firstError.line);
    }
    for (const e of errors) {
      say(`✖ ${formatDgmoError(e)}`);
    }
  }

  const rendered = await render(content, {
    theme: opts.theme,
    ...(opts.palette !== undefined && { paletteOverride: opts.palette }),
    ...(opts.width !== undefined && { width: opts.width }),
    ...(opts.height !== undefined && { height: opts.height }),
    // The CLI is the Node host, so it supplies the fs loader `render()` no
    // longer reaches for itself. Passed as the function, not its result — it
    // runs only if the content turns out to be a map.
    mapData: loadMapData,
    // A PDF is a raster too (svg-to-pdf.ts), so it resolves images as PNG does.
    resolveImage: cliImageResolver(
      opts.input ? resolve(opts.input) : undefined,
      format === 'svg' ? 'svg' : 'png'
    ),
  });
  let svg = rendered.svg;
  const renderDiagnostics = rendered.diagnostics;

  // The render pass reports what the parse pass cannot see — a place name
  // that will not resolve, an alias that never peeled — and those used to be
  // dropped on a successful render, so a file could exit clean and still show
  // red in the app (diagrammo/diagrammo#3209). Print the ones the parse pass
  // did not already print, and count them toward the exit code.
  const warningLines = warnings.map(formatDgmoError);
  if (errors.length === 0) {
    for (const d of renderDiagnostics) {
      if (d.severity !== 'warning') continue;
      const line = formatDgmoError(d);
      if (warningLines.includes(line)) continue;
      warningLines.push(line);
      note('warning', line);
      if (!opts.json) say(`⚠ ${line}`);
    }
  }

  // Error-severity diagnostics ⇒ the error card, never a partial chart — the
  // same contract as the library `render()` (index.ts) that embeds use. A
  // misleading half-diagram in a PNG is worse than a clear "here's what broke".
  if (errors.length > 0) {
    svg = renderErrorCard(
      errors,
      content,
      chosenPalette,
      chosen.theme === 'dark' ? 'dark' : 'light'
    );
  }

  if (!svg) {
    if (errors.length === 0) {
      // 🔴 `errors` came from the PARSE pass, which cannot see everything that
      // stops a render: a place name that will not resolve, or a basemap the
      // host could not load. `render()` reports those in its own diagnostics,
      // and this branch used to throw them away and announce "the input may be
      // empty, invalid, or use an unsupported chart type" — blaming a diagram
      // that was fine. That sentence is what made #121 (a CLI package published
      // with no map data) read as a bad fixture for an afternoon. Say what the
      // renderer actually reported, and only fall back to guessing when it
      // reported nothing at all.
      const why = renderDiagnostics.filter((d) => d.severity === 'error');
      if (why.length > 0) {
        const first = why[0]!; // In-bounds by length > 0 check above.
        if (opts.json) exitWithJsonError(formatDgmoError(first), first.line);
        for (const d of why) say(`✖ ${formatDgmoError(d)}`);
        fail(1);
      }
      // Parse-pass warnings were already printed above and are the reason;
      // the guess below is only for a run that reported nothing at all.
      if (diagnostics.length > 0 && !opts.json) fail(1);
      exitWithJsonError(
        'Error: Failed to render diagram, and nothing reported why. The input may be empty or use an unsupported chart type.'
      );
    }
    return fail(1);
  }

  // Countdown is the only dynamic chart type — a rendered file is a snapshot
  // that can't tick. Warn (in-figure the "as of" stamp says the same). Skip in
  // JSON mode to keep stdout clean.
  if (chartType === 'countdown' && !opts.json) {
    const asof = new Date().toISOString().slice(0, 10);
    say(
      `⚠ countdown is dynamic — this file is a snapshot as of ${asof}. Use a live link to keep it ticking.`
    );
  }

  // Determine output destination
  // No canvas: a transparent theme, a dark-pinned file asked for transparent,
  // or a theme whose `background` is transparent (diagrammo/diagrammo#1836).
  const pngBg =
    chosen.theme === 'transparent' ||
    chosen.transparentDark ||
    chosenPalette.background === 'transparent'
      ? undefined
      : paletteColors.bg;
  const pngScale = opts.scale ?? DEFAULT_PNG_SCALE;
  if (opts.scale !== undefined && format === 'svg') {
    say(
      'Warning: --scale applies to PNG and PDF output only; the SVG is written at its canvas size.'
    );
  }
  // A PDF page has no transparency: a transparent theme is drawn on the
  // palette's light background, as the app's PDF export does.
  if (format === 'pdf' && chosen.theme === 'transparent') {
    say(
      'Warning: PDF has no transparent background; the diagram is drawn on the light background.'
    );
  }
  if (opts.outlineText && format !== 'svg') {
    say(
      'Warning: --outline-text applies to SVG output only; PNG and PDF already draw text as pixels.'
    );
  }
  // A standalone .svg carries the Inter it names, subset to its own text, so
  // it draws the same on a machine without Inter (#1834). PNG and PDF draw
  // from the bundled TTFs already; only the SVG file needs it. An outlined
  // SVG has no text left, so it needs no font at all.
  if (format === 'svg' && opts.outlineText) {
    svg = outlineText(svg);
  } else if (format === 'svg' && opts.output) {
    svg = await embedFonts(svg, bundledFaces());
  }
  // Every file a render writes goes through here. A destination that is a
  // symbolic link is refused, never written through: `dgmo foo.dgmo` in a
  // cloned repo writes ./foo.png, and a committed `foo.png -> <a file of the
  // user's>` replaced that file with PNG bytes (diagrammo/diagrammo#3668). A
  // missing file is created and a regular one overwritten, as before.
  const writeOutput = (outputPath: string, data: string | Uint8Array) => {
    let isLink = false;
    try {
      isLink = lstatSync(outputPath).isSymbolicLink();
    } catch {
      // Nothing there yet: the write creates it.
    }
    if (isLink) {
      exitWithJsonError(
        `Error: refusing to write through a symlink: ${outputPath}`
      );
    }
    if (typeof data === 'string') writeFileSync(outputPath, data, 'utf-8');
    else writeFileSync(outputPath, data);
  };
  const writeRaster = (outputPath: string) =>
    writeOutput(
      outputPath,
      format === 'pdf'
        ? svgToPdf(svg, paletteColors.bg, pngScale)
        : svgToPng(svg, pngBg, pngScale)
    );

  if (batch) {
    const outputPath = resolve(opts.output ?? '');
    if (format === 'svg') {
      writeOutput(outputPath, svg);
    } else {
      writeRaster(outputPath);
    }
    batch.output = outputPath;
    if (!opts.json) say(`Wrote ${outputPath}`);
  } else if (opts.json) {
    // JSON mode: write file as normal but output JSON result to stdout
    let outputPath: string | undefined;
    if (opts.output) {
      outputPath = resolve(opts.output);
      if (format === 'svg') {
        writeOutput(outputPath, svg);
      } else {
        writeRaster(outputPath);
      }
    } else if (inputBasename) {
      outputPath = resolve(`${inputBasename}.png`);
      writeOutput(outputPath, svgToPng(svg, pngBg, pngScale));
    }
    process.stdout.write(
      JSON.stringify(
        {
          success: true,
          ...(outputPath ? { output: outputPath } : {}),
          ...(warningLines.length > 0 && { warnings: warningLines }),
          ...(chartType ? { chartType } : {}),
        },
        null,
        2
      ) + '\n'
    );
  } else if (opts.output) {
    // Explicit output path
    const outputPath = resolve(opts.output);
    if (format === 'svg') {
      writeOutput(outputPath, svg);
    } else {
      writeRaster(outputPath);
    }
    console.error(`Wrote ${outputPath}`);
  } else if (inputBasename) {
    // File input, no -o → write <basename>.png in cwd
    const outputPath = resolve(`${inputBasename}.png`);
    writeOutput(outputPath, svgToPng(svg, pngBg, pngScale));
    console.error(`Wrote ${outputPath}`);
  } else if (format === 'svg') {
    // Stdin input, no -o, --format svg → write the SVG to stdout
    process.stdout.write(svg);
  } else if (format === 'pdf') {
    process.stdout.write(svgToPdf(svg, paletteColors.bg, pngScale));
  } else {
    // Stdin input, no -o → write PNG to stdout
    process.stdout.write(svgToPng(svg, pngBg, pngScale));
  }
  // An error card is still written, but it is a failure a script must see,
  // for every error alike: empty diagram (#2505), cycle, mirror (#2506).
  // `exitCode`, not `exit()`, so a PNG going to stdout finishes flushing first.
  // Warnings render, but a script must be able to tell (#3209): a stray line
  // is almost always a typo, and exit 0 told CI the file was clean.
  const code =
    errors.length > 0 ? 1 : warningLines.length > 0 ? EXIT_WARNINGS : 0;
  if (!batch && code !== 0) process.exitCode = code;
  return code;
}

main().catch((err: Error) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
