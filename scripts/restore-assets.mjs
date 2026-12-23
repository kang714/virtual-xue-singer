import { mkdir, writeFile, rename, access } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const assets = [
  {
    path: 'public/xue-style-1.gltf',
    url: 'https://www.kimi.com/apiv2-files/sign-obj/kimi-fs%2Ffiles%2Fblob%2F9714f64cf5f862607347ffdb5cf2d9d76471c9900f4f4a0edc05f4b6085aa766?filename=xue-style-1.gltf&sig=_aU7HzqvIcJS6WKuVOrtqU5y2nE4zayQaJrOAB_AMIg=&t=o',
  },
  {
    path: 'src/poster.js',
    url: 'https://www.kimi.com/apiv2-files/sign-obj/kimi-fs%2Ffiles%2Fblob%2F77e45cf08089a93c8f00aedc7920fce78fda65beee91f97cc1180afea499d33e?filename=poster.js&sig=fv78lPtj71rVNi0lz6WkFiI95Iqhs6r89PdCGqhgz3w=&t=o',
  },
];

for (const asset of assets) {
  const destination = resolve(process.cwd(), asset.path);
  try {
    await access(destination);
    console.log(`[assets] 已存在，跳过：${asset.path}`);
    continue;
  } catch {
    // A missing asset is restored below.
  }
  console.log(`[assets] 首次恢复：${asset.path}`);
  const response = await fetch(asset.url);
  if (!response.ok) {
    console.error(`素材恢复失败（HTTP ${response.status}）：${asset.path}`);
    process.exit(1);
  }
  const content = Buffer.from(await response.arrayBuffer());
  if (content.length < 1000) {
    console.error(`素材恢复结果异常：${asset.path}`);
    process.exit(1);
  }
  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.download`;
  await writeFile(temporary, content);
  await rename(temporary, destination);
  console.log(`[assets] 恢复完成：${asset.path}（${content.length} bytes）`);
}
