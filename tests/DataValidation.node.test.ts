import { IExecuteFunctions, INode, INodeExecutionData, NodeOperationError } from 'n8n-workflow';
import { DataValidation } from '../nodes/DataValidation/DataValidation.node';

describe('DataValidation Node', () => {
	let dataValidation: DataValidation;
	let mockExecuteFunctions: IExecuteFunctions;
	let mockNode: INode;

	beforeEach(() => {
		dataValidation = new DataValidation();
		mockNode = {
			id: 'test-node-id',
			name: 'Data Validation',
			type: 'n8n-nodes-base.dataValidation',
			typeVersion: 1,
			position: [0, 0],
			parameters: {},
		};

		mockExecuteFunctions = {
			getNode: () => mockNode,
			getInputData: jest.fn(),
			getNodeParameter: jest.fn(),
		} as unknown as IExecuteFunctions;
	});

	describe('Valid and Invalid Items Routing', () => {
		it('should route valid items to output 1 and invalid items to output 2', async () => {
			const inputData: INodeExecutionData[] = [
				{ json: { name: 'Alice', age: 30 } },
				{ json: { name: 'Bob', age: 'invalid' } },
				{ json: { name: 'Charlie', age: 25 } },
				{ json: { age: 40 } },
			];

			const schema = {
				type: 'object',
				properties: {
					name: { type: 'string' },
					age: { type: 'number' },
				},
				required: ['name'],
			};

			(mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
			(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param: string) => {
				if (param === 'jsonSchema') return JSON.stringify(schema);
				if (param === 'validationMode') return 'strict';
				if (param === 'onValidationError') return 'route';
				return undefined;
			});

			const result = await dataValidation.execute.call(mockExecuteFunctions);

			expect(result).toHaveLength(2);
			expect(result[0]).toHaveLength(2);
			expect(result[1]).toHaveLength(2);

			expect(result[0][0].json).toEqual({ name: 'Alice', age: 30 });
			expect(result[0][1].json).toEqual({ name: 'Charlie', age: 25 });

			expect(result[1][0].json).toHaveProperty('_validationErrors');
			expect(result[1][1].json).toHaveProperty('_validationErrors');
		});
	});

	describe('Lenient Mode Type Coercion', () => {
		it('should convert string to number in lenient mode', async () => {
			const inputData: INodeExecutionData[] = [
				{ json: { name: 'Alice', age: '30' } },
				{ json: { name: 'Bob', age: '25' } },
			];

			const schema = {
				type: 'object',
				properties: {
					name: { type: 'string' },
					age: { type: 'number' },
				},
				required: ['name', 'age'],
			};

			(mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
			(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param: string) => {
				if (param === 'jsonSchema') return JSON.stringify(schema);
				if (param === 'validationMode') return 'lenient';
				if (param === 'onValidationError') return 'route';
				return undefined;
			});

			const result = await dataValidation.execute.call(mockExecuteFunctions);

			expect(result[0]).toHaveLength(2);
			expect(result[1]).toHaveLength(0);
			expect(result[0][0].json.age).toBe(30);
			expect(result[0][1].json.age).toBe(25);
		});

		it('should fail in strict mode with string instead of number', async () => {
			const inputData: INodeExecutionData[] = [
				{ json: { name: 'Alice', age: '30' } },
			];

			const schema = {
				type: 'object',
				properties: {
					name: { type: 'string' },
					age: { type: 'number' },
				},
			};

			(mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
			(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param: string) => {
				if (param === 'jsonSchema') return JSON.stringify(schema);
				if (param === 'validationMode') return 'strict';
				if (param === 'onValidationError') return 'route';
				return undefined;
			});

			const result = await dataValidation.execute.call(mockExecuteFunctions);

			expect(result[0]).toHaveLength(0);
			expect(result[1]).toHaveLength(1);
			expect(result[1][0].json).toHaveProperty('_validationErrors');
		});
	});

	describe('Stop Workflow on Error', () => {
		it('should throw error and stop workflow when stop mode is enabled', async () => {
			const inputData: INodeExecutionData[] = [
				{ json: { name: 'Alice', age: 30 } },
				{ json: { age: 40 } },
			];

			const schema = {
				type: 'object',
				properties: {
					name: { type: 'string' },
					age: { type: 'number' },
				},
				required: ['name'],
			};

			(mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
			(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param: string) => {
				if (param === 'jsonSchema') return JSON.stringify(schema);
				if (param === 'validationMode') return 'strict';
				if (param === 'onValidationError') return 'stop';
				return undefined;
			});

			await expect(
				dataValidation.execute.call(mockExecuteFunctions)
			).rejects.toThrow(NodeOperationError);
		});
	});

	describe('Invalid Schema Handling', () => {
		it('should throw error for invalid JSON schema', async () => {
			const inputData: INodeExecutionData[] = [
				{ json: { name: 'Alice' } },
			];

			(mockExecuteFunctions.getInputData as jest.Mock).mockReturnValue(inputData);
			(mockExecuteFunctions.getNodeParameter as jest.Mock).mockImplementation((param: string) => {
				if (param === 'jsonSchema') return 'invalid json';
				if (param === 'validationMode') return 'strict';
				if (param === 'onValidationError') return 'route';
				return undefined;
			});

			await expect(
				dataValidation.execute.call(mockExecuteFunctions)
			).rejects.toThrow(NodeOperationError);
		});
	});
});
