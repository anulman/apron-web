import config from './product.json';

export const product = config.product;
export function brand(key: keyof typeof config.messages, params: Record<string, string | number> = {}) {
	const values: Record<string, string | number> = { product, protocol: config.protocol, ...params };
	return config.messages[key].replace(/\{(\w+)\}/g, (_, slot) => String(values[slot]));
}
