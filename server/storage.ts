import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { CourseId, CourseInfo, PortalConfig, SubmissionRecord } from '../src/types.ts';

export const COURSES: CourseInfo[] = [
  {
    id: 'cloud-fundamentals',
    code: 'CS-210',
    name: 'Cloud Fundamentals',
    folder: 'cloud-fundamentals',
    instructor: 'Dr. R. Subramanian',
    description: 'IAM, VPC networking, object storage, and cloud architecture labs.',
  },
  {
    id: 'data-structures',
    code: 'CS-204',
    name: 'Data Structures',
    folder: 'data-structures',
    instructor: 'Prof. M. Alvarez',
    description: 'Trees, graphs, hashing, and complexity analysis problem sets.',
  },
];

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
export const MAX_FILE_SIZE_MB = 15;

export const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.docx',
  '.doc',
  '.txt',
  '.md',
  '.csv',
  '.xlsx',
  '.pptx',
  '.py',
  '.ipynb',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.json',
];

const PREVIEWABLE_EXTENSIONS = new Set(['.txt', '.md', '.csv', '.py', '.json']);
const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.py': 'text/x-python; charset=utf-8',
  '.ipynb': 'application/x-ipynb+json',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

const LOCAL_BUCKET_ROOT = path.resolve(process.cwd(), 's3-bucket-local');
const LOCAL_MANIFEST_PATH = path.resolve(LOCAL_BUCKET_ROOT, '_manifest.json');

interface S3EnvConfig {
  enabled: boolean;
  region: string;
  bucketName: string;
  client: S3Client | null;
}

function getStorageEnv(): S3EnvConfig {
  const region = process.env.AWS_REGION?.trim() || '';
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim() || '';
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim() || '';
  const bucketName = process.env.S3_BUCKET_NAME?.trim() || 'academic-submissions-portal';

  const hasAwsCreds = Boolean(region && accessKeyId && secretAccessKey && process.env.S3_BUCKET_NAME?.trim());

  if (hasAwsCreds) {
    return {
      enabled: true,
      region,
      bucketName,
      client: new S3Client({
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      }),
    };
  }

  return {
    enabled: false,
    region: '',
    bucketName,
    client: null,
  };
}

let cachedEnv: S3EnvConfig | null = null;
function storageEnv(): S3EnvConfig {
  if (!cachedEnv) {
    cachedEnv = getStorageEnv();
  }
  return cachedEnv;
}

export function getPortalConfig(): PortalConfig {
  const env = storageEnv();
  return {
    bucketName: env.bucketName,
    storageMode: env.enabled ? 's3' : 'local',
    region: env.enabled ? env.region : null,
    maxFileSizeMb: MAX_FILE_SIZE_MB,
    allowedExtensions: ALLOWED_EXTENSIONS,
    courses: COURSES,
  };
}

export function findCourse(courseId: string): CourseInfo | undefined {
  return COURSES.find((c) => c.id === courseId);
}

export function sanitizeSlug(input: string, fallback = 'student', maxLen = 40): string {
  const cleaned = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function sanitizeFilename(originalName: string): { safeName: string; ext: string } {
  const baseName = path.basename(originalName || 'assignment.txt');
  const ext = path.extname(baseName).toLowerCase();
  const stemRaw = baseName.slice(0, baseName.length - ext.length);
  const stem = stemRaw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  const safeStem = stem || 'assignment';
  return {
    safeName: `${safeStem}${ext}`,
    ext,
  };
}

export function isAllowedExtension(ext: string): boolean {
  return ALLOWED_EXTENSIONS.includes(ext.toLowerCase());
}

export function isPreviewableFileName(fileName: string): boolean {
  return PREVIEWABLE_EXTENSIONS.has(path.extname(fileName).toLowerCase());
}

export function resolveContentType(fileName: string, provided?: string): string {
  const ext = path.extname(fileName).toLowerCase();
  return MIME_BY_EXT[ext] || (provided && /^[\w.+-]+\/[\w.+-]+$/.test(provided) ? provided : 'application/octet-stream');
}

export function isValidObjectKey(key: string): { valid: boolean; course?: CourseInfo; fileName?: string } {
  if (!key || typeof key !== 'string' || key.includes('..') || key.includes('\\') || key.startsWith('/')) {
    return { valid: false };
  }
  const parts = key.split('/');
  if (parts.length !== 2) {
    return { valid: false };
  }
  const [folder, fileName] = parts;
  const course = COURSES.find((c) => c.folder === folder);
  if (!course || !fileName || !/^[a-zA-Z0-9._-]+$/.test(fileName) || fileName.startsWith('.')) {
    return { valid: false };
  }
  return { valid: true, course, fileName };
}

function resolveLocalObjectPath(key: string): string {
  const parsed = isValidObjectKey(key);
  if (!parsed.valid || !parsed.course || !parsed.fileName) {
    throw new Error('Invalid object key.');
  }
  const target = path.resolve(LOCAL_BUCKET_ROOT, parsed.course.folder, parsed.fileName);
  if (!target.startsWith(LOCAL_BUCKET_ROOT + path.sep)) {
    throw new Error('Resolved path escapes bucket root.');
  }
  return target;
}

function readLocalManifest(): SubmissionRecord[] {
  try {
    if (!fs.existsSync(LOCAL_MANIFEST_PATH)) {
      return [];
    }
    const raw = fs.readFileSync(LOCAL_MANIFEST_PATH, 'utf-8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeLocalManifest(records: SubmissionRecord[]): void {
  fs.mkdirSync(LOCAL_BUCKET_ROOT, { recursive: true });
  const tempPath = `${LOCAL_MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(records, null, 2), 'utf-8');
  fs.renameSync(tempPath, LOCAL_MANIFEST_PATH);
}

interface SampleSeed {
  courseId: CourseId;
  fileName: string;
  originalFileName: string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  assignmentTitle: string;
  notes: string;
  uploadedAt: string;
  content: string;
}

const SAMPLE_SEEDS: SampleSeed[] = [
  {
    courseId: 'cloud-fundamentals',
    fileName: '2026-12-18_s10421_ananya-patel_iam-least-privilege-lab.md',
    originalFileName: 'iam-least-privilege-lab.md',
    studentName: 'Ananya Patel',
    studentId: 'S10421',
    studentEmail: 'ananya.patel@university.edu',
    assignmentTitle: 'Lab 1: IAM Policies & Least Privilege',
    notes: 'Summary of IAM policy scoping across course folder prefixes.',
    uploadedAt: '2026-12-18T14:22:00.000Z',
    content: [
      '# Lab 1: IAM Policies & Least Privilege',
      'Student: Ananya Patel (S10421)',
      'Course: CS-210 Cloud Fundamentals',
      '',
      '## Objective',
      'Restrict student submission portal IAM credentials to PutObject and ListBucket',
      'operations on a single bucket and approved course folder prefixes.',
      '',
      '## Verification Notes',
      '- Confirmed PutObject succeeds inside cloud-fundamentals/',
      '- Confirmed DeleteObject is scoped for coordinator cleanup only',
      '- Confirmed public bucket ACLs remain disabled',
      '',
    ].join('\n'),
  },
  {
    courseId: 'cloud-fundamentals',
    fileName: '2026-12-20_s10488_marcus-chen_vpc-subnet-architecture.txt',
    originalFileName: 'vpc-subnet-architecture.txt',
    studentName: 'Marcus Chen',
    studentId: 'S10488',
    studentEmail: 'marcus.chen@university.edu',
    assignmentTitle: 'Assignment 2: VPC & Subnet Design',
    notes: 'Includes CIDR breakdown for public and private subnets.',
    uploadedAt: '2026-12-20T09:45:00.000Z',
    content: [
      'CS-210 Cloud Fundamentals — Assignment 2',
      'Student: Marcus Chen (S10488)',
      '---------------------------------------',
      'VPC CIDR Block: 10.0.0.0/16',
      'Public Subnet A: 10.0.1.0/24 (us-east-1a)',
      'Public Subnet B: 10.0.2.0/24 (us-east-1b)',
      'Private Subnet A: 10.0.10.0/24 (us-east-1a)',
      'Private Subnet B: 10.0.11.0/24 (us-east-1b)',
      '',
      'Note: S3 Gateway Endpoint attached to private route tables',
      'so workloads reach S3 without traversing the public internet.',
      '',
    ].join('\n'),
  },
  {
    courseId: 'cloud-fundamentals',
    fileName: '2026-12-22_s10503_sofia-ramirez_s3-lifecycle-notes.md',
    originalFileName: 's3-lifecycle-notes.md',
    studentName: 'Sofia Ramirez',
    studentId: 'S10503',
    studentEmail: 'sofia.ramirez@university.edu',
    assignmentTitle: 'Lab 3: S3 Storage Classes & Lifecycle',
    notes: 'Archiving policy recommendation for completed semester folders.',
    uploadedAt: '2026-12-22T18:10:00.000Z',
    content: [
      '# Lab 3: S3 Storage Classes & Lifecycle Rules',
      'Student: Sofia Ramirez (S10503)',
      '',
      '| Days Since Upload | Storage Class | Reason |',
      '| --- | --- | --- |',
      '| 0 - 30 | S3 Standard | Active grading window |',
      '| 31 - 120 | S3 Standard-IA | Occasional grade appeals |',
      '| 121 - 365 | S3 Glacier Instant | Department archive |',
      '',
      'Prefix rules keep each course folder managed independently.',
      '',
    ].join('\n'),
  },
  {
    courseId: 'data-structures',
    fileName: '2026-12-19_s10394_david-kim_bst-traversal-analysis.md',
    originalFileName: 'bst-traversal-analysis.md',
    studentName: 'David Kim',
    studentId: 'S10394',
    studentEmail: 'david.kim@university.edu',
    assignmentTitle: 'Problem Set 4: Binary Search Trees',
    notes: 'Write-up comparing recursive and iterative inorder traversal.',
    uploadedAt: '2026-12-19T16:05:00.000Z',
    content: [
      '# Problem Set 4: Binary Search Tree Traversals',
      'Student: David Kim (S10394)',
      'Course: CS-204 Data Structures',
      '',
      '## Complexity Summary',
      '- Inorder (recursive): O(n) time, O(h) call stack space',
      '- Inorder (iterative stack): O(n) time, O(h) explicit stack space',
      '- Level-order (queue): O(n) time, O(w) queue space',
      '',
      'Both approaches return sorted keys for a valid BST.',
      '',
    ].join('\n'),
  },
  {
    courseId: 'data-structures',
    fileName: '2026-12-21_s10412_elena-brooks_hash-table-benchmark.csv',
    originalFileName: 'hash-table-benchmark.csv',
    studentName: 'Elena Brooks',
    studentId: 'S10412',
    studentEmail: 'elena.brooks@university.edu',
    assignmentTitle: 'Lab 5: Hash Table Collision Benchmarks',
    notes: 'Load factor measurements for chaining vs linear probing.',
    uploadedAt: '2026-12-21T11:30:00.000Z',
    content: [
      'load_factor,chaining_avg_probes,linear_probing_avg_probes',
      '0.25,1.12,1.17',
      '0.50,1.25,1.50',
      '0.75,1.38,2.50',
      '0.90,1.45,5.50',
      '',
    ].join('\n'),
  },
];

export function ensureLocalBucketSeeded(): void {
  const env = storageEnv();
  if (env.enabled) {
    return;
  }

  fs.mkdirSync(LOCAL_BUCKET_ROOT, { recursive: true });
  for (const course of COURSES) {
    fs.mkdirSync(path.resolve(LOCAL_BUCKET_ROOT, course.folder), { recursive: true });
  }

  if (fs.existsSync(LOCAL_MANIFEST_PATH)) {
    return;
  }

  const seededRecords: SubmissionRecord[] = [];
  for (const sample of SAMPLE_SEEDS) {
    const course = findCourse(sample.courseId);
    if (!course) continue;
    const key = `${course.folder}/${sample.fileName}`;
    const absPath = resolveLocalObjectPath(key);
    const buffer = Buffer.from(sample.content, 'utf-8');
    fs.writeFileSync(absPath, buffer);
    const etag = crypto.createHash('md5').update(buffer).digest('hex');

    seededRecords.push({
      key,
      bucket: env.bucketName,
      courseId: course.id,
      courseCode: course.code,
      courseName: course.name,
      courseFolder: course.folder,
      fileName: sample.fileName,
      originalFileName: sample.originalFileName,
      studentName: sample.studentName,
      studentId: sample.studentId,
      studentEmail: sample.studentEmail,
      assignmentTitle: sample.assignmentTitle,
      notes: sample.notes,
      sizeBytes: buffer.byteLength,
      contentType: resolveContentType(sample.fileName),
      uploadedAt: sample.uploadedAt,
      etag,
      storageMode: 'local',
      isSample: true,
    });
  }

  writeLocalManifest(seededRecords);
}

export async function listSubmissions(courseId?: string): Promise<SubmissionRecord[]> {
  const env = storageEnv();
  const targetCourses = courseId ? COURSES.filter((c) => c.id === courseId) : COURSES;
  if (targetCourses.length === 0) {
    return [];
  }

  if (!env.enabled || !env.client) {
    ensureLocalBucketSeeded();
    const manifest = readLocalManifest();
    const allowedFolders = new Set(targetCourses.map((c) => c.folder));
    return manifest
      .filter((r) => {
        if (!allowedFolders.has(r.courseFolder) || !isValidObjectKey(r.key).valid) {
          return false;
        }
        return fs.existsSync(resolveLocalObjectPath(r.key));
      })
      .map((r) => ({ ...r, bucket: env.bucketName, storageMode: 'local' as const }))
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
  }

  const results: SubmissionRecord[] = [];
  for (const course of targetCourses) {
    const items: Array<{ Key?: string; Size?: number; LastModified?: Date; ETag?: string }> = [];
    let continuationToken: string | undefined;
    do {
      const listed = await env.client.send(
        new ListObjectsV2Command({
          Bucket: env.bucketName,
          Prefix: `${course.folder}/`,
          ContinuationToken: continuationToken,
        })
      );
      for (const obj of listed.Contents || []) {
        if (obj.Key && obj.Key !== `${course.folder}/`) {
          items.push(obj);
        }
      }
      continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);
    for (const obj of items) {
      const key = obj.Key as string;
      const fileName = key.split('/').slice(1).join('/');
      let meta: Record<string, string> = {};
      let contentType = resolveContentType(fileName);
      try {
        const head = await env.client.send(
          new HeadObjectCommand({
            Bucket: env.bucketName,
            Key: key,
          })
        );
        meta = head.Metadata || {};
        if (head.ContentType) {
          contentType = head.ContentType;
        }
      } catch {
        // Proceed with basic listing metadata if HeadObject fails
      }

      results.push({
        key,
        bucket: env.bucketName,
        courseId: course.id,
        courseCode: course.code,
        courseName: course.name,
        courseFolder: course.folder,
        fileName,
        originalFileName: meta['original-filename'] || fileName,
        studentName: meta['student-name'] || 'Unknown Student',
        studentId: meta['student-id'] || '',
        studentEmail: meta['student-email'] || '',
        assignmentTitle: meta['assignment-title'] || fileName,
        notes: meta['notes'] || '',
        sizeBytes: obj.Size || 0,
        contentType,
        uploadedAt: (obj.LastModified || new Date()).toISOString(),
        updatedAt: meta['updated-at'] || undefined,
        etag: (obj.ETag || '').replace(/"/g, ''),
        storageMode: 's3',
      });
    }
  }

  return results.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
}

export interface SaveSubmissionInput {
  courseId: string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  assignmentTitle: string;
  notes: string;
  originalFileName: string;
  mimeType: string;
  buffer: Buffer;
}

export async function saveSubmission(input: SaveSubmissionInput): Promise<SubmissionRecord> {
  const course = findCourse(input.courseId);
  if (!course) {
    throw new Error('Selected course is not recognized.');
  }

  const { safeName, ext } = sanitizeFilename(input.originalFileName);
  if (!isAllowedExtension(ext)) {
    throw new Error(`File type "${ext || 'unknown'}" is not permitted. Allowed types: ${ALLOWED_EXTENSIONS.join(', ')}`);
  }

  const datePrefix = new Date().toISOString().slice(0, 10);
  const shortId = crypto.randomBytes(2).toString('hex');
  const studentSlug = sanitizeSlug(input.studentName, 'student', 28);
  const idSlug = input.studentId.trim()
    ? `${sanitizeSlug(input.studentId, 'id', 11)}-${shortId}`
    : shortId;
  const storedFileName = `${datePrefix}_${idSlug}_${studentSlug}_${safeName}`;
  const key = `${course.folder}/${storedFileName}`;
  const contentType = resolveContentType(storedFileName, input.mimeType);
  const uploadedAt = new Date().toISOString();
  const etag = crypto.createHash('md5').update(input.buffer).digest('hex');

  const env = storageEnv();
  const record: SubmissionRecord = {
    key,
    bucket: env.bucketName,
    courseId: course.id,
    courseCode: course.code,
    courseName: course.name,
    courseFolder: course.folder,
    fileName: storedFileName,
    originalFileName: path.basename(input.originalFileName),
    studentName: input.studentName,
    studentId: input.studentId,
    studentEmail: input.studentEmail,
    assignmentTitle: input.assignmentTitle,
    notes: input.notes,
    sizeBytes: input.buffer.byteLength,
    contentType,
    uploadedAt,
    etag,
    storageMode: env.enabled ? 's3' : 'local',
  };

  if (env.enabled && env.client) {
    await env.client.send(
      new PutObjectCommand({
        Bucket: env.bucketName,
        Key: key,
        Body: input.buffer,
        ContentType: contentType,
        Metadata: {
          'student-name': encodeHeaderAscii(input.studentName),
          'student-id': encodeHeaderAscii(input.studentId),
          'student-email': encodeHeaderAscii(input.studentEmail),
          'assignment-title': encodeHeaderAscii(input.assignmentTitle),
          'original-filename': encodeHeaderAscii(path.basename(input.originalFileName)),
          notes: encodeHeaderAscii(input.notes.slice(0, 300)),
        },
      })
    );
    return record;
  }

  ensureLocalBucketSeeded();
  const absPath = resolveLocalObjectPath(key);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  fs.writeFileSync(absPath, input.buffer);

  const manifest = readLocalManifest().filter((r) => r.key !== key);
  manifest.unshift(record);
  writeLocalManifest(manifest);
  return record;
}

function encodeHeaderAscii(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, ' ').trim().slice(0, 256);
}

function encodeCopySource(bucket: string, key: string): string {
  return `${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

export interface UpdateSubmissionInput {
  key: string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  assignmentTitle: string;
  notes: string;
}

export async function updateSubmission(input: UpdateSubmissionInput): Promise<SubmissionRecord> {
  const parsed = isValidObjectKey(input.key);
  if (!parsed.valid || !parsed.course || !parsed.fileName) {
    throw new Error('Invalid object key.');
  }

  const env = storageEnv();
  const updatedAt = new Date().toISOString();

  // Update metadata in place without deleting any stored object
  if (env.enabled && env.client) {
    let headMeta: Record<string, string> = {};
    let contentType = resolveContentType(parsed.fileName);
    let sizeBytes = 0;
    let uploadedAt = updatedAt;
    let etag = '';

    try {
      const head = await env.client.send(
        new HeadObjectCommand({
          Bucket: env.bucketName,
          Key: input.key,
        })
      );
      headMeta = head.Metadata || {};
      if (head.ContentType) contentType = head.ContentType;
      sizeBytes = head.ContentLength || 0;
      uploadedAt = (head.LastModified || new Date()).toISOString();
      etag = (head.ETag || '').replace(/"/g, '');
    } catch {
      throw new Error('Submission file not found.');
    }

    const originalFileName = headMeta['original-filename'] || parsed.fileName;

    await env.client.send(
      new CopyObjectCommand({
        Bucket: env.bucketName,
        CopySource: encodeCopySource(env.bucketName, input.key),
        Key: input.key,
        ContentType: contentType,
        MetadataDirective: 'REPLACE',
        Metadata: {
          'student-name': encodeHeaderAscii(input.studentName),
          'student-id': encodeHeaderAscii(input.studentId),
          'student-email': encodeHeaderAscii(input.studentEmail),
          'assignment-title': encodeHeaderAscii(input.assignmentTitle),
          'original-filename': encodeHeaderAscii(originalFileName),
          notes: encodeHeaderAscii(input.notes.slice(0, 300)),
          'updated-at': updatedAt,
        },
      })
    );

    return {
      key: input.key,
      bucket: env.bucketName,
      courseId: parsed.course.id,
      courseCode: parsed.course.code,
      courseName: parsed.course.name,
      courseFolder: parsed.course.folder,
      fileName: parsed.fileName,
      originalFileName,
      studentName: input.studentName,
      studentId: input.studentId,
      studentEmail: input.studentEmail,
      assignmentTitle: input.assignmentTitle,
      notes: input.notes,
      sizeBytes,
      contentType,
      uploadedAt,
      updatedAt,
      etag,
      storageMode: 's3',
    };
  }

  ensureLocalBucketSeeded();
  const absPath = resolveLocalObjectPath(input.key);
  if (!fs.existsSync(absPath)) {
    throw new Error('Submission file not found.');
  }

  const manifest = readLocalManifest();
  const existing = manifest.find((r) => r.key === input.key);
  if (!existing) {
    throw new Error('Submission record not found.');
  }

  const updatedRecord: SubmissionRecord = {
    ...existing,
    bucket: env.bucketName,
    studentName: input.studentName,
    studentId: input.studentId,
    studentEmail: input.studentEmail,
    assignmentTitle: input.assignmentTitle,
    notes: input.notes,
    updatedAt,
    storageMode: 'local',
  };

  const nextManifest = manifest.map((r) => (r.key === input.key ? updatedRecord : r));
  writeLocalManifest(nextManifest);
  return updatedRecord;
}

export async function getSubmissionObject(key: string): Promise<{
  buffer: Buffer;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}> {
  const parsed = isValidObjectKey(key);
  if (!parsed.valid || !parsed.fileName) {
    throw new Error('Invalid object key.');
  }

  const env = storageEnv();
  if (env.enabled && env.client) {
    const response = await env.client.send(
      new GetObjectCommand({
        Bucket: env.bucketName,
        Key: key,
      })
    );
    const bytes = await response.Body?.transformToByteArray();
    if (!bytes) {
      throw new Error('Object body is empty.');
    }
    const buffer = Buffer.from(bytes);
    return {
      buffer,
      fileName: parsed.fileName,
      contentType: response.ContentType || resolveContentType(parsed.fileName),
      sizeBytes: buffer.byteLength,
    };
  }

  ensureLocalBucketSeeded();
  const absPath = resolveLocalObjectPath(key);
  if (!fs.existsSync(absPath)) {
    throw new Error('File not found.');
  }
  const buffer = fs.readFileSync(absPath);
  return {
    buffer,
    fileName: parsed.fileName,
    contentType: resolveContentType(parsed.fileName),
    sizeBytes: buffer.byteLength,
  };
}


