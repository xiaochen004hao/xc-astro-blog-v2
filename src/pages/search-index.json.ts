import type { APIRoute } from 'astro';
import { getPosts, getNotes, postUrl, noteUrl } from '../utils/content';

export const GET: APIRoute = async () => {
  const [posts, notes] = await Promise.all([getPosts(), getNotes()]);
  const entries = [
    ...posts.map((post) => ({
      key: `blog:${post.id}`,
      title: post.data.title,
      description: post.data.description,
      tags: post.data.tags,
      date: post.data.pubDate.toISOString(),
      kind: 'blog',
      url: postUrl(post),
      body: (post.body || '').replace(/```[\s\S]*?```/g, ' ').slice(0, 12000),
    })),
    ...notes.map((note) => ({
      key: `notes:${note.id}`,
      title: note.data.title,
      description: note.data.description || '',
      tags: note.data.tags,
      date: note.data.pubDate.toISOString(),
      kind: 'notes',
      url: noteUrl(note),
      body: (note.body || '').slice(0, 8000),
    })),
  ];
  return new Response(JSON.stringify(entries), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
};
