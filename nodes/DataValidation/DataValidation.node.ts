import {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeOperationError,
} from 'n8n-workflow';
import Ajv, { ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';

export class DataValidation implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Data Validation',
		name: 'dataValidation',
		icon: 'fa:check-circle',
		group: ['transform'],
		version: 1,
		description: 'Validate JSON data against a JSON Schema using Ajv',
		defaults: {
			name: 'Data Validation',
		},
		inputs: ['main'],
		outputs: ['main', 'main'],
		outputNames: ['Valid Items', 'Invalid Items'],
		properties: [
			{
				displayName: 'JSON Schema',
				name: 'jsonSchema',
				type: 'json',
				default: `{
  "type": "object",
  "properties": {
    "id": { "type": "integer" },
    "name": { "type": "string" },
    "email": { "type": "string", "format": "email" },
    "isActive": { "type": "boolean" },
    "roles": {
      "type": "array",
      "items": { "type": "string" }
    },
    "address": {
      "type": "object",
      "properties": {
        "street": { "type": "string" },
        "city": { "type": "string" }
      }
    }
  },
  "required": ["id", "name", "email"]
}`,
				description: 'JSON Schema to validate against (Ajv format)',
				required: true,
			},
			{
				displayName: 'Validation Mode',
				name: 'validationMode',
				type: 'options',
				options: [
					{
						name: 'Strict',
						value: 'strict',
						description: 'No type coercion - data must match schema exactly',
					},
					{
						name: 'Lenient',
						value: 'lenient',
						description: 'Enable type coercion (e.g., "42" → 42)',
					},
				],
				default: 'strict',
				description: 'How strictly to validate data types',
			},
			{
				displayName: 'On Validation Error',
				name: 'onValidationError',
				type: 'options',
				options: [
					{
						name: 'Route to Invalid Output',
						value: 'route',
						description: 'Send invalid items to second output',
					},
					{
						name: 'Stop Workflow',
						value: 'stop',
						description: 'Stop execution and throw error',
					},
				],
				default: 'route',
				description: 'What to do when validation fails',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const validItems: INodeExecutionData[] = [];
		const invalidItems: INodeExecutionData[] = [];

		const jsonSchemaString = this.getNodeParameter('jsonSchema', 0) as string;
		const validationMode = this.getNodeParameter('validationMode', 0) as string;
		const onValidationError = this.getNodeParameter('onValidationError', 0) as string;

		let schema: object;
		try {
			schema = typeof jsonSchemaString === 'string'
				? JSON.parse(jsonSchemaString)
				: jsonSchemaString;
		} catch (error) {
			throw new NodeOperationError(
				this.getNode(),
				`Invalid JSON Schema: ${error instanceof Error ? error.message : 'Unknown error'}`,
			);
		}

		const ajv = new Ajv({
			coerceTypes: validationMode === 'lenient',
			allErrors: true,
			strict: false,
		});
		addFormats(ajv);

		let validate: ValidateFunction;
		try {
			validate = ajv.compile(schema);
		} catch (error) {
			throw new NodeOperationError(
				this.getNode(),
				`Failed to compile JSON Schema: ${error instanceof Error ? error.message : 'Unknown error'}`,
			);
		}

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			const item = items[itemIndex];
			const dataToValidate = item.json;

			const isValid = validate(dataToValidate);

			if (isValid) {
				validItems.push(item);
			} else {
				if (onValidationError === 'stop') {
					const errorMessages = validate.errors
						?.map((err) => `${err.instancePath || '/'} ${err.message}`)
						.join(', ');
					throw new NodeOperationError(
						this.getNode(),
						`Validation failed for item ${itemIndex}: ${errorMessages}`,
						{ itemIndex },
					);
				}

				const errorDetails = validate.errors?.map((err) => ({
					path: err.instancePath || '/',
					message: err.message,
					keyword: err.keyword,
					params: err.params,
				}));

				invalidItems.push({
					json: {
						...(typeof dataToValidate === 'object' && dataToValidate !== null ? dataToValidate : {}),
						_validationErrors: errorDetails,
					},
					pairedItem: { item: itemIndex },
				});
			}
		}

		return [validItems, invalidItems];
	}
}
