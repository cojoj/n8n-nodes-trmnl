// Match the raw value. URL parsers can normalize traversal, ports and credentials.
export function isAsyncCallbackUrl(value: unknown): value is string {
	return (
		typeof value === 'string' &&
		/^https:\/\/trmnl\.com\/api\/async_callbacks\/[A-Za-z0-9_-]+\?v=[0-9]+$/.test(value)
	);
}
