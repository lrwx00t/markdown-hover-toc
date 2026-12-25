import { createController } from './controller.ts';

// Guards against the script being evaluated twice in one page: the newest instance replaces the previous one.
const instanceKey = Symbol.for('markdown-hover-toc');
const page = window as unknown as Record<symbol, { dispose(): void } | undefined>;

page[instanceKey]?.dispose();
page[instanceKey] = createController(window);
