import { describe } from 'vitest';
import { sweepShard } from './prototype-key-sweep';

// diagrammo/diagrammo#3523 — shard 4 of 4 of the prototype-key sweep
// (prototype-key-sweep.ts).
describe('Object.prototype keys as words (#3523), shard 4', () => {
  sweepShard(3, 4);
});
