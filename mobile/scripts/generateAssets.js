import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function createPng(width, height, getPixel) {
  // CRC table
  const crcTable = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xedb88320 ^ (c >>> 1);
      else c = c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const len = data.length;
    const buf = Buffer.alloc(12 + len);
    buf.writeUInt32BE(len, 0);
    buf.write(type, 4, 4, 'ascii');
    data.copy(buf, 8);
    const typeAndData = buf.subarray(4, 8 + len);
    buf.writeUInt32BE(crc32(typeAndData), 8 + len);
    return buf;
  }

  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // 8-bit
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0; // compression
  ihdrData[11] = 0; // filter
  ihdrData[12] = 0; // no interlace
  const ihdrChunk = makeChunk('IHDR', ihdrData);

  // Raw Image Data (Filter byte 0 at start of each scanline)
  const raw = Buffer.alloc(height * (1 + width * 4));
  let offset = 0;
  for (let y = 0; y < height; y++) {
    raw[offset++] = 0; // None filter
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = getPixel(x, y, width, height);
      raw[offset++] = r;
      raw[offset++] = g;
      raw[offset++] = b;
      raw[offset++] = a;
    }
  }

  // IDAT chunk
  const compressed = zlib.deflateSync(raw, { level: 6 });
  const idatChunk = makeChunk('IDAT', compressed);

  // IEND chunk
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

const assetsDir = path.resolve('mobile/assets');
if (!fs.existsSync(assetsDir)) {
  fs.mkdirSync(assetsDir, { recursive: true });
}

// Emergency Red Cross Icon with dark slate background
const iconPixel = (x, y, w, h) => {
  const cx = w / 2;
  const cy = h / 2;
  const armWidth = w * 0.18;
  const armLength = w * 0.35;

  // Background dark slate #0F172A
  let r = 15, g = 23, b = 42, a = 255;

  // Outer circular glow #DC2626
  const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
  const radius = w * 0.44;
  if (dist < radius) {
    r = 30; g = 41; b = 59; // Slate-800
  }

  // Red Cross #EF4444
  const inVerticalArm = Math.abs(x - cx) < armWidth && Math.abs(y - cy) < armLength;
  const inHorizontalArm = Math.abs(y - cy) < armWidth && Math.abs(x - cx) < armLength;
  if (inVerticalArm || inHorizontalArm) {
    r = 239; g = 68; b = 68; // Bright Emergency Red
  }

  return [r, g, b, a];
};

console.log('Generating mobile assets...');
fs.writeFileSync(path.join(assetsDir, 'icon.png'), createPng(512, 512, iconPixel));
fs.writeFileSync(path.join(assetsDir, 'adaptive-icon.png'), createPng(512, 512, iconPixel));
fs.writeFileSync(path.join(assetsDir, 'splash.png'), createPng(512, 512, iconPixel));
fs.writeFileSync(path.join(assetsDir, 'favicon.png'), createPng(48, 48, iconPixel));
console.log('Mobile assets successfully generated in mobile/assets!');

