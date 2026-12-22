import { readFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// Word packages are stored as immutable release assets, outside the Pages artifact.
// Never delete or overwrite an asset: the currently published site may use it.
const token = process.env.GITHUB_TOKEN;
const repository = process.env.GITHUB_REPOSITORY;
if (!token || repository !== 'bismillah-ikra/bismillah-ikra.github.io') throw new Error('GitHub release credentials are missing or the repository is unexpected.');
const api = `https://api.github.com/repos/${repository}`;
const headers = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'lesson-word-archive' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(url, options = {}, allow404 = false, bodyFactory = null) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { ...options, ...(bodyFactory ? {body:bodyFactory(), duplex:'half'} : {}), headers: { ...headers, ...options.headers } });
    if (res.ok || (allow404 && res.status === 404)) return res;
    if ([403, 429, 500, 502, 503, 504].includes(res.status) && attempt < 5) {
      const retryAfter = Number(res.headers.get('retry-after'));
      await sleep(Math.max(retryAfter ? retryAfter * 1000 : (res.status === 403 || res.status === 429 ? 60000 : 0), 2000 * 2 ** attempt));
      continue;
    }
    throw new Error(`GitHub release request failed (${res.status}): ${(await res.text()).slice(0, 400)}`);
  }
}

const root = join(process.cwd(), '.word-release-assets');
const assets = JSON.parse(await readFile(join(root, 'assets.json'), 'utf8'));
if (!assets.length) throw new Error('No Word assets were produced.');
for (const tag of [...new Set(assets.map(asset => asset.tag))]) {
  let response = await request(`${api}/releases/tags/${encodeURIComponent(tag)}`, {}, true);
  if (response.status === 404) {
    response = await request(`${api}/releases`, { method: 'POST', body: JSON.stringify({ tag_name: tag, target_commitish: process.env.GITHUB_SHA, name: tag.includes('-zip-') ? `Toplu dosya arşivi — ${tag}` : `Ders Word arşivi — ${tag.slice(10)}`, prerelease: true, make_latest: 'false' }) });
    await sleep(1000);
  }
  const release = await response.json();
  const known = new Map();
  for (let page = 1; ; page++) {
    const result = await (await request(`${api}/releases/${release.id}/assets?per_page=100&page=${page}`)).json();
    for (const item of result) known.set(item.name, item);
    if (result.length < 100) break;
  }
  const wanted = assets.filter(asset => asset.tag === tag);
  if (known.size + wanted.filter(asset => !known.has(asset.name)).length > 1000) throw new Error(`Release ${tag} would exceed GitHub's asset limit.`);
  for (const asset of wanted) {
    const existing = known.get(asset.name);
    if (existing) {
      if (existing.size !== asset.size || (existing.digest && existing.digest !== `sha256:${asset.sha256}`)) throw new Error(`Existing release asset differs: ${asset.name}`);
      continue;
    }
    const file = join(root, tag, asset.name);
    const digest = createHash('sha256');
    let size = 0;
    for await (const chunk of createReadStream(file)) { digest.update(chunk); size += chunk.length; }
    if (size !== asset.size || digest.digest('hex') !== asset.sha256) throw new Error(`Local asset differs: ${asset.name}`);
    const url = release.upload_url.split('{')[0] + '?name=' + encodeURIComponent(asset.name);
    const mimeType = asset.type === 'zip' ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const uploaded = await (await request(url, { method: 'POST', headers: { 'Content-Type': mimeType, 'Content-Length': String(size) } }, false, () => createReadStream(file))).json();
    if (uploaded.size !== asset.size || (uploaded.digest && uploaded.digest !== `sha256:${asset.sha256}`)) throw new Error(`Uploaded Word asset differs: ${asset.name}`);
    known.set(asset.name, uploaded);
    await sleep(1000);
  }
  console.log(`${tag}: ${wanted.length} dosya doğrulandı.`);
}
