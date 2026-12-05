import { useMemo } from 'react';
import { ArchiveJournalIssue, ISSUES } from '../data/clubData';
import { useRows } from './content';

interface IssueRow {
  slug: string;
  title: string;
  tagline: string | null;
  volume: number | null;
  number: number | null;
  published_on: string | null;
  cover_url: string | null;
  page_count: number | null;
  is_free: boolean;
  file_url: string | null;
}

function toIssue(row: IssueRow): ArchiveJournalIssue {
  const when = row.published_on ? new Date(`${row.published_on}T00:00:00`) : null;
  return {
    id: row.slug,
    journal: 'LAUMED Journal · LAUMED Journal Club',
    title: row.title,
    volume: row.volume ?? 0,
    number: row.number ?? 0,
    date: when ? when.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '',
    publishedAt: row.published_on ? row.published_on.slice(0, 7) : '',
    issn: '',
    pages: row.page_count ?? 0,
    size: '',
    format: 'PDF',
    tagline: row.tagline ?? '',
    cover: row.cover_url ?? '',
    file: row.file_url ?? '',
    downloadFilename: `${row.slug}.pdf`,
    articles: [],
    pdfArticles: [],
    isPaid: !row.is_free,
  };
}

// Database issues first, then the built-in ones. Merging (not replacing) means the two
// older issues, with their abstracts, stay on the site whatever the table holds.
export function useIssues(): ArchiveJournalIssue[] {
  const { rows, live } = useRows<IssueRow>('journal_issues', [], {
    select: 'slug, title, tagline, volume, number, published_on, cover_url, page_count, is_free, file_url',
    orderBy: 'published_on',
    ascending: false,
  });

  return useMemo(() => {
    if (!live) return ISSUES;
    const builtIn = new Set(ISSUES.map((i) => i.id));
    return [...rows.filter((r) => !builtIn.has(r.slug)).map(toIssue), ...ISSUES];
  }, [rows, live]);
}