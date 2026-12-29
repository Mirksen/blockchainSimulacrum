// What the browser scripts (web/scripts) leave on the page between two evaluate calls.
// The app never sets or reads these.

/** A running `element.animate()`, or a CSS animation on it. */
type ElementAnimation = Animation & { effect: KeyframeEffect & { target: HTMLElement } };

interface Window {
  /** acceptance.mjs: the clipboard of the page, its own property to put back, and the copy that waits. */
  clipboardFixture: { descriptor: PropertyDescriptor | undefined, writes: string[], finish?: (value?: unknown) => void };
  /** viewport-details.acceptance.mjs: the last copied text. */
  copiedHash: string;
  /** lab-motion.acceptance.mjs: settles after the focus of a view change. */
  viewChanged: Promise<unknown>;
  /** panorama-motion.acceptance.mjs: recipients of the payments and first classes of the elements that animated in. */
  arrivals: string[];
  effects: string[];
  /** panorama-arrivals.acceptance.mjs: holds the animations of matching elements at their start. */
  motion: { selector: string, effects: ElementAnimation[] } | null;
  /** movements.acceptance.mjs: what started to move, what of it a press started, and first classes of the pictures on the page. */
  moved: { part: string, movement: Animation }[];
  running: Animation[];
  pictures: () => string[];
}

/** chance.page.js: starts the repeatable chance of a page or a test again, at a place that a text names. */
declare var seedChance: (text: string) => void;

/** page-rules.page.js: the rules that hold for any page, and what the runner asks about it. */
declare var invariants: {
  (only?: string[]): { rule: string, where: string, detail: string }[];
  rules: string[];
  presses(): string[];
  look(): string;
  state(key: string): { url: string, size: string, scroll: number, heading: boolean, look: string, scene: string, modal: boolean, expanded: string | null,
    focus: { lost: boolean, where: string, visible?: boolean, modal?: boolean, destructive?: boolean } };
  sizes(side: 'width' | 'height'): number[];
  corners(): [number, number][];
  measure(): void;
  resized(): { where: string, text: string, from: number, to: number }[];
  choices(): { group: string, option: string, name: string }[];
  choose(choice: { group: string, option: string }): boolean;
  answer(): void;
  menus(): Promise<{ rule: string, where: string, detail: string }[]>;
  drawn(): Record<string, number>;
  enlarge(): void;
  moving(): Promise<{ cards: number, hidden: string[], partly: string[] }>;
  count(): number;
  rows(): Record<string, { rows: number, width: number }>;
  reach(key: string): ReturnType<typeof invariants.state> & { destructive: boolean } | null;
};

/** moves.page.js: what the part `moves` of the invariant checks asks about controls, bubbles, the focus and what moved. */
interface MovesBox { left: number, top: number, width: number, height: number }
interface MovesControl { id: number, key: string, label: string, field: boolean, choice: boolean, link: boolean, page: boolean, dialog: boolean, opener: boolean }
interface MovesBubble { id: number, beyond: boolean, where: string, target: string, side: string, box: MovesBox, faults: [rule: string, detail: string][] }
declare var moves: {
  controls(): MovesControl[];
  hints(): MovesControl[];
  explainer(): MovesControl | null;
  shortcuts(): (MovesControl & { shortcut: string })[];
  links(): { pathname: string, hash: string }[];
  frames(count: number): Promise<void>;
  /** Resolves with false when the page never stands still. */
  quiet(frames?: number, most?: number): Promise<boolean>;
  aim(id: number): Promise<{ x: number, y: number, free: boolean, box: MovesBox, panel: number } | null>;
  tapped(id: number): Promise<{ x: number, y: number, covered: string } | null>;
  pointed(id: number, before: MovesBox, panel?: number): Promise<{ moved: number, grown: number, bubbles: MovesBubble[] }>;
  bubbles(): MovesBubble[];
  explained(): Promise<MovesBubble[]>;
  way(control: number, bubble: number): [number, number][];
  under(x: number, y: number): { id: number, hint: boolean };
  uninvited(x: number, y: number): Promise<string>;
  size(): number;
  grows(before: number, wait?: number): Promise<boolean>;
  contains(outer: number, inner: number): boolean;
  stop(): Promise<(MovesControl & { fault: string, kind: string }) | null>;
  strayLine(): { where: string, detail: string } | null;
  ring: {
    plain(): boolean;
    unclear(): Promise<string[]>;
    start(): { theme: string, clip: { x: number, y: number, width: number, height: number } };
    next(theme: string | null): Promise<void>;
    end(theme: string): void;
    compare(on: string, off: string): Promise<number>;
  };
  remember(): void;
  gone(id: number): boolean;
  fresh(): MovesControl[];
  startOf(ids: number[]): string;
  over(): boolean;
  modal(): boolean;
  overlays(): string[];
  focusBehind(): string;
  busy(): boolean;
  placeholder(): boolean;
  write(id: number): Promise<boolean>;
  draft(select?: boolean): { field: string, value: string, selection: string };
  inWay(): { of: string, hides: string }[];
  snapshot(pressed?: boolean): void;
  displaced(): { where: string, detail: string } | null;
  guides(): string[];
  guided(): Promise<[rule: string, where: string, detail: string][]>;
  tour(): { stop: string, ring: MovesBox, region: MovesBox } | null;
  tone(): 'light' | 'dark';
  changes(key: string, label: string): Promise<boolean>;
  film(): void;
  cut(alone: boolean): [rule: string, where: string, detail: string][];
  next(): number;
};
