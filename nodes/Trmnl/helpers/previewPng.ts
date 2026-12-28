// PNG checksums cover the chunk type and payload. The n8n Cloud import list
// excludes node:zlib, so use the PNG specification's CRC-32 table algorithm.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
	for (let bit = 0; bit < 8; bit++) {
		value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
	}
	return value;
});

function validChecksum(image: Buffer, start: number, end: number): boolean {
	let crc = 0xffffffff;
	for (let pos = start; pos < end; pos++) {
		crc = (crc >>> 8) ^ crcTable[(crc ^ image[pos]) & 0xff];
	}
	return ~crc >>> 0 === image.readUInt32BE(end);
}

// Validate the container without inflating the pixel data in the workflow.
export function decodePreviewPng(value: unknown): Buffer | undefined {
	if (typeof value !== 'string' || !value.startsWith('iVBORw0KGgo')) return;
	const image = Buffer.from(value, 'base64');
	// Buffer.from silently ignores invalid base64 characters.
	if (image.toString('base64') !== value) return;
	let hasPixels = false;
	for (let offset = 8; offset + 12 <= image.length;) {
		const length = image.readUInt32BE(offset);
		const end = offset + 8 + length;
		if (end + 4 > image.length || !validChecksum(image, offset + 4, end)) return;
		const type = image.toString('latin1', offset + 4, offset + 8);
		if (offset === 8) {
			if (type !== 'IHDR' || length !== 13 || !image.readUInt32BE(16) || !image.readUInt32BE(20))
				return;
		} else if (type === 'IHDR') return;
		if (type === 'IDAT' && length > 0) hasPixels = true;
		if (type === 'IEND') {
			return hasPixels && length === 0 && end + 4 === image.length ? image : undefined;
		}
		offset = end + 4;
	}
	return undefined;
}
