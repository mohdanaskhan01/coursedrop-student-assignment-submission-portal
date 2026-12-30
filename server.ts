import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  ensureLocalBucketSeeded,
  findCourse,
  getPortalConfig,
  getSubmissionObject,
  isAllowedExtension,
  isPreviewableFileName,
  isValidObjectKey,
  listSubmissions,
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_MB,
  saveSubmission,
  updateSubmission,
} from './server/storage.ts';
import type { KitFile } from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const STREAMLIT_KIT_DIR = path.resolve(process.cwd(), 'streamlit_app');

const KIT_METADATA: Array<{ name: string; language: string; description: string }> = [
  {
    name: 'app.py',
    language: 'python',
    description: 'Complete Streamlit + Boto3 assignment portal with course folder upload and object listing.',
  },
  {
    name: 'requirements.txt',
    language: 'text',
    description: 'Minimal Python dependencies for running the local Streamlit interface.',
  },
  {
    name: 'README.md',
    language: 'markdown',
    description: 'Bucket setup guide, sample IAM policy, and local run instructions.',
  },
];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!isAllowedExtension(ext)) {
      cb(new Error(`File type "${ext || 'unknown'}" is not allowed.`));
      return;
    }
    cb(null, true);
  },
});

function readKitFiles(): KitFile[] {
  const files: KitFile[] = [];
  for (const item of KIT_METADATA) {
    const filePath = path.resolve(STREAMLIT_KIT_DIR, item.name);
    if (!filePath.startsWith(STREAMLIT_KIT_DIR + path.sep)) {
      continue;
    }
    if (fs.existsSync(filePath)) {
      files.push({
        name: item.name,
        relativePath: `streamlit_app/${item.name}`,
        language: item.language,
        description: item.description,
        content: fs.readFileSync(filePath, 'utf-8'),
      });
    }
  }
  return files;
}

function validateSubmissionFields(body: Record<string, unknown>): {
  error?: string;
  fields?: {
    courseId: string;
    studentName: string;
    studentId: string;
    studentEmail: string;
    assignmentTitle: string;
    notes: string;
  };
} {
  const courseId = typeof body.courseId === 'string' ? body.courseId.trim() : '';
  const studentName = typeof body.studentName === 'string' ? body.studentName.trim() : '';
  const studentId = typeof body.studentId === 'string' ? body.studentId.trim() : '';
  const studentEmail = typeof body.studentEmail === 'string' ? body.studentEmail.trim() : '';
  const assignmentTitle = typeof body.assignmentTitle === 'string' ? body.assignmentTitle.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';

  if (!findCourse(courseId)) {
    return { error: 'Please choose a valid course folder.' };
  }
  if (studentName.length < 2 || studentName.length > 100) {
    return { error: 'Please enter the student full name (2–100 characters).' };
  }
  if (studentId.length > 40) {
    return { error: 'Student ID must be 40 characters or fewer.' };
  }
  if (studentEmail.length > 120) {
    return { error: 'Email address must be 120 characters or fewer.' };
  }
  if (studentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail)) {
    return { error: 'Please enter a valid email address or leave it blank.' };
  }
  if (assignmentTitle.length < 2 || assignmentTitle.length > 120) {
    return { error: 'Please enter an assignment title (2–120 characters).' };
  }
  if (notes.length > 500) {
    return { error: 'Notes must be 500 characters or fewer.' };
  }

  return {
    fields: { courseId, studentName, studentId, studentEmail, assignmentTitle, notes },
  };
}

function buildContentDisposition(fileName: string): string {
  const asciiName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const encoded = encodeURIComponent(fileName);
  return `attachment; filename="${asciiName}"; filename*=UTF-8''${encoded}`;
}

async function startServer() {
  ensureLocalBucketSeeded();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/config', (_req, res) => {
    res.json(getPortalConfig());
  });

  app.get('/api/submissions', async (req, res) => {
    try {
      const courseId = typeof req.query.courseId === 'string' && req.query.courseId.trim() !== 'all'
        ? req.query.courseId.trim()
        : undefined;

      if (courseId && !findCourse(courseId)) {
        res.status(400).json({ error: 'Unknown course filter.' });
        return;
      }

      const submissions = await listSubmissions(courseId);
      const config = getPortalConfig();
      res.json({
        bucketName: config.bucketName,
        storageMode: config.storageMode,
        submissions,
      });
    } catch (error) {
      console.error('Failed to list submissions:', error);
      res.status(500).json({ error: 'Unable to load submissions from storage.' });
    }
  });

  app.post('/api/submissions', (req, res) => {
    upload.single('file')(req, res, async (uploadErr: unknown) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: `File exceeds the ${MAX_FILE_SIZE_MB} MB upload limit.` });
          return;
        }
        const message = uploadErr instanceof Error ? uploadErr.message : 'File upload failed.';
        res.status(400).json({ error: message });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Please select an assignment file to upload.' });
        return;
      }
      if (file.size === 0) {
        res.status(400).json({ error: 'Selected file is empty. Please attach a file with content.' });
        return;
      }

      const validation = validateSubmissionFields(req.body || {});
      if (validation.error || !validation.fields) {
        res.status(400).json({ error: validation.error || 'Invalid submission fields.' });
        return;
      }

      try {
        const record = await saveSubmission({
          ...validation.fields,
          originalFileName: file.originalname,
          mimeType: file.mimetype,
          buffer: file.buffer,
        });
        res.status(201).json({ submission: record });
      } catch (error) {
        console.error('Failed to save submission:', error);
        const message = error instanceof Error ? error.message : 'Unable to save assignment file.';
        res.status(500).json({ error: message });
      }
    });
  });

  app.put('/api/submissions', async (req, res) => {
    const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
    const parsedKey = isValidObjectKey(key);
    if (!parsedKey.valid || !parsedKey.course) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    const validation = validateSubmissionFields({
      ...req.body,
      courseId: parsedKey.course.id,
    });
    if (validation.error || !validation.fields) {
      res.status(400).json({ error: validation.error || 'Invalid submission fields.' });
      return;
    }

    try {
      const updated = await updateSubmission({
        key,
        studentName: validation.fields.studentName,
        studentId: validation.fields.studentId,
        studentEmail: validation.fields.studentEmail,
        assignmentTitle: validation.fields.assignmentTitle,
        notes: validation.fields.notes,
      });
      res.json({ submission: updated, previousKey: key });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to update submission.';
      const status = /not found/i.test(message) ? 404 : /invalid/i.test(message) ? 400 : 500;
      if (status === 500) {
        console.error('Failed to update submission:', error);
      }
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/submissions/preview', async (req, res) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    if (!isValidObjectKey(key).valid) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    try {
      const obj = await getSubmissionObject(key);
      const previewable = isPreviewableFileName(obj.fileName) && obj.sizeBytes <= 256 * 1024;
      res.json({
        key,
        fileName: obj.fileName,
        contentType: obj.contentType,
        sizeBytes: obj.sizeBytes,
        previewable,
        text: previewable ? obj.buffer.toString('utf-8') : undefined,
      });
    } catch {
      res.status(404).json({ error: 'Submission file not found.' });
    }
  });

  app.get('/api/submissions/download', async (req, res) => {
    const key = typeof req.query.key === 'string' ? req.query.key : '';
    if (!isValidObjectKey(key).valid) {
      res.status(400).json({ error: 'Invalid file key.' });
      return;
    }

    try {
      const obj = await getSubmissionObject(key);
      res.setHeader('Content-Type', obj.contentType);
      res.setHeader('Content-Disposition', buildContentDisposition(obj.fileName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Length', String(obj.sizeBytes));
      res.send(obj.buffer);
    } catch {
      res.status(404).json({ error: 'Submission file not found.' });
    }
  });

  app.delete('/api/submissions', (_req, res) => {
    res.status(403).json({ error: 'Deletion is disabled. Students only have upload and read access.' });
  });

  app.get('/api/streamlit-kit', (_req, res) => {
    res.json({ files: readKitFiles() });
  });

  app.get('/api/streamlit-kit/:name', (req, res) => {
    const name = req.params.name;
    const allowed = KIT_METADATA.find((item) => item.name === name);
    if (!allowed) {
      res.status(404).json({ error: 'Kit file not found.' });
      return;
    }
    const filePath = path.resolve(STREAMLIT_KIT_DIR, allowed.name);
    if (!filePath.startsWith(STREAMLIT_KIT_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Kit file not found.' });
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', buildContentDisposition(allowed.name));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(fs.readFileSync(filePath, 'utf-8'));
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CourseDrop server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
