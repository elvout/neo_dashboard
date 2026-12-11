// Minimal CBOR decoder (RFC 8949) for the subset rosbridge emits with
// compression "cbor": definite-length maps, arrays, text and byte strings,
// integers, floats (16/32/64), booleans and null. Byte strings decode to
// Uint8Array views over the input buffer. Tags are skipped.

export function decodeCbor(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const utf8 = new TextDecoder();
  let pos = 0;

  function length(info) {
    if (info < 24) return info;
    if (info === 24) return view.getUint8(pos++);
    if (info === 25) return view.getUint16((pos += 2) - 2);
    if (info === 26) return view.getUint32((pos += 4) - 4);
    if (info === 27) return Number(view.getBigUint64((pos += 8) - 8));
    throw new Error(`CBOR: unsupported additional info ${info}`);
  }

  function item() {
    const initial = bytes[pos++];
    const major = initial >> 5;
    const info = initial & 0x1f;
    switch (major) {
      case 0: return length(info);
      case 1: return -1 - length(info);
      case 2: { const n = length(info); return bytes.subarray(pos, (pos += n)); }
      case 3: { const n = length(info); return utf8.decode(bytes.subarray(pos, (pos += n))); }
      case 4: { const n = length(info); const out = new Array(n); for (let i = 0; i < n; i++) out[i] = item(); return out; }
      case 5: { const n = length(info); const out = {}; for (let i = 0; i < n; i++) { const k = item(); out[k] = item(); } return out; }
      case 6: length(info); return item(); // tag: ignore, return content
      case 7:
        switch (info) {
          case 20: return false;
          case 21: return true;
          case 22: case 23: return null;
          case 25: return float16(view.getUint16((pos += 2) - 2));
          case 26: return view.getFloat32((pos += 4) - 4);
          case 27: return view.getFloat64((pos += 8) - 8);
          default: throw new Error(`CBOR: unsupported simple value ${info}`);
        }
    }
  }

  return item();
}

function float16(h) {
  const sign = h & 0x8000 ? -1 : 1;
  const exp = (h >> 10) & 0x1f;
  const frac = h & 0x3ff;
  if (exp === 0) return sign * 2 ** -14 * (frac / 1024);
  if (exp === 31) return frac ? NaN : sign * Infinity;
  return sign * 2 ** (exp - 15) * (1 + frac / 1024);
}
