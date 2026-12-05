import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog' }),
  schema: z.object({
    title: z.string().min(2).max(90),
    description: z.string().min(8).max(240),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    tags: z.array(z.string()).default([]),
    category: z.string().default('随笔'),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
    accent: z.enum(['teal', 'blue', 'violet', 'amber', 'coral']).default('teal'),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    readingTime: z.number().optional(),
  }),
});

const notes = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/notes' }),
  schema: z.object({
    title: z.string().min(2).max(90),
    description: z.string().max(240).optional(),
    pubDate: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    mood: z.enum(['发现', '思考', '记录', '提问']).default('思考'),
    draft: z.boolean().default(false),
    accent: z.enum(['teal', 'blue', 'violet', 'amber', 'coral']).default('teal'),
  }),
});

export const collections = { blog, notes };
