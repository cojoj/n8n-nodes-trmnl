import { isObject } from '../utils';
import { recipeSizes } from './markupSizes';
import { parseUniqueJsonObject } from './payload';

export const fileLimit = 10 * 1024 * 1024;
export const pluginFileNames = new Set([
	'settings.yml',
	...recipeSizes.map(({ value }) => value.slice('markup_'.length) + '.liquid'),
]);
export type PluginFiles = Record<string, string>;

export function pluginFiles(input: unknown): PluginFiles | undefined {
	if (!isObject(input)) return;
	const files: PluginFiles = {};
	let total = 0;
	for (const [name, text] of Object.entries(input)) {
		if (!pluginFileNames.has(name) || typeof text !== 'string' || text.includes('\0')) return;
		total += Buffer.byteLength(text);
		if (total > fileLimit || Buffer.from(text).toString() !== text) return;
		files[name] = text;
	}
	return files['settings.yml']?.trim() ? files : undefined;
}

export function importFiles(input: unknown) {
	const parsed = parseUniqueJsonObject(input, 'Files');
	return parsed.ok ? pluginFiles(parsed.value) : undefined;
}

export function verifiedFiles(expected: PluginFiles, settings: string, saved: PluginFiles) {
	// TRMNL serializes YAML again. Never use its acknowledgment as the expected input.
	const normalize = (yaml: string) => yaml.replace(/\r\n/g, '\n').replace(/^---\n/, '');
	return (
		settings === saved['settings.yml'] &&
		normalize(settings) === normalize(expected['settings.yml']) &&
		Object.keys(expected).length === Object.keys(saved).length &&
		Object.keys(expected).every((name) => name === 'settings.yml' || saved[name] === expected[name])
	);
}
