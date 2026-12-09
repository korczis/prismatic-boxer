import { serve, type WorkerScope } from './demo-worker';

// The entry of the demo journal's worker (src/store/demo-client.ts starts it).
serve(self as unknown as WorkerScope);
