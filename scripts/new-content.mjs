import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [kind = 'post', title, customSlug] = process.argv.slice(2);
if (!['post', 'note'].includes(kind) || !title) {
  console.log('用法：node scripts/new-content.mjs post "文章标题" [english-slug]');
  console.log('      node scripts/new-content.mjs note "笔记标题" [english-slug]');
  process.exit(1);
}

const now = new Date();
const date = now.toISOString().slice(0, 10);
const base = kind === 'post' ? 'blog' : 'notes';
const slug = (customSlug || title.toLowerCase())
  .replace(/[^a-z0-9\u3400-\u9fff]+/g, '-')
  .replace(/^-+|-+$/g, '') || `${kind}-${date}-${now.getHours()}${now.getMinutes()}`;
const directory = join(process.cwd(), 'src', 'content', base);
mkdirSync(directory, { recursive: true });
let filename = `${slug}.md`;
let counter = 2;
while (existsSync(join(directory, filename))) filename = `${slug}-${counter++}.md`;

const frontmatter = kind === 'post'
  ? `---\ntitle: "${title.replaceAll('"', '\\"')}"\ndescription: "用一两句话说明这篇文章会带给读者什么。"\npubDate: ${date}\ntags: [随笔]\ncategory: 随笔\nfeatured: false\ndraft: true\naccent: teal\n---\n\n从这里开始写作。完成后将 draft 改为 false，再运行 npm run build。\n`
  : `---\ntitle: "${title.replaceAll('"', '\\"')}"\ndescription: "这条闪念的简短背景。"\npubDate: ${date}\ntags: [灵感]\nmood: 思考\ndraft: true\naccent: teal\n---\n\n记录此刻的想法。完成后将 draft 改为 false。\n`;

const path = join(directory, filename);
writeFileSync(path, frontmatter, { encoding: 'utf8', flag: 'wx' });
console.log(`已创建：src/content/${base}/${filename}`);
console.log('提示：草稿默认不会发布；把 draft 改为 false 后重新构建。');
