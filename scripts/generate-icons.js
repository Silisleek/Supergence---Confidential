import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const resourcesDir = path.join(rootDir, 'resources');
const logoSourcePath = path.join(rootDir, 'client', 'images', 'supergence-logo.png');

if (!fs.existsSync(resourcesDir)) {
  fs.mkdirSync(resourcesDir, { recursive: true });
}

// Helper to construct a multi-resolution ICO file from PNG buffers
function createIcoBuffer(pngBuffers) {
  // pngBuffers: array of { width, height, buffer }
  const count = pngBuffers.length;
  const headerSize = 6;
  const dirEntrySize = 16;
  const dirSize = headerSize + count * dirEntrySize;

  let currentOffset = dirSize;
  const entries = [];

  for (const item of pngBuffers) {
    const { width, height, buffer } = item;
    const size = buffer.length;
    entries.push({
      width: width >= 256 ? 0 : width,
      height: height >= 256 ? 0 : height,
      colorCount: 0,
      reserved: 0,
      planes: 1,
      bitCount: 32,
      bytesInRes: size,
      imageOffset: currentOffset,
      buffer,
    });
    currentOffset += size;
  }

  const icoBuffer = Buffer.alloc(currentOffset);

  // Write ICO Header
  icoBuffer.writeUInt16LE(0, 0); // Reserved
  icoBuffer.writeUInt16LE(1, 2); // 1 = Icon
  icoBuffer.writeUInt16LE(count, 4); // Number of images

  // Write Directory Entries
  let entryPos = headerSize;
  for (const entry of entries) {
    icoBuffer.writeUInt8(entry.width, entryPos + 0);
    icoBuffer.writeUInt8(entry.height, entryPos + 1);
    icoBuffer.writeUInt8(entry.colorCount, entryPos + 2);
    icoBuffer.writeUInt8(entry.reserved, entryPos + 3);
    icoBuffer.writeUInt16LE(entry.planes, entryPos + 4);
    icoBuffer.writeUInt16LE(entry.bitCount, entryPos + 6);
    icoBuffer.writeUInt32LE(entry.bytesInRes, entryPos + 8);
    icoBuffer.writeUInt32LE(entry.imageOffset, entryPos + 12);
    entryPos += dirEntrySize;
  }

  // Write Image Buffers
  for (const entry of entries) {
    entry.buffer.copy(icoBuffer, entry.imageOffset);
  }

  return icoBuffer;
}

async function main() {
  if (!fs.existsSync(logoSourcePath)) {
    throw new Error(`Real Supergence logo not found at ${logoSourcePath}`);
  }
  console.log('Generating Supergence high-resolution icon set from real logo...');
  const logoBuffer = fs.readFileSync(logoSourcePath);

  // 1. Generate master 512x512 PNG
  const png512 = await sharp(logoBuffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(resourcesDir, 'icon.png'), png512);
  console.log('✓ Created resources/icon.png (512x512)');

  // 2. Generate multi-resolution PNG buffers for ICO
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const pngBuffers = [];

  for (const sz of sizes) {
    const buf = await sharp(logoBuffer)
      .resize(sz, sz, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    pngBuffers.push({ width: sz, height: sz, buffer: buf });
  }

  // 3. Assemble Windows ICO
  const icoBuffer = createIcoBuffer(pngBuffers);
  fs.writeFileSync(path.join(resourcesDir, 'icon.ico'), icoBuffer);
  console.log(`✓ Created resources/icon.ico (${sizes.join('x, ')}x)`);

  console.log('Icon generation completed successfully!');
}

main().catch((err) => {
  console.error('Failed to generate icons:', err);
  process.exit(1);
});
