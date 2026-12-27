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
}

/** page-rules.page.js: the rules that hold for any page, and what the runner asks about it. */
declare var invariants: {
  (only?: string[]): { rule: string, where: string, detail: string }[];
  rules: string[];
  controls(): { key: string, element: Element }[];
  look(): string;
  state(key: string): { url: string, size: string, scroll: number, heading: boolean, look: string, scene: string, modal: boolean, expanded: string | null,
    focus: { lost: boolean, where: string, visible?: boolean, modal?: boolean, destructive?: boolean } };
  sizes(side: 'width' | 'height'): number[];
  corners(): [number, number][];
  shifted(): { where: string, distance: number }[];
  choices(): { group: string, option: string, name: string }[];
  choose(choice: { group: string, option: string }): boolean;
  moving(): Promise<{ cards: number, hidden: string[], partly: string[] }>;
  count(): number;
  rows(): Record<string, { rows: number, width: number }>;
  reach(key: string): ReturnType<typeof invariants.state> & { destructive: boolean, field: boolean, leaves: boolean } | null;
};
