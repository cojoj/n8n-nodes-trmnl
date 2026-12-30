import { crc32 } from './crc32';
import { fileLimit, pluginFileNames, pluginFiles, type PluginFiles } from './pluginFiles';

// Limit actual inflation even if a ZIP entry understates its uncompressed size.
async function inflate(bytes: Buffer, size: number) {
	const reader = new Blob([new Uint8Array(bytes)])
		.stream()
		.pipeThrough(new DecompressionStream('deflate-raw'))
		.getReader();
	const output = Buffer.alloc(size);
	let offset = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return offset === size ? output : undefined;
		if (offset + value.length > size) {
			await reader.cancel();
			return;
		}
		output.set(value, offset);
		offset += value.length;
	}
}

// Only the flat ZIP format used by TRMNL. Never extract paths to disk.
// Require agreement between the local entries and the central directory.
export async function archiveFiles(zip: Buffer): Promise<PluginFiles | undefined> {
	if (!Buffer.isBuffer(zip) || zip.length < 22 || zip.length > fileLimit) return;
	const end = zip.length - 22;
	if (
		zip.readUInt32LE(end) !== 0x06054b50 ||
		zip.readUInt32LE(end + 4) !== 0 ||
		zip.readUInt16LE(end + 20) !== 0
	)
		return;
	const count = zip.readUInt16LE(end + 10);
	const directory = zip.readUInt32LE(end + 16);
	if (
		!count ||
		count > pluginFileNames.size ||
		count !== zip.readUInt16LE(end + 8) ||
		directory + zip.readUInt32LE(end + 12) !== end
	)
		return;
	let pos = directory;
	let local = 0;
	let total = 0;
	const files: PluginFiles = {};
	for (let i = 0; i < count; i++) {
		if (
			pos + 46 > end ||
			zip.readUInt32LE(pos) !== 0x02014b50 ||
			local + 30 > directory ||
			zip.readUInt32LE(local) !== 0x04034b50
		)
			return;
		const flags = zip.readUInt16LE(pos + 8);
		const method = zip.readUInt16LE(pos + 10);
		const checksum = zip.readUInt32LE(pos + 16);
		let compressed = zip.readUInt32LE(pos + 20);
		let size = zip.readUInt32LE(pos + 24);
		const length = zip.readUInt16LE(pos + 28);
		const kind = zip.readUInt32LE(pos + 38) >>> 28;
		const extra = pos + 46 + length;
		const localExtra = local + 30 + length;
		const centralEnd = extra + zip.readUInt16LE(pos + 30);
		const start = localExtra + zip.readUInt16LE(local + 28);
		if (centralEnd > end || start > directory) return;
		// TRMNL uses a ZIP64 size pair even for small files. Require identical
		// values in both headers and reject sizes that need the high word.
		if (compressed === 0xffffffff || size === 0xffffffff) {
			if (
				compressed !== 0xffffffff ||
				size !== 0xffffffff ||
				centralEnd - extra !== 20 ||
				start - localExtra !== 20 ||
				!zip.subarray(extra, centralEnd).equals(zip.subarray(localExtra, start)) ||
				zip.readUInt16LE(extra) !== 1 ||
				zip.readUInt16LE(extra + 2) !== 16 ||
				zip.readUInt32LE(extra + 8) !== 0 ||
				zip.readUInt32LE(extra + 16) !== 0
			)
				return;
			size = zip.readUInt32LE(extra + 4);
			compressed = zip.readUInt32LE(extra + 12);
		} else if (centralEnd !== extra || start !== localExtra) return;
		total += size;
		if (
			total > fileLimit ||
			flags & ~(method === 8 ? 0x806 : 0x800) ||
			(method !== 0 && method !== 8) ||
			(kind !== 0 && kind !== 8) ||
			zip.readUInt32LE(pos + 38) & 0x10 ||
			zip.readUInt16LE(pos + 34) !== 0 ||
			zip.readUInt32LE(pos + 42) !== local ||
			!zip.subarray(pos + 6, pos + 30).equals(zip.subarray(local + 4, local + 28))
		)
			return;
		const name = zip.toString('latin1', pos + 46, pos + 46 + length);
		if (
			!pluginFileNames.has(name) ||
			files[name] !== undefined ||
			zip.toString('latin1', local + 30, local + 30 + length) !== name
		)
			return;
		local = start + compressed;
		pos = centralEnd + zip.readUInt16LE(pos + 32);
		if (local > directory || pos > end) return;
		const bytes = zip.subarray(start, local);
		let data: Buffer | undefined;
		try {
			data = method === 0 ? bytes : await inflate(bytes, size);
		} catch {
			return;
		}
		if (!data || data.length !== size || crc32(data) !== checksum) return;
		const text = data.toString('utf8');
		if (!Buffer.from(text).equals(data)) return;
		files[name] = text;
	}
	if (local !== directory || pos !== end) return;
	return pluginFiles(files);
}

export function archiveRequest(zip: Buffer) {
	// n8n accepts a Buffer body. Never use an input filename in a multipart header.
	let boundary = '----n8n-trmnl-archive';
	while (zip.includes(boundary)) {
		if (boundary.length >= 70) return;
		boundary += 'x';
	}
	return {
		headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary },
		body: Buffer.concat([
			Buffer.from(
				'--' +
					boundary +
					'\r\nContent-Disposition: form-data; name="file"; filename="plugin.zip"\r\nContent-Type: application/zip\r\n\r\n',
			),
			zip,
			Buffer.from('\r\n--' + boundary + '--\r\n'),
		]),
	};
}
