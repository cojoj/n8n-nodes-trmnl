// PNG and ZIP both use CRC-32. The n8n Cloud import list excludes node:zlib.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
	for (let bit = 0; bit < 8; bit++) {
		value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
	}
	return value;
});

export function crc32(bytes: Buffer): number {
	let crc = 0xffffffff;
	for (const byte of bytes) {
		crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
	}
	return ~crc >>> 0;
}
