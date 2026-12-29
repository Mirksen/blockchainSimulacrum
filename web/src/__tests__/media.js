// No media query matches in a unit test unless the test says so (hooks/media.js). Since version 31
// jsdom answers them itself, for a window 1024 px wide, and dialogs open that no test asked for.
if (globalThis.window) Reflect.deleteProperty(globalThis, 'matchMedia');
