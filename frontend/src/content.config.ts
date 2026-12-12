import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const projects = defineCollection({
    loader: glob({ pattern: "*/index.md", base: "./src/content/projects" }),
    schema: ({ image }) =>
        z.object({
            title: z.string(),
            summary: z.string(),
            order: z.number(),
            size: z.enum(["wide", "small"]).default("small"),
            draft: z.boolean().default(false),
            stack: z.array(z.string()),
            cover: image(),
            coverAlt: z.string(),
            coverFit: z.enum(["cover", "contain"]).default("cover"),
            coverBackground: z.string().default("#0b1220"),
            liveUrl: z.url().optional(),
            repoUrl: z.url().optional(),
        }),
});

export const collections = { projects };
