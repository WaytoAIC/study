import { readFileSync } from 'node:fs';

/* 「SEO 与 GEO」中文换成了上游新写的 18 讲，英文、韩文还是原来的 6 讲：这 6 页文件名一样，但不是同一课。
   名单以 scripts/seo_heads.py 的 OLD_SEO 为准 */
export const OLD_SEO = JSON.parse(readFileSync(new URL('../scripts/seo_heads.py', import.meta.url), 'utf8').match(/^OLD_SEO = (\[.*\])$/m)[1].replaceAll("'", '"'));
