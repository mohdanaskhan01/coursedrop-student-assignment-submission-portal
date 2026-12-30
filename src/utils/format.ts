export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function slugifyPreview(input: string, fallback: string, maxLen = 28): string {
  const cleaned = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function buildPreviewKey(
  courseFolder: string,
  studentName: string,
  studentId: string,
  fileName: string
): string {
  const datePrefix = new Date().toISOString().slice(0, 10);
  const idPart = slugifyPreview(studentId, 'auto', 16);
  const namePart = slugifyPreview(studentName, 'student-name', 28);

  const rawFile = fileName.trim() || 'assignment.pdf';
  const dotIdx = rawFile.lastIndexOf('.');
  const stem = dotIdx > 0 ? rawFile.slice(0, dotIdx) : rawFile;
  const ext = dotIdx > 0 ? rawFile.slice(dotIdx).toLowerCase() : '';
  const safeStem = stem
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'assignment';

  return `${courseFolder}/${datePrefix}_${idPart}_${namePart}_${safeStem}${ext}`;
}
