const siteUrl = (process.env.SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://37nyb8rge6b96avkpqt.traesite.cn')).replace(/\/+$/, '');

export const site = {
  url: siteUrl,
  name: 'Xiaochen004hao 的博客',
  latinName: 'XIAOCHEN004HAO · BLOG',
  tagline: '保持好奇，记录每一束微光。',
  description: 'xiaochen004hao 的个人博客与数字花园。记录编程、开源、Scratch 扩展、Web 设计和日常学习，保存长文、闪念与持续生长的知识图谱。',
  originalUrl: 'https://blog.xc4h.qzz.io/',
  avatar: '/xc-avatar.png',
  logo: '/xc-logo.svg',
  siteshot: '/xc-siteshot.png',
  walineServer: 'https://waline.xc4h.qzz.io/',
  since: '2026-12-03',
  heroLine1: '在噪声里',
  heroLine2: '拾取一束光',
  heroDescription: '这里是 Xiaochen004hao 的数字花园。折腾开源项目，记录 Web 开发、Scratch 扩展与日常学习；也收留一闪而过的念头。保持好奇，慢慢把故事写完整。',
  author: {
    name: 'xiaochen004hao',
    short: 'XC',
    role: '编程 / 开源 / Scratch 扩展 / 一切有趣的技术',
    bio: '一个正在学习一切新鲜事物的小萌新。喜欢折腾工具与框架，从 Web 开发到 Scratch 扩展都有涉猎；写过 XChatGPT，也在 PythonAnywhere 上搭建过个人站点。',
    location: 'Earth',
    email: 'xiaochen004hao@163.com',
    github: 'https://github.com/xiaochen004hao',
    githubProject: 'https://github.com/xiaochen004hao/XChatGPT',
    bilibili: 'https://space.bilibili.com/3546624408160947',
    digitalPlat: 'https://dash.domain.digitalplat.org/signup?ref=CJs2S9XDKy',
  },
  nav: [
    { label: '首页', en: 'Home', href: '/', code: '00' },
    { label: '长文', en: 'Writing', href: '/writing', code: '01' },
    { label: '闪念', en: 'Notes', href: '/notes', code: '02' },
    { label: '星图', en: 'Atlas', href: '/atlas', code: '03' },
    { label: '归档', en: 'Archive', href: '/archive', code: '04' },
    { label: '友人', en: 'Friends', href: '/friends', code: '05' },
    { label: '关于', en: 'About', href: '/about', code: '06' },
  ],
  ticker: ['保持好奇', 'KEEP CURIOUS', '设计与代码', 'DESIGN ENGINEERING', '数字花园', 'THINKING IN PUBLIC', '慢慢写，认真活', 'OPEN SOURCE'],
  now: [
    { label: '正在构建', value: 'Xiaochen004hao 的博客 · 一座持续生长的数字花园' },
    { label: '正在研究', value: 'Astro、开源工具、Scratch 扩展与创意编码' },
    { label: '正在折腾', value: 'XChatGPT、个人博客与各种有趣的小项目' },
    { label: '正在寻找', value: '效率、审美与好奇心之间的平衡' },
  ],
  principles: [
    ['清晰先于装饰', '动效不是掩盖内容的魔术，而是帮助理解空间、层级与状态的语言。'],
    ['轻量不等于朴素', '零前端框架、按需加载与系统字体回退，让丰富体验也能快速抵达。'],
    ['数据属于访客', '点赞、收藏、阅读偏好只保存在当前设备，不追踪，不建立行为画像。'],
  ],
  footer: '保持好奇，保持热爱。',
  friends: [
    { name: 'XChatGPT', description: '我的开源小项目', url: 'https://github.com/xiaochen004hao/XChatGPT', avatar: '/xc-avatar.png' },
    { name: '原博客', description: 'blog.xc4h.qzz.io', url: 'https://blog.xc4h.qzz.io/', avatar: '/xc-logo.svg' },
    { name: 'DigitalPlat FreeDomain', description: '为本博客提供域名支持', url: 'https://dash.domain.digitalplat.org/signup?ref=CJs2S9XDKy', avatar: '/xc-logo.svg' },
  ],
} as const;

export type Accent = 'teal' | 'blue' | 'violet' | 'amber' | 'coral';
export const accentMap: Record<Accent, string> = { teal: '#16a39a', blue: '#3b7dd8', violet: '#7b4fd6', amber: '#f5b400', coral: '#e0489a' };
