import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';
import { bookingSettings } from '../helpers/roomBooking';
import { requestAccountData } from '../transport';
import { accepted, nodeForError } from '../utils';
import { appTarget } from './app';

const maxBytes = 2 * 1024 * 1024;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Only identify the input format. TRMNL processes the original image bytes.
function supported(bytes: Buffer) {
	if (bytes.subarray(0, 8).equals(png))
		return bytes.length >= 33 && bytes.toString('latin1', 12, 16) === 'IHDR';
	if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return bytes.length > 4;
	let header = bytes
		.toString('utf8', 0, 4096)
		.trimStart()
		.replace(/^<\?xml\s[^?]*\?>\s*/, '');
	while (header.startsWith('<!--')) {
		const end = header.indexOf('-->', 4);
		if (end === -1) return false;
		header = header.slice(end + 3).trimStart();
	}
	return /^<svg[\s>]/.test(header);
}

async function logoInput(ctx: IExecuteFunctions, index: number) {
	const field = ctx.getNodeParameter('bookingLogoField', index, 'data');
	if (typeof field !== 'string' || !field.trim()) return;
	const binary = ctx.helpers.assertBinaryData(index, field);
	const size = binary.id
		? (binary.bytes ?? (await ctx.helpers.getBinaryMetadata(binary.id)).fileSize)
		: Buffer.byteLength(binary.data, 'base64');
	if (
		!Number.isSafeInteger(size) ||
		size <= 0 ||
		size > maxBytes ||
		(binary.bytes !== undefined && binary.bytes !== size)
	)
		return;
	const bytes = await ctx.helpers.getBinaryDataBuffer(index, field);
	if (bytes.length !== size || !supported(bytes)) return;
	return bytes.toString('base64');
}

const confirms = {
	uploadLogo: 'confirmUploadLogo',
	uploadColorLogo: 'confirmUploadColorLogo',
	removeLogo: 'confirmRemoveLogo',
	removeColorLogo: 'confirmRemoveColorLogo',
};

export async function changeBookingLogo(
	ctx: IExecuteFunctions,
	itemIndex: number,
	operation: keyof typeof confirms,
): Promise<IDataObject> {
	const node = ctx.getNode();
	const fail = (message: string) =>
		new NodeOperationError(nodeForError(node), message, { itemIndex });
	if (node.retryOnFail) throw fail('Turn off Retry On Fail before changing a company logo.');
	if (node.parameters[confirms[operation]] !== true)
		throw fail('Confirm the selected company logo change first.');
	const id = appTarget(ctx, itemIndex, 'appInstallationId');
	const color = operation === 'uploadColorLogo' || operation === 'removeColorLogo';
	const remove = operation === 'removeColorLogo' || operation === 'removeLogo';
	const field = color ? 'color_company_logo' : 'company_logo';
	let image: string | undefined;
	if (!remove) {
		try {
			image = await logoInput(ctx, itemIndex);
		} catch {
			throw fail('Could not read the logo from the input binary field.');
		}
		if (!image) throw fail('Supply a PNG, JPEG or SVG logo up to 2 MiB in the input binary field.');
	}
	return requestAccountData(
		ctx,
		{
			method: remove ? 'DELETE' : 'PUT',
			url: '/api/apps/room_booking/' + id + '/settings/' + field,
			...(remove ? {} : { body: { image_base64: image } }),
			ignoreHttpStatusErrors: true,
		},
		{
			itemIndex,
			operation,
			resource: 'roomBooking',
			target: 'room booking installation',
			write: true,
			operationLabel: remove ? 'removing a company logo' : 'uploading a company logo',
		},
		(status, data, body) => {
			const result = { id, operation, success: true };
			if (remove) return status === 204 && (body == null || body === '') ? result : undefined;
			if (status !== 200 || !accepted(body)) return;
			const settings: IDataObject | undefined = bookingSettings(data);
			return settings?.[field + '_attached'] === true ? result : undefined;
		},
	);
}
