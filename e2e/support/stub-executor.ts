// The stubbed executor for the smoke test: the local fake Piston from
// executor/dev (python and javascript through the local interpreters).
// NOT a sandbox. It listens on 127.0.0.1 only and runs the test's own code.

import { startFakePiston } from '../../executor/dev/fake-piston';
import { E2E_PISTON_PORT } from './env';

startFakePiston(E2E_PISTON_PORT).then((s) => console.log(`stub executor at ${s.url}`));
