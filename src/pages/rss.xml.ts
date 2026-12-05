import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getPosts, getNotes, postUrl, noteUrl } from '../utils/content';
import { site } from '../data/site';

export const GET: APIRoute = async (context) => {
  const [posts, notes] = await Promise.all([getPosts(), getNotes()]);
  const items = [...posts.map((post) => ({
    title: post.data.title,
    description: post.data.description,
    pubDate: post.data.pubDate,
    link: postUrl(post),
    categories: post.data.tags,
  })), ...notes.map((note) => ({
    title: `[闪念] ${note.data.title}`,
    description: note.data.description || (note.body || '').slice(0, 200),
    pubDate: note.data.pubDate,
    link: noteUrl(note),
    categories: note.data.tags,
  }))].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
  return rss({
    title: `${site.name} · ${site.latinName}`,
    description: site.description,
    site: context.site || site.url,
    items,
    customData: '<language>zh-cn</language>',
  });
};
