// What the shortcuts and start files run. Whatever goes wrong with the buddy, T3 Code still opens.
import { spawn } from 'node:child_process';

delete process.env.ELECTRON_RUN_AS_NODE; // or T3 Code would open as Node too

import('./buddy.mjs')
  .catch(async () => {
    if (process.argv[2] !== 'swap') spawn(process.execPath, { detached: true, stdio: 'ignore' }).unref();
    const { update } = await import('./update.mjs');
    await update(import.meta.dirname); // a newer version may have the fix
  })
  .catch(() => {});
