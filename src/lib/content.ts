import fs from "fs";
import path from "path";
import matter from "gray-matter";
import type { ContentCategory, ContentItem, ContentMeta } from "./types";

const CONTENT_DIR = path.join(process.cwd(), "content");

function getContentPath(category: ContentCategory, slug: string, parentSlug?: string): string {
  if (category === "databases" && parentSlug) {
    return path.join(CONTENT_DIR, category, parentSlug, `${slug}.md`);
  }
  return path.join(CONTENT_DIR, category, `${slug}.md`);
}

function parseMarkdownFile(filePath: string, category: ContentCategory): ContentItem | null {
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, "utf-8");
  const { data, content } = matter(raw);
  const slug = path.basename(filePath, ".md");

  return {
    title: data.title ?? slug,
    description: data.description ?? "",
    slug,
    category,
    difficulty: data.difficulty,
    tags: data.tags ?? [],
    order: data.order ?? 0,
    parentSlug: data.parentSlug,
    icon: data.icon,
    color: data.color,
    content,
  };
}

export function getAllContent(category: ContentCategory): ContentItem[] {
  const dir = path.join(CONTENT_DIR, category);

  if (!fs.existsSync(dir)) return [];

  if (category === "databases") {
    const items: ContentItem[] = [];
    const dbDirs = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory());

    for (const dbDir of dbDirs) {
      const dbPath = path.join(dir, dbDir.name);
      const files = fs.readdirSync(dbPath).filter((f) => f.endsWith(".md"));

      for (const file of files) {
        const item = parseMarkdownFile(path.join(dbPath, file), category);
        if (item) {
          item.parentSlug = dbDir.name;
          items.push(item);
        }
      }
    }

    return items.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }

  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md"));
  return files
    .map((file) => parseMarkdownFile(path.join(dir, file), category))
    .filter((item): item is ContentItem => item !== null)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function getContentBySlug(
  category: ContentCategory,
  slug: string,
  parentSlug?: string
): ContentItem | null {
  const filePath = getContentPath(category, slug, parentSlug);
  const item = parseMarkdownFile(filePath, category);
  if (item && parentSlug) item.parentSlug = parentSlug;
  return item;
}

export function getDatabaseTopics(dbId: string): ContentItem[] {
  return getAllContent("databases").filter((item) => item.parentSlug === dbId);
}

export function getContentMeta(category: ContentCategory): ContentMeta[] {
  return getAllContent(category).map(({ content: _, ...meta }) => meta);
}

export function getAllSearchableContent(): ContentItem[] {
  const categories: ContentCategory[] = ["databases", "concepts", "comparisons", "production"];
  return categories.flatMap((category) => getAllContent(category));
}
