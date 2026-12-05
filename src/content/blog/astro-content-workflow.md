---
title: "用 Astro 内容集合搭建可持续写作的博客"
description: "从 Markdown 文件、字段校验到自动生成标签与 RSS，一套让站长专注写作、让维护成本保持低值的内容工作流。"
pubDate: 2026-11-26
updatedDate: 2026-11-29
tags: [Astro, 前端, 效率]
category: 工程笔记
accent: blue
---

博客最容易被放弃的时刻，往往不是没有灵感，而是发布一篇文章需要太多步骤。打开后台、填写表单、处理图片、等待构建——每一步都在消耗写作的耐心。

静态内容集合的好处是：**一篇文章就是一个文件**。你可以在自己喜欢的编辑器里写作，用 Git 管理版本，也可以在任何支持 Markdown 的工具中修改它。

## 先定义内容，再定义页面

在 `src/content.config.ts` 中，文章和笔记分别拥有自己的字段。标题、摘要、日期、标签是基础字段；`featured` 控制精选，`draft` 控制是否发布，`accent` 决定封面的光谱颜色。

```ts
const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: z.object({
    title: z.string().min(2).max(90),
    description: z.string().min(8).max(240),
    pubDate: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});
```

字段写错时，构建会直接提示。这比等到页面上线后才发现日期为空、标签格式错误要可靠得多。

## 路由不需要手动维护

动态路由通过 `getStaticPaths` 获取所有已发布内容：

```ts
export async function getStaticPaths() {
  const posts = await getPosts();
  return posts.map((post) => ({
    params: { slug: post.id },
    props: { post },
  }));
}
```

新增 Markdown 文件后，详情页、标签聚合、归档、搜索索引、RSS 和相关阅读都会在构建时自动更新。**写作只需要关心内容本身。**

## 让摘要成为内容的一部分

列表页的摘要不是从正文里随意截取，而是单独填写 `description`。它同时用于：

1. 文章卡片上的简介；
2. 浏览器与社交分享描述；
3. 搜索结果中的上下文；
4. RSS 订阅摘要。

多写一句准确的摘要，比增加十个装饰组件更能改善博客体验。

## 草稿与更新日期

未完成的文章只需设置：

```yaml
draft: true
```

它仍可留在本地内容目录中，但不会出现在公开列表。文章修订后，可以增加 `updatedDate`，让读者知道内容并非停留在初次发布的时刻。

## 保持简单，但保留扩展空间

如果未来需要图片字段、系列名称、版权信息或自定义 SEO 图，只需扩展 schema。现有 Markdown 不必一次性补齐所有可选字段。

这套工作流没有数据库，也不依赖某个在线后台。内容、主题和构建产物都完整属于你。对个人博客来说，这种可迁移性本身就是长期价值。
