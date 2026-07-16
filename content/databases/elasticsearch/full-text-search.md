---
title: "Elasticsearch Full-Text Search"
description: "Analyzers, relevance scoring, fuzzy matching, autocomplete, synonyms, and search UX patterns."
difficulty: intermediate
tags: ["elasticsearch", "full-text-search"]
order: 5
---

# Elasticsearch Full-Text Search

Full-text search turns free-form user input into ranked results using analysis, inverted indexes, and relevance scoring (BM25 by default). Good search UX depends as much on analyzers and fields as on query syntax.

## Analysis Pipeline

```
Character filters → Tokenizer → Token filters → Inverted index terms
```

```http
PUT /catalog
{
  "settings": {
    "analysis": {
      "analyzer": {
        "search_analyzer": {
          "tokenizer": "standard",
          "filter": ["lowercase", "asciifolding", "english_stemmer"]
        },
        "autocomplete_index": {
          "tokenizer": "autocomplete_edge",
          "filter": ["lowercase"]
        },
        "autocomplete_search": {
          "tokenizer": "standard",
          "filter": ["lowercase"]
        }
      },
      "tokenizer": {
        "autocomplete_edge": {
          "type": "edge_ngram",
          "min_gram": 2,
          "max_gram": 15
        }
      },
      "filter": {
        "english_stemmer": { "type": "stemmer", "language": "english" }
      }
    }
  },
  "mappings": {
    "properties": {
      "title": {
        "type": "text",
        "analyzer": "search_analyzer",
        "fields": {
          "autocomplete": {
            "type": "text",
            "analyzer": "autocomplete_index",
            "search_analyzer": "autocomplete_search"
          },
          "keyword": { "type": "keyword" }
        }
      }
    }
  }
}
```

## Relevance and Boosting

```http
GET /catalog/_search
{
  "query": {
    "multi_match": {
      "query": "wireless mouse",
      "fields": ["title^5", "description", "brand^2"],
      "type": "most_fields"
    }
  }
}
```

```http
GET /catalog/_search
{
  "query": {
    "function_score": {
      "query": { "match": { "title": "headphones" } },
      "field_value_factor": {
        "field": "popularity",
        "factor": 0.1,
        "modifier": "log1p"
      },
      "boost_mode": "sum"
    }
  }
}
```

## Fuzzy Matching

```http
GET /catalog/_search
{
  "query": {
    "match": {
      "title": {
        "query": "wirless",
        "fuzziness": "AUTO"
      }
    }
  }
}
```

Use fuzziness carefully — it expands candidates and can hurt precision/latency. Prefer autocomplete + synonyms for common typos when possible.

## Autocomplete Patterns

```http
GET /catalog/_search
{
  "query": {
    "bool": {
      "should": [
        { "match_phrase_prefix": { "title": { "query": "wireles", "max_expansions": 50 } } },
        { "match": { "title.autocomplete": "wireles" } }
      ]
    }
  },
  "size": 8
}
```

| Approach | Pros | Cons |
|----------|------|------|
| `match_phrase_prefix` | Simple | Prefix on last term only |
| Edge n-gram field | Fast prefix search | Larger index |
| Completion suggester | Very fast | In-memory structures, limited flexibility |
| Search-as-you-type field | Built-in convenience | Mapping trade-offs |

## Synonyms

```http
PUT /catalog
{
  "settings": {
    "analysis": {
      "filter": {
        "product_synonyms": {
          "type": "synonym",
          "synonyms": [
            "mouse, mice",
            "tv, television",
            "laptop, notebook"
          ]
        }
      },
      "analyzer": {
        "synonym_analyzer": {
          "tokenizer": "standard",
          "filter": ["lowercase", "product_synonyms"]
        }
      }
    }
  }
}
```

Apply synonyms at search time when you need frequent updates without reindexing. Use highlighting on matched fields for snappy search UIs.

## Production Tips

1. **Design fields for intents** — title, autocomplete, keyword exact, synonyms.
2. **Test with `_analyze` and real query logs** before shipping analyzer changes.
3. **Keep fuzziness limited** on high-traffic queries.
4. **Boost carefully** — measure with judgment sets / click metrics.
5. **Use search-time synonyms** for rapidly changing vocabularies.
6. **Separate relevance experiments** via aliases / index versions.

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| One giant `text` field | Poor ranking | Multiple weighted fields |
| Aggressive stemming | False matches | Language-specific tuning |
| Autocomplete via leading wildcard | Slow scans | Edge n-grams / suggester |
| Ignoring stop words / casing | Missed matches | Align index/search analyzers |
| Overusing fuzziness | Noisy results | Synonyms + UX corrections |
