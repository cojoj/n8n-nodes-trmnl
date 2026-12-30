import type { IExecuteFunctions } from 'n8n-workflow';

export async function readBinaryInput(
	ctx: IExecuteFunctions,
	index: number,
	field: unknown,
	limit: number,
) {
	if (typeof field !== 'string' || !field.trim()) return;
	const binary = ctx.helpers.assertBinaryData(index, field);
	const size = binary.id
		? (binary.bytes ?? (await ctx.helpers.getBinaryMetadata(binary.id)).fileSize)
		: Buffer.byteLength(binary.data, 'base64');
	if (
		!Number.isSafeInteger(size) ||
		size <= 0 ||
		size > limit ||
		(binary.bytes !== undefined && binary.bytes !== size)
	)
		return;
	const bytes = await ctx.helpers.getBinaryDataBuffer(index, field);
	return bytes.length === size ? bytes : undefined;
}
