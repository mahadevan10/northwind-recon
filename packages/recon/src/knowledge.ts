import fs from 'node:fs/promises';
import path from 'node:path';
import type { ExtractedSignals, MatchedPage, NorthwindPage, Severity } from './types.js';

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

function parseInlineArray(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return trimmed
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return trimmed
    .slice(1, -1)
    .split(',')
    .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean);
}

function parseSeverity(value: string | undefined): Severity {
  if (value === 'critical' || value === 'high' || value === 'medium') {
    return value;
  }
  return 'medium';
}

function parseMarkdownPage(raw: string, filePath: string): NorthwindPage {
  const fallbackId = path.basename(filePath, path.extname(filePath));
  const match = raw.match(FRONTMATTER_REGEX);
  const meta: Record<string, string> = {};
  let body = raw.trim();

  if (match) {
    const frontmatter = match[1];
    body = match[2].trim();
    for (const line of frontmatter.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (key) meta[key] = val;
    }
  }

  const firstParagraph = body
    .split(/\r?\n\r?\n/)
    .map((chunk) => chunk.trim())
    .find((chunk) => chunk && !chunk.startsWith('#'));

  return {
    id: meta.id || fallbackId,
    title: meta.title || fallbackId,
    owner: meta.owner || 'Northwind Engineering',
    tags: meta.tags ? parseInlineArray(meta.tags) : [],
    appliesTo: meta.applies_to ? parseInlineArray(meta.applies_to) : [],
    severity: parseSeverity(meta.severity),
    filePath,
    content: body,
    summary: (firstParagraph || body.slice(0, 180)).replace(/\s+/g, ' ').slice(0, 220),
  };
}

export async function resolveNorthwindDir(customDir?: string): Promise<string> {
  if (customDir) return customDir;
  if (process.env.RECON_PAGES_DIR) return process.env.RECON_PAGES_DIR;

  const candidates = [
    path.resolve(process.cwd(), 'northwind'),
    path.resolve(process.cwd(), '../../northwind'),
    path.resolve(import.meta.dirname, '../../../../northwind'),
  ];

  for (const dir of candidates) {
    try {
      const stat = await fs.stat(dir);
      if (stat.isDirectory()) return dir;
    } catch {
      // Try next candidate
    }
  }

  throw new Error('Could not locate northwind/ knowledge pages directory.');
}

export async function loadNorthwindPages(customDir?: string): Promise<NorthwindPage[]> {
  const dir = await resolveNorthwindDir(customDir);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const mdFiles = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => path.join(dir, entry.name))
    .sort();

  const pages = await Promise.all(
    mdFiles.map(async (filePath) => {
      const raw = await fs.readFile(filePath, 'utf8');
      return parseMarkdownPage(raw, filePath);
    }),
  );

  return pages;
}

function buildExcerpt(content: string, terms: string[]): string {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));

  const matchingLines = lines.filter((line) => {
    const lower = line.toLowerCase();
    return terms.some((term) => term.length > 2 && lower.includes(term));
  });

  const chosen = matchingLines.length > 0 ? matchingLines.slice(0, 3) : lines.slice(0, 3);
  return chosen.join(' ').slice(0, 340);
}

/**
 * Retrieves the Northwind pages most relevant to the user's question and extracted risk signals.
 * Avoids stuffing unrelated docs into every LLM prompt.
 */
export function matchNorthwindPages(
  question: string,
  signals: ExtractedSignals,
  pages: NorthwindPage[],
): MatchedPage[] {
  const tokens = Array.from(
    new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length > 2),
    ),
  );

  const scored: MatchedPage[] = [];

  for (const page of pages) {
    let score = 0;
    const matchedSignals: string[] = [];
    const lowerContent = page.content.toLowerCase();

    for (const tag of page.tags) {
      const t = tag.toLowerCase();
      if (tokens.includes(t) || question.toLowerCase().includes(t)) {
        score += 3;
        matchedSignals.push(`tag:${tag}`);
      }
    }

    if (page.appliesTo.includes('all')) {
      score += 1;
      matchedSignals.push('applies:all');
    }

    if (signals.actionIntent === 'release_deploy') {
      if (page.appliesTo.some((a) => ['release', 'deploy', 'main', 'production'].includes(a))) {
        score += 4;
        matchedSignals.push('intent:release_deploy');
      }
    }

    if (signals.isFridayWindow || signals.isWeekendWindow) {
      if (page.tags.includes('friday') || page.tags.includes('on-call')) {
        score += 5;
        matchedSignals.push('window:friday_weekend');
      }
    }

    if (signals.targetsMain && (page.tags.includes('main') || page.tags.includes('merge'))) {
      score += 4;
      matchedSignals.push('target:main');
    }

    for (const service of signals.affectedServices) {
      if (page.id.includes(service) || page.tags.includes(service) || page.appliesTo.includes(service)) {
        score += 6;
        matchedSignals.push(`service:${service}`);
      }
    }

    for (const token of tokens) {
      if (lowerContent.includes(token)) {
        score += 0.5;
      }
    }

    if (score >= 2) {
      scored.push({
        id: page.id,
        title: page.title,
        severity: page.severity,
        score: Number(score.toFixed(1)),
        matchedSignals: Array.from(new Set(matchedSignals)),
        excerpt: buildExcerpt(page.content, [...tokens, ...signals.affectedServices]),
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 4);
}
