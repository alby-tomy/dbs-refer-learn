export type Difficulty = "beginner" | "intermediate" | "advanced" | "expert";

export type ContentCategory =
  | "databases"
  | "concepts"
  | "comparisons"
  | "production";

export interface ContentMeta {
  title: string;
  description: string;
  slug: string;
  category: ContentCategory;
  difficulty?: Difficulty;
  tags?: string[];
  order?: number;
  parentSlug?: string;
  icon?: string;
  color?: string;
}

export interface ContentItem extends ContentMeta {
  content: string;
}

export interface DatabaseInfo {
  id: string;
  name: string;
  type: "sql" | "nosql" | "cache" | "cloud" | "hybrid" | "search";
  description: string;
  color: string;
  icon: string;
  topics: string[];
  whenToUse: string[];
  whenNotToUse: string[];
}

export interface SearchResult {
  title: string;
  description: string;
  slug: string;
  category: ContentCategory;
  parentSlug?: string;
  excerpt: string;
}
