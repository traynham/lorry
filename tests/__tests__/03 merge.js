import { describe, expect, beforeEach, it } from '@jest/globals'

import Lorry from '../../src/lorry.js'

describe('Merge', () => {

	let lorry
  
	beforeEach(() => {
		lorry = new Lorry()
	})

	it('should merge correctly', () => {
		lorry.Merge({key1: 'value1'})
		expect(lorry.key1).toBe('value1')
		lorry.Merge({key2: 'value2'})
		expect(lorry.key2).toBe('value2')
	})
	
	it('should merge correctly with deeper objects', () => {
		lorry.Merge({key1: 'value1'})
		expect(lorry.key1).toBe('value1')
		lorry.Merge({key2: 'value2', key3: {one: 'won', two: 'too'}})
		expect(lorry.key2).toBe('value2')
		expect(lorry.key3).toStrictEqual({one: 'won', two: 'too'})
	})

	it('leaves existing data in place when merging null', () => {
		lorry.Merge({ title: 'Draft' })
		lorry.Merge(null)

		expect(lorry.title).toBe('Draft')
	})

	it('passes null and arrays through the object cleanup helper unchanged', () => {
		const list = Object.freeze([{ title: 'Draft' }])

		expect(lorry._cleanObj(null)).toBeNull()
		expect(lorry._cleanObj(list)).toBe(list)
	})

	it('skips circular references without changing the source or existing fields', () => {
		const source = { title: 'Draft', settings: { theme: 'light' } }
		source.self = source
		source.settings.parent = source
		lorry.Merge({ self: 'keep' })

		lorry.Merge(source)

		expect(lorry.self).toBe('keep')
		expect(lorry.title).toBe('Draft')
		expect(lorry.settings).toEqual({ theme: 'light' })
		expect(source.self).toBe(source)
		expect(source.settings.parent).toBe(source)
	})

	it('merges a shared object in each branch and skips its self-reference', () => {
		const shared = { theme: 'light' }
		shared.self = shared

		const payload = new Lorry({ first: shared, second: shared })

		expect(payload.first).toEqual({ theme: 'light' })
		expect(payload.second).toEqual({ theme: 'light' })
	})

	it('omits a reserved key from a nested object and keeps its sibling', () => {
		lorry.Merge({ settings: { prototype: 'draft', theme: 'light' } })

		expect(lorry.settings).toStrictEqual({ theme: 'light' })
	})

	it('merges a BigInt with verbose logging disabled or enabled', () => {
		for (const verbose of [false, true]) {
			const payload = new Lorry({}, { verbose })
			expect(payload.Merge({ count: 1n })).toBe(payload)
			expect(payload.count).toBe(1n)
		}
	})

	it('updates an own setter without replacing it', () => {
		const values = []
		const set = value => values.push(value)
		Object.defineProperty(lorry, 'label', { set, configurable: true })

		lorry.Merge({ label: 'Draft' })
		lorry.Merge({ label: { text: 'Published' } })

		expect(values).toEqual(['Draft', { text: 'Published' }])
		expect(Object.getOwnPropertyDescriptor(lorry, 'label').set).toBe(set)
	})

	it('rejects a write to a getter-only property without invoking it', () => {
		const get = () => {
			throw new Error('unexpected read')
		}
		Object.defineProperty(lorry, 'label', { get, configurable: true })

		expect(() => lorry.Merge({ label: { text: 'Draft' } })).toThrow('getter-only')
		expect(Object.getOwnPropertyDescriptor(lorry, 'label').get).toBe(get)
	})

	it('rolls back earlier root and nested writes when a later write fails', () => {
		lorry.Merge({ title: 'Draft', settings: { theme: 'light' } })
		const settings = lorry.settings
		Object.defineProperty(settings, 'theme', { enumerable: false })
		Object.defineProperty(lorry, 'label', { get: () => 'Read only' })

		expect(() => lorry.Merge({
			title: 'Published',
			settings: { theme: 'dark', size: 'large' },
			added: true,
			label: 'New'
		})).toThrow('getter-only')

		expect(lorry.title).toBe('Draft')
		expect(lorry.settings).toBe(settings)
		expect(Object.getOwnPropertyDescriptor(settings, 'theme')).toEqual({
			value: 'light', enumerable: false, configurable: true, writable: true
		})
		expect(Object.hasOwn(settings, 'size')).toBe(false)
		expect(Object.hasOwn(lorry, 'added')).toBe(false)
	})

	it('restores other properties even when a setter blocks part of the rollback', () => {
		lorry.title = 'Draft'
		Object.defineProperty(lorry, 'label', {
			set() {
				Object.defineProperty(this, 'added', { configurable: false })
				throw new Error('Setter failed')
			}
		})

		expect(() => lorry.Merge({ title: 'Published', added: true, label: 'New' })).toThrow(AggregateError)
		expect(lorry.title).toBe('Draft')
	})

	it('preserves an existing own data property’s flags when updating its value', () => {
		Object.defineProperty(lorry, 'title', {
			value: 'Draft',
			enumerable: false,
			configurable: false,
			writable: true
		})

		lorry.Merge({ title: 'Published' })

		expect(Object.getOwnPropertyDescriptor(lorry, 'title')).toEqual({
			value: 'Published',
			enumerable: false,
			configurable: false,
			writable: true
		})
	})

	it('preserves method-name fields in reusable input', () => {
		const source = { Reset: 'form label', nested: { Reset: 'nested label' } }
		lorry.Merge(source)

		expect(source).toEqual({ Reset: 'form label', nested: { Reset: 'nested label' } })
		expect(typeof lorry.Reset).toBe('function')
		expect(lorry.nested).toEqual({ Reset: 'nested label' })
	})

	it('creates an own nested field without invoking inherited accessors', () => {
		let reads = 0
		let writes = 0
		const defaults = {
			get display() {
				reads += 1
				return null
			},
			set display(value) {
				writes += 1
				Object.defineProperty(this, 'display', { value })
			}
		}
		lorry.settings = Object.create(defaults)

		lorry.Merge({ settings: { display: { theme: 'light' } } })

		expect({ reads, writes }).toEqual({ reads: 0, writes: 0 })
		expect(Object.hasOwn(lorry.settings, 'display')).toBe(true)
		expect(lorry.settings.display).toEqual({ theme: 'light' })
	})

	it('should not overwrite class methods when merging with conflicting keys', () => {
		const obj = { Flash: 'conflict', Merge: 'conflict', Message: 'conflict' }
		lorry.Merge(obj)
		expect(typeof lorry.Flash).toBe('function')
		expect(typeof lorry.Merge).toBe('function')
	})
	
})
