import type { INodeProperties } from 'n8n-workflow';

export const bookingCollectionProperties: INodeProperties[] = [
	{
		displayName: 'Collection Fields',
		name: 'bookingCollectionFields',
		type: 'collection',
		default: {},
		placeholder: 'Add Field',
		displayOptions: {
			show: { resource: ['roomBooking'], operation: ['createCollection', 'updateCollection'] },
		},
		description:
			'New collections require Name and Calendar IDs. Supplying Calendar IDs replaces all members on update.',
		options: [
			{
				displayName: 'Calendar IDs',
				name: 'calendarIds',
				type: 'string',
				default: '',
				description:
					'All calendar IDs for the collection, separated by commas, for example ical:12, google:3',
			},
			{
				displayName: 'Collection Type',
				name: 'collectionType',
				type: 'options',
				default: 'rooms',
				options: [
					{ name: 'Any', value: 'any' },
					{ name: 'Desk Pools', value: 'desk_pools' },
					{ name: 'Desks', value: 'desks' },
					{ name: 'Equipment', value: 'equipment' },
					{ name: 'Other', value: 'other' },
					{ name: 'Parking Spaces', value: 'parking_spaces' },
					{ name: 'People', value: 'people' },
					{ name: 'Rooms', value: 'rooms' },
					{ name: 'Spaces', value: 'spaces' },
					{ name: 'Vehicles', value: 'vehicles' },
				],
			},
			{
				displayName: 'Display Layout',
				name: 'layout',
				type: 'options',
				default: 'list',
				options: [
					{ name: 'Grid', value: 'grid' },
					{ name: 'List', value: 'list' },
				],
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Collection name. Required for creation.',
			},
			{
				displayName: 'Show Booking QR Code',
				name: 'showQr',
				type: 'boolean',
				default: false,
				description: 'Whether to show a booking QR code',
			},
			{
				displayName: 'Show Company Logo',
				name: 'showLogo',
				type: 'boolean',
				default: true,
				description: 'Whether to show the company logo',
			},
		],
	},
	{
		displayName: 'Confirm Collection Creation',
		name: 'confirmCreateCollection',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['roomBooking'], operation: ['createCollection'] } },
		description: 'Whether to create a calendar collection for each input item',
	},
	{
		displayName: 'Confirm Collection Update',
		name: 'confirmUpdateCollection',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['roomBooking'], operation: ['updateCollection'] } },
		description:
			'Whether to update this collection. Supplying Calendar IDs replaces the entire membership and can change billing for assigned screens.',
	},
	{
		displayName: 'Confirm Collection Deletion',
		name: 'confirmDeleteCollection',
		type: 'boolean',
		default: false,
		noDataExpression: true,
		displayOptions: { show: { resource: ['roomBooking'], operation: ['deleteCollection'] } },
		description:
			'Whether to remove this collection from all devices. The calendars remain installed.',
	},
];
