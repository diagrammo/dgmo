import { describe } from 'vitest';
import { sweepShard } from './prototype-key-sweep';

// diagrammo/diagrammo#3523 — shard 3 of 4 of the prototype-key sweep
// (prototype-key-sweep.ts).
describe('Object.prototype keys as words (#3523), shard 3', () => {
  sweepShard(2, 4);
});
