import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { isTimestamp } from '../helpers/diagnostics';
import { nonEmpty } from '../helpers/discovery';
import { requestAccountData } from '../transport';
import { accepted, getNumericId, nodeForError } from '../utils';
import { readBinaryInput } from './binaryInput';

const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
// Check signatures before transfer. TRMNL validates and decodes the original bytes.
function supported(bytes: Buffer) {
	if (bytes.subarray(0, 8).equals(png))
		return (
			bytes.length > 45 &&
			bytes.readUInt32BE(8) === 13 &&
			bytes.toString('latin1', 12, 16) === 'IHDR' &&
			bytes.readUInt32BE(16) > 0 &&
			bytes.readUInt32BE(20) > 0 &&
			bytes.indexOf('IEND', 33, 'latin1') >= 0
		);
	if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
		return bytes.length > 6 && bytes.indexOf(Buffer.from([255, 217]), 4) >= 0;
	return (
		bytes.length > 20 &&
		bytes.toString('latin1', 0, 4) === 'RIFF' &&
		bytes.readUInt32LE(4) === bytes.length - 8 &&
		bytes.readUInt32LE(16) > 0 &&
		bytes.readUInt32LE(16) <= bytes.length - 20 &&
		bytes.toString('latin1', 8, 12) === 'WEBP' &&
		['VP8 ', 'VP8L', 'VP8X'].includes(bytes.toString('latin1', 12, 16))
	);
}
export async function uploadImage(ctx: IExecuteFunctions, itemIndex: number): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before uploading an image.');
	if (node.parameters.confirmUploadImage !== true)
		throw fail('Confirm the upload after checking which devices can display this image.');
	let id: number;
	try {
		id = getNumericId(ctx, itemIndex, 'pluginSettingId');
	} catch {
		throw fail('Supply a positive numeric Plugin Setting ID for this item.');
	}
	let image: Buffer | undefined;
	try {
		image = await readBinaryInput(
			ctx,
			itemIndex,
			ctx.getNodeParameter('imageBinaryProperty', itemIndex, 'data'),
			10 * 1024 * 1024,
		);
	} catch {
		throw fail('Could not read the image from the input binary field.');
	}
	if (!image || !supported(image))
		throw fail('Supply a PNG, JPEG or WebP file up to 10 MiB. Check the device size limit.');
	const operation = 'uploadImage';
	return requestAccountData(
		ctx,
		{
			method: 'POST',
			url: '/api/plugin_settings/' + id + '/image',
			body: { image_base64: image.toString('base64') },
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'pluginSetting',
			target: 'Plugin Setting',
			write: true,
			operationLabel: 'uploading a Webhook Image',
		},
		(status, data, body) => {
			if (status !== 200 || !accepted(body) || !accepted(data) || !nonEmpty(data.message)) return;
			const { next_check_in_at: next, following_check_in_at: following } = data;
			if (next != null && !isTimestamp(next)) return;
			if (
				following != null &&
				(!next || !isTimestamp(following) || Date.parse(following) <= Date.parse(next))
			)
				return;
			return {
				operation,
				success: true,
				id,
				...(next ? { next_check_in_at: next } : {}),
				...(following ? { following_check_in_at: following } : {}),
			};
		},
	);
}
