// Import this in a test file that waits with findBy… or waitFor. A part of the app that is
// loaded on demand can take longer than their default second on a busy machine. A wait ends as
// soon as its content is there, so only a test that fails takes longer.
import { configure } from '@testing-library/react';
import { vi } from 'vitest';

configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 30_000 });
