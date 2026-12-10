import { describe, expect, beforeEach, it, test } from '@jest/globals'

import Lorry from '../../src/lorry.js'

describe('Replace', () => {

	let lorry
  
	beforeEach(() => {
		lorry = new Lorry()
	})

	it('should replace correctly', () => {
		lorry.Merge({key1: 'value1', key2: 'value2'})
		lorry.Replace({key3: 'value3'})
		expect(lorry.key1).toBeUndefined()
		expect(lorry.key2).toBeUndefined()
		expect(lorry.key3).toBe('value3')
	})

	it('clears existing data when replacing with null', () => {
		lorry.Merge({ title: 'Draft' })
		lorry.Replace(null)

		expect(Object.keys(lorry)).toEqual([])
	})

	it('clears configurable non-enumerable and symbol properties', () => {
		const metadata = Symbol('metadata')
		Object.defineProperty(lorry, 'hidden', { value: 'old', configurable: true })
		lorry[metadata] = 'old'

		lorry.Replace({ title: 'Draft' })

		expect(Reflect.ownKeys(lorry)).toEqual(['title'])
	})

	it('leaves the payload intact if a non-configurable property prevents reset', () => {
		lorry.title = 'Old'
		Object.defineProperty(lorry, 'locked', { value: true })

		expect(() => lorry.Replace({ title: 'New' })).toThrow('non-configurable')
		expect(lorry.title).toBe('Old')
		expect(lorry.locked).toBe(true)
	})

	it.each(['root', 'nested'])('preserves existing data when reading a %s input field throws', location => {
		lorry.Merge({ title: 'Old', settings: { theme: 'dark' } })
		const settings = lorry.settings
		const unreadable = {
			get name() {
				throw new Error('Cannot read replacement')
			}
		}
		const input = location === 'root' ? unreadable : { title: 'New', settings: unreadable }

		expect(() => lorry.Replace(input)).toThrow('Cannot read replacement')
		expect(lorry.title).toBe('Old')
		expect(lorry.settings).toBe(settings)
		expect(lorry.settings).toEqual({ theme: 'dark' })
	})

	it('preserves a non-extensible payload when the replacement requires new properties', () => {
		lorry.Merge({ title: 'Old' })
		Object.preventExtensions(lorry)

		expect(() => lorry.Replace({ title: 'New' })).toThrow('non-extensible')
		expect(lorry.title).toBe('Old')
		expect(lorry.Replace(null)).toBe(lorry)
		expect(Reflect.ownKeys(lorry)).toEqual([])
	})

	it('stages cyclic input with protected method names using the usual merge rules', () => {
		lorry.Merge({ title: 'Old' })
		const input = { title: 'New', Merge: 'field' }
		input.self = input

		expect(lorry.Replace(input)).toBe(lorry)
		expect(Object.keys(lorry)).toEqual(['title'])
		expect(lorry.title).toBe('New')
		expect(typeof lorry.Merge).toBe('function')
	})

	it('should overwrite existing keys with new keys', () => {
		lorry.Merge({key1: 'value1', key2: 'value2'})
		lorry.Replace({key1: 'new_value1'})
		expect(lorry.key1).toBe('new_value1')
		expect(lorry.key2).toBeUndefined()
	})

	test('Should correctly replace values', () => {
		const lorry = new Lorry({
			name: 'Test',
			count: 5,
		})
		lorry.Replace({
			name: 'New Test',
			count: 10,
		})
		expect(lorry.name).toBe('New Test')
		expect(lorry.count).toBe(10)
	})
	
	test('Should not leave old properties after Replace', () => {
		const lorry = new Lorry({
			name: 'Test',
			count: 5,
			oldProp: 'should be removed',
		})
		lorry.Replace({
			name: 'New Test',
			count: 10,
		})
		expect(lorry.oldProp).toBeUndefined()
	})

})
