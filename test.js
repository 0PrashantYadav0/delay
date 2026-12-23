import test from 'node:test';
import assert from 'node:assert/strict';
import delay, {clearDelay, rangeDelay, createDelay} from './index.js';

// Replaces the global timers with a fake clock that only advances on `tick()`.
const useFakeClock = t => {
	t.mock.timers.enable({apis: ['setTimeout']});
	return t.mock.timers;
};

// Tracks whether a promise has settled, after letting pending reactions run.
const trackSettlement = promise => {
	let isSettled = false;
	(async () => {
		await Promise.allSettled([promise]);
		isSettled = true;
	})();

	return async () => {
		await new Promise(resolve => {
			setImmediate(resolve);
		});
		return isSettled;
	};
};

test('returns a resolved promise', async t => {
	const clock = useFakeClock(t);
	const delayPromise = delay(50);
	const isSettled = trackSettlement(delayPromise);

	clock.tick(49);
	assert.strictEqual(await isSettled(), false, 'is delayed');

	clock.tick(1);
	assert.strictEqual(await isSettled(), true);
	await delayPromise;
});

test('able to resolve a falsy value', async t => {
	const clock = useFakeClock(t);
	const delayPromise = delay(50, {value: 0});

	clock.tick(50);
	assert.strictEqual(await delayPromise, 0);
});

test('delay defaults to 0 ms', async () => {
	const scheduled = [];
	const custom = createDelay({
		clearTimeout() {},
		setTimeout(callback, ms) {
			scheduled.push({callback, ms});
		},
	});

	const delayPromise = custom();
	const isSettled = trackSettlement(delayPromise);

	assert.strictEqual(scheduled.length, 1);
	assert.strictEqual(scheduled[0].ms, 0);
	assert.strictEqual(await isSettled(), false);

	scheduled[0].callback();
	assert.strictEqual(await isSettled(), true);
	await delayPromise;
});

test('delay without arguments resolves when its timer fires', async t => {
	const clock = useFakeClock(t);
	const delayPromise = delay();
	const isSettled = trackSettlement(delayPromise);

	assert.strictEqual(await isSettled(), false);

	clock.tick(0);
	assert.strictEqual(await isSettled(), true);
	await delayPromise;
});

test('can clear a delayed resolution', async t => {
	useFakeClock(t);
	const delayPromise = delay(1000, {value: 'success!'});
	const isSettled = trackSettlement(delayPromise);

	clearDelay(delayPromise);

	// The clock never advances, so only clearing can have settled the promise.
	assert.strictEqual(await isSettled(), true);
	assert.strictEqual(await delayPromise, 'success!');
});

test('resolution can be aborted with an AbortSignal', async t => {
	useFakeClock(t);
	const abortController = new AbortController();
	const delayPromise = delay(1000, {signal: abortController.signal});
	const isSettled = trackSettlement(delayPromise);

	assert.strictEqual(await isSettled(), false);
	abortController.abort();

	assert.strictEqual(await isSettled(), true);
	await assert.rejects(delayPromise, {name: 'AbortError'});
});

test('resolution can be aborted with an AbortSignal if a value is passed', async t => {
	useFakeClock(t);
	const abortController = new AbortController();
	const delayPromise = delay(1000, {value: 123, signal: abortController.signal});
	const isSettled = trackSettlement(delayPromise);

	assert.strictEqual(await isSettled(), false);
	abortController.abort();

	assert.strictEqual(await isSettled(), true);
	await assert.rejects(delayPromise, {name: 'AbortError'});
});

test('rejects with AbortError if AbortSignal is already aborted', async t => {
	useFakeClock(t);
	const abortController = new AbortController();
	abortController.abort();

	const delayPromise = delay(1000, {signal: abortController.signal});
	const isSettled = trackSettlement(delayPromise);

	assert.strictEqual(await isSettled(), true);
	await assert.rejects(delayPromise, {name: 'AbortError'});
});

test('returns a promise that is resolved in a random range of time', async t => {
	const clock = useFakeClock(t);
	const delayPromise = rangeDelay(50, 150);
	const isSettled = trackSettlement(delayPromise);

	clock.tick(49);
	assert.strictEqual(await isSettled(), false, 'is delayed');

	clock.tick(101);
	assert.strictEqual(await isSettled(), true);
	await delayPromise;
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
