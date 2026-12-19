import { useEffect, useState } from 'react';

// Fish photos are shot on pure black. Alpha comes from how bright a pixel is: black and JPEG noise turn
// clear, anything with colour is solid, with a soft ramp between. Colours are kept exactly as shot (the
// frame puts a dark stage behind the fish, so it looks as in the photo), and dark fish keep their bodies.
const LO = 0.05; // at or below this brightness: background (JPEG noise included)
const HI = 0.12; // at or above: solid fish (dark bodies stay solid)
const PAD = 0.04; // room left round the fish after cropping, as a share of its larger side

/** Turns RGBA pixels on black into a cut-out in place; returns the fish's bounding box, or null if none. */
export function cutOutPixels(data, width, height) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let i = 0; i < data.length; i += 4) {
    const m = Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    const t = Math.min(1, Math.max(0, (m - LO) / (HI - LO)));
    const a = t * t * (3 - 2 * t); // smoothstep: soft, clean edge
    data[i + 3] = Math.round(a * data[i + 3]);
    if (a > 0.5) {
      const p = i / 4, x = p % width, y = (p - x) / width;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

const cache = new Map();

/** A data URL of the photo cut out from its black background and cropped to the fish; the original URL if that fails. */
function cutOut(url) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((resolve) => {
      const img = new Image();
      img.onerror = () => resolve(url);
      img.onload = () => {
        try {
          const s = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          const g = c.getContext('2d', { willReadFrequently: true });
          g.drawImage(img, 0, 0, w, h);
          const px = g.getImageData(0, 0, w, h);
          const box = cutOutPixels(px.data, w, h);
          if (!box) return resolve(url);
          g.putImageData(px, 0, 0);
          const pad = Math.round(PAD * Math.max(box.x1 - box.x0, box.y1 - box.y0));
          const cx = Math.max(0, box.x0 - pad), cy = Math.max(0, box.y0 - pad);
          const cw = Math.min(w, box.x1 + pad + 1) - cx, ch = Math.min(h, box.y1 + pad + 1) - cy;
          const out = document.createElement('canvas');
          out.width = cw; out.height = ch;
          out.getContext('2d').drawImage(c, cx, cy, cw, ch, 0, 0, cw, ch);
          resolve(out.toDataURL('image/png')); // a data: URL: the site's CSP allows img-src data:, not blob:
        } catch {
          resolve(url); // a photo from another site without CORS can't be read: show it as it is
        }
      };
      img.src = url;
    }));
  }
  return cache.get(url);
}
const made = new Map(); // finished cut-outs, so a newly mounted fish shows at once instead of a frame later

/** The cut-out of a fish photo, or null while it is being made (about a frame per photo, once per page load). */
export function useCutout(url) {
  const [state, setState] = useState(() => ({ url, src: made.get(url) ?? null }));
  useEffect(() => {
    let live = true;
    if (url) cutOut(url).then((src) => { made.set(url, src); if (live) setState({ url, src }); });
    return () => { live = false; };
  }, [url]);
  return state.url === url ? state.src : (made.get(url) ?? null);
}
