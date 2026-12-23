import process from 'node:process';
import test from 'node:test';
import assert from 'node:assert/strict';
import timeSpan from 'time-span';
import delay, {clearDelay, rangeDelay, createDelay} from './index.js';

// A tick queued here runs after any already pending promise reactions.
const flushMicrotasks = () => new Promise(resolve => {
	process.nextTick(resolve);
});

// Reports whether the promise has resolved, without waiting for it.
const trackResolution = promise => {
	const state = {isResolved: false};

	(async () => {
		await promise;
		state.isResolved = true;
	})();

	return state;
};

test('returns a resolved promise', async t => {
	t.mock.timers.enable();

	const delayPromise = delay(50);
	const state = trackResolution(delayPromise);

	await flushMicrotasks();
	assert.strictEqual(state.isResolved, false);

	t.mock.timers.tick(49);
	await flushMicrotasks();
	assert.strictEqual(state.isResolved, false);

	t.mock.timers.tick(1);
	assert.strictEqual(await delayPromise, undefined);
});

test('able to resolve a falsy value', async () => {
	assert.strictEqual(
		await delay(50, {value: 0}),
		0,
	);
});

test('delay defaults to 0 ms', async t => {
	t.mock.timers.enable();

	const delayPromise = delay();
	const state = trackResolution(delayPromise);

	// The fake clock treats a 0 ms timer as due after 1 ms.
	t.mock.timers.tick(1);
	await flushMicrotasks();
	assert.strictEqual(state.isResolved, true);
});

test('can clear a delayed resolution', async () => {
	const end = timeSpan();
	const delayPromise = delay(1000, {value: 'success!'});

	clearDelay(delayPromise);
	const success = await delayPromise;

	assert.ok(end() < 30);
	assert.strictEqual(success, 'success!');
});

test('resolution can be aborted with an AbortSignal', async t => {
	// The fake clock is never advanced, so only the abort can settle the delay.
	t.mock.timers.enable();
	const abortController = new AbortController();
	const delayPromise = delay(1000, {signal: abortController.signal});

	process.nextTick(() => {
		abortController.abort();
	});

	await assert.rejects(delayPromise, {name: 'AbortError'});
});

test('resolution can be aborted with an AbortSignal if a value is passed', async t => {
	t.mock.timers.enable();
	const abortController = new AbortController();
	const delayPromise = delay(1000, {value: 123, signal: abortController.signal});

	process.nextTick(() => {
		abortController.abort();
	});

	await assert.rejects(delayPromise, {name: 'AbortError'});
});

test('rejects with AbortError if AbortSignal is already aborted', async () => {
	const end = timeSpan();

	const abortController = new AbortController();
	abortController.abort();

	await assert.rejects(
		delay(1000, {signal: abortController.signal}),
		{name: 'AbortError'},
	);

	assert.ok(end() < 30);
});

test('returns a promise that is resolved in a random range of time', async t => {
	t.mock.timers.enable();

	const delayPromise = rangeDelay(50, 150);
	const state = trackResolution(delayPromise);

	t.mock.timers.tick(49);
	await flushMicrotasks();
	assert.strictEqual(state.isResolved, false);

	t.mock.timers.tick(101);
	await flushMicrotasks();
	assert.strictEqual(state.isResolved, true);
});

test('can create a new instance with fixed timeout methods', async () => {
	const cleared = [];
	const callbacks = [];

	const custom = createDelay({
		clearTimeout(handle) {
			cleared.push(handle);
		},

		setTimeout(callback, ms) {
			const handle = Symbol('handle');
			callbacks.push({callback, handle, ms});
			return handle;
		},
	});

	const first = custom(50, {value: 'first'});
	assert.strictEqual(callbacks.length, 1);
	assert.strictEqual(callbacks[0].ms, 50);
	callbacks[0].callback();
	assert.strictEqual(await first, 'first');

	const second = custom(40, {value: 'second'});
	assert.strictEqual(callbacks.length, 2);
	assert.strictEqual(callbacks[1].ms, 40);
	callbacks[1].callback();
	assert.strictEqual(await second, 'second');

	const third = custom(60);
	assert.strictEqual(callbacks.length, 3);
	assert.strictEqual(callbacks[2].ms, 60);
	clearDelay(third);
	assert.strictEqual(cleared.length, 1);
	assert.strictEqual(cleared[0], callbacks[2].handle);
});
