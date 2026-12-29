export const previewSizes = [
	{ name: 'Full', value: 'markup_full' },
	{ name: 'Half Horizontal', value: 'markup_half_horizontal' },
	{ name: 'Half Vertical', value: 'markup_half_vertical' },
	{ name: 'Quadrant', value: 'markup_quadrant' },
];

export const recipeSizes = [...previewSizes, { name: 'Shared', value: 'markup_shared' }];

export const versionSizes = [
	...recipeSizes,
	{ name: 'Tidbyt Canvas', value: 'tidbyt_canvas' },
	{ name: 'Transform JavaScript', value: 'transform_js' },
	{ name: 'Vestaboard Canvas', value: 'vestaboard_canvas' },
	{ name: 'Vestaboard Note Canvas', value: 'vestaboard_note_canvas' },
];
