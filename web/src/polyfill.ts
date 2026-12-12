// gno.land's JS client signs with Node's Buffer; browsers don't have one.
import { Buffer } from 'buffer';
(globalThis as unknown as { Buffer: typeof Buffer }).Buffer ??= Buffer;
