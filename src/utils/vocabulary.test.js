let cache;
const response = (etag, word = 'apple') => ({
	ok: true, headers: { get: () => etag }, json: jest.fn(async () => [{id: 1, word, def: 'fruit', source: 'test', examples: []}])
});

beforeEach(() => {
	jest.resetModules();
	cache = require('./vocabulary');
	global.fetch = jest.fn();
});
afterEach(() => { delete global.fetch; jest.restoreAllMocks(); });

test('preload and parallel reads share a single public fetch, revalidating without rebuilding an unchanged index', async () => {
	const clock = jest.spyOn(Date, 'now').mockReturnValue(1000000);
	const same = response('W/"a"');
	fetch.mockResolvedValueOnce(response('W/"a"')).mockResolvedValueOnce(same).mockResolvedValueOnce(response('W/"b"', 'banana'));
	const first = cache.loadVocabulary();
	expect(cache.loadVocabulary()).toBe(first);
	const original = await first;
	expect(await cache.loadVocabulary()).toBe(original);
	expect(fetch).toHaveBeenCalledTimes(1);
	expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/vocabulary$/), {cache:'no-cache', credentials:'omit'});
	clock.mockReturnValue(2000000);
	expect(await cache.loadVocabulary()).toBe(original);
	expect(same.json).not.toHaveBeenCalled();
	clock.mockReturnValue(3000000);
	const next = await cache.loadVocabulary();
	expect(next.initial.get('b')).toBe(0);
	expect(next.byId.get('1')).toBe(0);
});

test('a failed request is retryable and failed revalidation retains usable words', async () => {
	fetch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response('v1')).mockRejectedValueOnce(new Error('offline'));
	await expect(cache.loadVocabulary()).rejects.toThrow('offline');
	const original = await cache.loadVocabulary();
	cache.invalidateVocabulary();
	await expect(cache.loadVocabulary()).rejects.toThrow('offline');
	expect(cache.readVocabulary()).toBe(original);
});

test('approval invalidates an in-flight result, including when a previous response finishes last', async () => {
	let finish;
	fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
		.mockResolvedValueOnce({ok:true, json:async () => ({accepted_count:1})})
		.mockResolvedValueOnce(response('v2','accepted'));
	const old = cache.loadVocabulary();
	await require('./api').acceptWords([1]);
	await cache.loadVocabulary();
	finish(response('v1'));
	await old;
	expect(cache.readVocabulary().words[0].word).toBe('accepted');
	expect(fetch).toHaveBeenCalledTimes(3);
});
