import errors from './errors.js'

const protectedMergeKeys = new Set(['__proto__', 'constructor', 'prototype'])


// The Lorry class is designed to manage key-value pair data, providing 
// methods for merging, replacing, resetting, and error handling.
class Lorry {

	#OPT

	// The constructor initiates the class with a set of key-value pairs,
	// if provided.
	constructor(obj, opt = {}) {
		
		// SET OPTIONS
		this.#OPT = {
			session: opt.session || null,
			name: opt.name || '',
			errorLogging: opt.errorLogging || false,
			verbose: opt.verbose || false,
			id: opt.id ?? 'default' 
		}
		
		// MERGE INITIAL INSTANCE OBJ
		this.Merge(obj)
		
		// Return proxied instance
		return this.#createProtectedProxy()
		
	}
	
	#createProtectedProxy() {
		
		const methodNames = this.#methodNames()
		
		const logBlocked = (kind, prop) => {
			if (this.#OPT.errorLogging || this.#OPT.verbose) {
				console.error(`${this.#OPT.name} › ${kind} BLOCKED: cannot overwrite method "${String(prop)}"`)
			}
		}
		
		const target = this
	
		const proxy = new Proxy(target, {
			
			get(t, prop, receiver) {
				const value = Reflect.get(t, prop, receiver)
				if (typeof value !== 'function') return value

				const descriptor = Object.getOwnPropertyDescriptor(t, prop)
				if (descriptor?.configurable === false && descriptor.writable === false) return value

				return (...args) => {
					const result = Reflect.apply(value, t, args)
					return result === t ? proxy : result
				}
			},
			
			set(t, prop, value, receiver) {
				if (methodNames.has(prop)) {
					logBlocked('SET', prop)
					return true
				}
				return Reflect.set(t, prop, value, receiver)
			},
		
			defineProperty(t, prop, descriptor) {
				if (methodNames.has(prop)) {
					logBlocked('DEFINE', prop)
					return true
				}
				return Reflect.defineProperty(t, prop, descriptor)
			},
		
			deleteProperty(t, prop) {
				if (methodNames.has(prop)) {
					logBlocked('DELETE', prop)
					return true
				}
				return Reflect.deleteProperty(t, prop)
			}
		})
		return proxy
	}
	
	#methodNames() {
		const methods = new Set()
		for (let prototype = Object.getPrototypeOf(this); prototype && prototype !== Object.prototype; prototype = Object.getPrototypeOf(prototype)) {
			for (const name of Reflect.ownKeys(prototype)) {
				if (typeof Object.getOwnPropertyDescriptor(prototype, name).value === 'function') {
					methods.add(name)
				}
			}
		}

		return methods
	}

	// Filter top-level method names without removing them from the caller's object.
	_cleanObj(obj) {
		if (!this._isObject(obj)) return obj

		const methods = this.#methodNames()
		return Object.fromEntries(
			Object.keys(obj)
				.filter(key => !methods.has(key) && !protectedMergeKeys.has(key))
				.map(key => [key, obj[key]])
		)
	}
	
	// A helper function to check if a value is an object (but not an array).
	_isObject(obj) {
		return obj && typeof obj === 'object' && !Array.isArray(obj)
	}
	
	// Deep merge two or more javascript objects.
	_merge(target, ...sources) {
		const ancestors = new WeakSet()
		const changes = []

		const mergeSource = (destination, source, fields = source) => {
			ancestors.add(source)

			for (const key of Object.keys(fields)) {
				if (protectedMergeKeys.has(key)) continue

				const incoming = fields[key]
				if (ancestors.has(incoming)) continue

				const descriptor = Object.getOwnPropertyDescriptor(destination, key)
				let value = incoming

				if (this._isObject(incoming)) {
					const current = descriptor?.value
					value = this._isObject(current) ? current : {}
					mergeSource(value, incoming)
					if (value === current) continue
				}

				if (descriptor && !Object.hasOwn(descriptor, 'value')) {
					if (!descriptor.set) throw new TypeError(`Cannot merge into getter-only property "${key}"`)
					Reflect.apply(descriptor.set, destination, [value])
					continue
				}

				Object.defineProperty(destination, key, {
					value,
					enumerable: descriptor?.enumerable ?? true,
					configurable: descriptor?.configurable ?? true,
					writable: descriptor?.writable ?? true
				})
				changes.push({ destination, key, descriptor })
			}

			ancestors.delete(source)
		}

		try {
			for (const source of sources) {
				if (!this._isObject(source)) continue
				mergeSource(target, source, this._cleanObj(source))
			}
		} catch (error) {
			const rollbackErrors = []
			for (const { destination, key, descriptor } of changes.reverse()) {
				try {
					if (descriptor) {
						Object.defineProperty(destination, key, descriptor)
					} else {
						delete destination[key]
					}
				} catch (rollbackError) {
					rollbackErrors.push(rollbackError)
				}
			}
			if (rollbackErrors.length > 0) {
				throw new AggregateError([error, ...rollbackErrors], 'Merge failed and some writes could not be rolled back')
			}
			throw error
		}

		return target
	}
	
	
	_verbose(message, format) {
		if (!this.#OPT.verbose) return

		if (format) {
			let detail
			try {
				detail = format()
			} catch {
				detail = '[unserializable data]'
			}
			message = `${message} › ${detail}`
		}

		console.log(`${this.#OPT.name} › ${message}`)
	}


	// The Flash() method sets a flash message on the instance.
	Flash(title, message, fields){
		
		const isGet = arguments.length === 0
		const { session, id } = this.#OPT
		let store = session && Object.getOwnPropertyDescriptor(session, 'flash')?.value

		if (isGet) {
			if (!session) return this
			const entry = store && Object.getOwnPropertyDescriptor(store, id)
			if (entry) delete store[id]
			this.flash = entry?.value
			this._verbose('Flash', () => JSON.stringify(this.flash))
			return this
		}
		
		// IF ONLY FIELDS
		if (typeof title === 'object') {
			fields = title 
			message = undefined
			title = undefined
		}
		
		// IF NO TITLE
		if (typeof message === 'object') {
			fields = message 
			message = title
			title = undefined
		}
		
		// IF ONLY MESSAGE
		if (typeof message === 'undefined') {
			message = title
			title = undefined
		}
		
		const flash = Object.fromEntries(
			Object.entries({ title, message, ...fields }).filter(([, value]) => value !== undefined)
		)

		if (session) {
			if (!store) {
				store = {}
				Object.defineProperty(session, 'flash', {
					value: store, writable: true, enumerable: true, configurable: true
				})
			}
			Object.defineProperty(store, id, {
				value: flash, writable: true, enumerable: true, configurable: true
			})
		}

		this.flash = flash
		this._verbose('Flash', () => JSON.stringify(flash))
		
		return this
		
	}
	
	
	// The Merge() method performs a deep merge of the instance with 
	// the provided object, without overriding methods.
	Merge(obj = {}){
		
		this._merge(this, obj)
		
		this._verbose('Merge', () => JSON.stringify(obj))
		
		return this
		
	}
	
	
	// Prepare the new payload before clearing the current one.
	Replace(obj){
		const replacement = this._merge(Object.create(null), obj)
		const descriptors = Object.getOwnPropertyDescriptors(replacement)
		if (!Object.isExtensible(this) && Object.keys(descriptors).length > 0) {
			throw new TypeError('Cannot add replacement properties to a non-extensible payload')
		}

		this.Reset()
		Object.defineProperties(this, descriptors)
		this._verbose('Merge', () => JSON.stringify(obj))
		
		return this
		
	}


	// Check all own keys before removing any of them.
	Reset(){
		const keys = Reflect.ownKeys(this)
		const locked = keys.find(key => !Object.getOwnPropertyDescriptor(this, key).configurable)
		if (locked !== undefined) {
			throw new TypeError(`Cannot reset non-configurable property "${String(locked)}"`)
		}

		for (const key of keys) {
			delete this[key]
		}
		
		this._verbose(`Reset`)
		
		return this
		
	}


	// The Throw() method sets an error message on the instance, 
	// with defaults to a generic server error (code 500) if no code is provided.
	Throw(code = 500, message, name, level = 0) {
		
		// If the code is a string, rearrange the parameters and set default values (Reset the signature)
		if(typeof code === 'string'){
			level = name
			name = message
			message = code
			code = 500
		}
		
		// Get the error from the predefined errors list using the code
		let error = errors[code]
		
		// If a custom code is used or the error code does not exist in our errors list, 
		// default to error 500
		if (!error) {
			error = errors[500]
		}
		
		// Construct the error object with the given parameters, or defaults from the error list.
		this.err = {
			name: name || error.name,
			code: code,
			message: message || error.description,
			level
		}
		
		// If error logging is enabled, log the error to the console.
		if(this.#OPT.errorLogging){
			console.error(
				`${this.#OPT.name} › ERROR ${this.err.code} ${this.err.name}: ${this.err.message}`
			)
		}
		
		// Return the current object, allowing for method chaining.
		return this
		
	}

}


export default Lorry
