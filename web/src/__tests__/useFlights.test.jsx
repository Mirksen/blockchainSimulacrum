// @vitest-environment jsdom
import process from 'node:process';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useFlights } from '../components/workbench/useFlights';

const late = vi.hoisted(() => { let arrive; return { module: new Promise((done) => { arrive = done; }), arrive: (it) => arrive(it) }; });
vi.mock('../components/workbench/flightClock', () => late.module);

function Simulator() {
  useFlights({ subscribe: () => () => {} }, null);
  return null;
}

afterEach(() => { vi.unstubAllGlobals(); cleanup(); });

it('the animation arrives after the visitor left: nothing touches the page any more', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const lost = vi.fn();
  process.on('unhandledRejection', lost);
  const { unmount } = render(<Simulator />);
  unmount();
  vi.stubGlobal('document', undefined);
  late.arrive({ flightClock: vi.fn() });
  await vi.dynamicImportSettled();
  await new Promise((done) => setTimeout(done));
  process.off('unhandledRejection', lost);
  expect(lost).not.toHaveBeenCalled();
});
