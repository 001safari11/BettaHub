// Self-check for the fish cut-out: node scripts/cutout.check.mjs
import assert from 'node:assert/strict';
import { cutOutPixels } from '../src/lib/cutout.js';

// 4x1 strip: black, JPEG noise, a dark-blue body pixel, a bright red fin pixel.
const px = new Uint8ClampedArray([0, 0, 0, 255, 8, 6, 10, 255, 10, 20, 60, 255, 220, 30, 40, 255]);
const box = cutOutPixels(px, 4, 1);
assert.equal(px[3], 0, 'black is see-through');
assert.equal(px[7], 0, 'JPEG noise is see-through');
assert.equal(px[11], 255, 'a dark body stays solid');
assert.deepEqual([px[8], px[9], px[10]], [10, 20, 60], 'a solid pixel keeps its colour');
assert.equal(px[15], 255, 'a bright fin is solid');
assert.deepEqual(box, { x0: 2, y0: 0, x1: 3, y1: 0 }, 'crop covers the fish only');
assert.equal(cutOutPixels(new Uint8ClampedArray([0, 0, 0, 255]), 1, 1), null, 'an all-black photo has no fish');
console.log('cutout: ok');
