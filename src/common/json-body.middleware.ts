import { json } from 'express';

/** Contract: bodies over 32 KB are a 413. Errors thrown here reach the global exception filter. */
export const jsonBodyMiddleware = json({ limit: '32kb', type: 'application/json' });
