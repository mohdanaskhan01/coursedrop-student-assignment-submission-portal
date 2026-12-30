export type CourseId = 'cloud-fundamentals' | 'data-structures';

export interface CourseInfo {
  id: CourseId;
  code: string;
  name: string;
  folder: string;
  instructor: string;
  description: string;
}

export interface SubmissionRecord {
  key: string;
  bucket: string;
  courseId: CourseId;
  courseCode: string;
  courseName: string;
  courseFolder: string;
  fileName: string;
  originalFileName: string;
  studentName: string;
  studentId: string;
  studentEmail: string;
  assignmentTitle: string;
  notes: string;
  sizeBytes: number;
  contentType: string;
  uploadedAt: string;
  updatedAt?: string;
  etag: string;
  storageMode: 's3' | 'local';
  isSample?: boolean;
}

export interface PortalConfig {
  bucketName: string;
  storageMode: 's3' | 'local';
  region: string | null;
  maxFileSizeMb: number;
  allowedExtensions: string[];
  courses: CourseInfo[];
}

export interface KitFile {
  name: string;
  relativePath: string;
  language: string;
  description: string;
  content: string;
}

export interface FilePreviewResponse {
  key: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  previewable: boolean;
  text?: string;
}
