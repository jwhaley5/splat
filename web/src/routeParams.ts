// The shapes the app accepts in addresses, shared by the routes and their tests.
// Scan ids are what the API accepts (handler.py SCAN_ID); post slugs are the registry's spelling.
export const isScanId = (id: string) => /^[A-Za-z0-9-]{1,64}$/.test(id);

export const isPostSlug = (slug: string) => /^[a-z0-9-]{1,80}$/.test(slug);
