import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;
export type Note = CollectionEntry<'notes'>;
export type ContentItem = Post | Note;

export async function getPosts(includeDrafts = false): Promise<Post[]> {
  const posts = await getCollection('blog');
  return posts
    .filter((post) => includeDrafts || !post.data.draft)
    .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}

export async function getNotes(includeDrafts = false): Promise<Note[]> {
  const notes = await getCollection('notes');
  return notes
    .filter((note) => includeDrafts || !note.data.draft)
    .sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
}

export function postUrl(post: Post): string {
  return `/writing/${post.id}/`;
}

export function noteUrl(note: Note): string {
  return `/notes/${note.id}/`;
}

export function contentUrl(item: ContentItem): string {
  return item.collection === 'blog' ? postUrl(item as Post) : noteUrl(item as Note);
}

export function formatDate(date: Date, long = false): string {
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: long ? 'long' : '2-digit',
    day: long ? 'numeric' : '2-digit',
  })
    .format(date)
    .replaceAll('/', '.');
}

export function formatShortDate(date: Date): string {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(date);
}

export function readingMinutes(body = ''): number {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_`[\]()!-]/g, ' ');
  const cjk = (plain.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (plain.match(/[a-zA-Z0-9]+/g) || []).length;
  return Math.max(1, Math.ceil(cjk / 380 + words / 220));
}

export function excerpt(body = '', length = 150): string {
  const text = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^---[\s\S]*?---/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|:-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > length ? `${text.slice(0, length).trim()}…` : text;
}

export interface TagCount {
  name: string;
  count: number;
  postCount: number;
  noteCount: number;
}

export function collectTags(posts: Post[], notes: Note[]): TagCount[] {
  const map = new Map<string, TagCount>();
  for (const item of [...posts, ...notes]) {
    for (const name of item.data.tags) {
      const current = map.get(name) || { name, count: 0, postCount: 0, noteCount: 0 };
      current.count += 1;
      if (item.collection === 'blog') current.postCount += 1;
      else current.noteCount += 1;
      map.set(name, current);
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
}

export function relatedPosts(current: Post, posts: Post[], limit = 3): Post[] {
  return posts
    .filter((post) => post.id !== current.id)
    .map((post) => {
      const shared = post.data.tags.filter((tag) => current.data.tags.includes(tag)).length;
      return { post, score: shared + (post.data.category === current.data.category ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || b.post.data.pubDate.getTime() - a.post.data.pubDate.getTime())
    .slice(0, limit)
    .map(({ post }) => post);
}

export function groupByYear<T extends { data: { pubDate: Date } }>(items: T[]): [number, T[]][] {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const year = item.data.pubDate.getFullYear();
    groups.set(year, [...(groups.get(year) || []), item]);
  }
  return [...groups.entries()].sort((a, b) => b[0] - a[0]);
}

export function contentKey(item: ContentItem): string {
  return `${item.collection}:${item.id}`;
}
