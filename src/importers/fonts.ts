/* Shared by the PowerPoint and PDF importers: which hosted family stands in for a font we cannot ship. */

/**
 * Families in fonts/catalog.json, with whether they hold Thai glyphs. Kept as a plain list so an import does not load
 * the font module; a test compares it with the catalog.
 */
export const HOSTED: Record<string, boolean> = {
  'IBM Plex Sans Thai': true, 'Sarabun': true, 'Kanit': true, 'Prompt': true, 'Noto Sans Thai': true, 'Anuphan': true, 'Mitr': true,
  'Chakra Petch': true, 'Trirong': true, 'Charm': true, 'Itim': true, 'Sriracha': true,
  'Inter': false, 'Montserrat': false, 'Playfair Display': false, 'Lora': false, 'Oswald': false, 'Anton': false, 'Bebas Neue': false,
  'Space Mono': false, 'Pacifico': false, 'Permanent Marker': false,
};

export interface FontMatch {
  family: string;
  /** Factor on the font size. Old Thai fonts draw their glyphs far smaller than their nominal size. */
  scale: number;
  /** Factor on the line height, so lines keep their distance after `scale`. */
  leading: number;
  replaced: boolean;
}

type Rule = [test: RegExp, family: string, scale?: number, leading?: number];

/* First match wins. Names are compared in lower case with spaces, hyphens and underscores removed. */
const RULES: Rule[] = [
  // Thai fonts drawn small on their em square
  [/^(th)?sarabun(new|psk|it9|it๙)/, 'Sarabun', 0.72, 1.12],
  [/^th(k2d|niramit|baijam|mali|fahkwang|krub|kodchasal|charmonman|srisakdi|chakrapetch|kohkorm|sarabun)/, 'Sarabun', 0.72, 1.12],
  [/^(angsana|eucrosia|jasmine|kodchiang|dillenia|(iris|freesia|lily)upc)/, 'Trirong', 0.62, 1.12],
  [/^(cordia|browallia)/, 'Sarabun', 0.68, 1.12],
  [/^(db|psl|ds|js|sov|supermarket|layiji|thai)/, 'Sarabun', 0.75, 1.1],
  [/(upc|psk|dse)$/, 'Sarabun', 0.7, 1.12],
  // Thai fonts of normal size
  [/^(leelawadee|tahoma|notosansthai|thonburi|sukhumvit|krungthep|sathu|silom|microsoftsansserif|loopedthai|ibmplexsansthai)/, 'Noto Sans Thai'],
  [/^(notoserifthai|kinnari|norasi|trirong|taviraj|pridi|maitree)/, 'Trirong'],
  [/^(maliofficial|mali|k2d|krub|niramit|baijamjuree|bai)/, 'Anuphan'],
  // Latin
  [/^(calibri|carlito)/, 'Inter', 0.92],
  [/^(impact|haettenschweiler|anton|franklingothicheavy|arialblack)/, 'Anton', 0.92],
  [/^(bebas|leaguegothic|agencyfb)/, 'Bebas Neue'],
  [/^(oswald|arialnarrow|robotocondensed|bahnschriftcondensed|gillsansmtcondensed|sofiasanscondensed|pathwaygothic|tungsten|din)/, 'Oswald', 0.92],
  [/^(playfair|didot|bodoni|abril|elephant|broadway|cooperblack)/, 'Playfair Display'],
  [/^(cambria|times|georgia|garamond|bookantiqua|bookman|palatino|century(?!gothic)|constantia|lora|merriweather|baskerville|notoserif|ptserif|librebaskerville|sourceserif|liberationserif|crimson|perpetua|rockwell|aptosserif|sitka|charter|minion)/, 'Lora'],
  [/^(consolas|courier|lucidaconsole|monaco|menlo|cascadia|robotomono|sourcecode|firacode|firamono|liberationmono|jetbrains|spacemono|ibmplexmono|aptosmono|dejavusansmono)/, 'Space Mono', 0.92],
  [/^(montserrat|gotham|poppins|raleway|centurygothic|avantgarde|futura|avenir|proximanova|gillsans|twcen|bahnschrift|quicksand|nunito|comfortaa)/, 'Montserrat', 0.95],
  [/^(comicsans|chalkboard|bradleyhand|inkfree|segoeprint|kristen|patrickhand|caveat|indieflower)/, 'Itim'],
  [/^(brushscript|segoescript|lucidahandwriting|monotypecorsiva|lobster|pacifico|dancingscript|edwardian|frenchscript|mistral|snell|zapfino|greatvibes|freestylescript|vivaldi)/, 'Pacifico', 0.92],
  [/^(marker|permanent|chalkduster|rockboho|stencil)/, 'Permanent Marker'],
  [/^(arial|helvetica|segoe|aptos|verdana|trebuchet|roboto|opensans|lato|notosans|sourcesans|ptsans|worksans|dmsans|ubuntu|liberationsans|arimo|sanfrancisco|sfpro|corbel|candara|franklin|lucida|inter|system|geneva|ibmplexsans|calisto)/, 'Inter'],
  // Names that only hint at a style
  [/(condensed|narrow)/, 'Oswald', 0.92],
  [/mono|code|typewriter/, 'Space Mono', 0.92],
  [/(script|brush|handwrit|calligra)/, 'Pacifico', 0.92],
  [/(serif(?<!sansserif)|roman|slab|antiqua)/, 'Lora'],
];

const HOSTED_KEYS = new Map(Object.keys(HOSTED).map(f => [f.toLowerCase().replace(/[\s_-]/g, ''), f]));

/**
 * @param pitchFamily the hint PowerPoint stores beside a font name: 0x10 serif, 0x30 monospace, 0x40 handwriting
 */
export function matchFont(name: string, pitchFamily?: number): FontMatch {
  // 'Inter SemiBold' or 'Kanit Light' are weights of a family we have.
  const plain = name.toLowerCase().replace(/[\s_-]/g, '');
  const base = plain.replace(/(extra|semi|demi|ultra)?(bold|light|thin|black|heavy|medium|regular|book)(italic|oblique)?$/, '');
  const hosted = HOSTED_KEYS.get(plain) ?? HOSTED_KEYS.get(base);
  if (hosted) return { family: hosted, scale: 1, leading: 1, replaced: false };
  for (const [test, family, scale = 1, leading = 1] of RULES) {
    if (test.test(plain)) return { family, scale, leading, replaced: true };
  }
  const kind = (pitchFamily ?? 0) & 0xf0;
  const family = /[฀-๿]/.test(name) ? 'Noto Sans Thai' : kind === 0x10 ? 'Lora' : kind === 0x30 ? 'Space Mono' : kind === 0x40 ? 'Pacifico' : 'Inter';
  return { family, scale: 1, leading: 1, replaced: true };
}

/** Weight written into a family or PostScript name, such as 'Kanit Light' or 'Arial-BoldMT'. */
export function weightFromName(name: string): number | undefined {
  const n = name.toLowerCase().replace(/[\s_-]/g, '');
  if (/(extra|ultra)light|thin|hairline/.test(n)) return 300;
  if (/light/.test(n)) return 300;
  if (/(semi|demi)bold|medium/.test(n)) return /medium/.test(n) ? 500 : 600;
  if (/(extra|ultra)bold|heavy/.test(n)) return 800;
  if (/black/.test(n) && !/blackadder/.test(n)) return 900;
  if (/bold/.test(n)) return 700;
  return undefined;
}

export const isThai = (text: string): boolean => /[\u0E00-\u0E7F]/.test(text);
