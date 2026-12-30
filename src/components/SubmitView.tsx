import { useRef, useState } from 'react';
import type { DragEvent, FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Pencil,
  Upload,
  X,
} from 'lucide-react';
import { EditSubmissionDrawer } from './EditSubmissionDrawer.tsx';
import type { CourseId, PortalConfig, SubmissionRecord } from '../types.ts';
import { formatBytes, formatDateTime } from '../utils/format.ts';

const HERO_IMAGE_URL = '/src/assets/images/hero_academic_desk_1798451442740.jpg';

interface SubmitViewProps {
  config: PortalConfig;
  countsByCourse: Record<string, number>;
  onSubmitted: (record: SubmissionRecord) => void;
  onUpdated: (previousKey: string, updated: SubmissionRecord) => void;
  onOpenFolder: (courseId: CourseId) => void;
}

export function SubmitView({ config, countsByCourse, onSubmitted, onUpdated, onOpenFolder }: SubmitViewProps) {
  const [courseId, setCourseId] = useState<CourseId>(config.courses[0]?.id ?? 'cloud-fundamentals');
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmissionRecord | null>(null);
  const [editingReceipt, setEditingReceipt] = useState(false);
  const [receiptUpdated, setReceiptUpdated] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectedCourse = config.courses.find((c) => c.id === courseId) ?? config.courses[0];

  const stepCourseDone = Boolean(courseId);
  const stepDetailsDone = studentName.trim().length >= 2 && assignmentTitle.trim().length >= 2;
  const stepFileDone = Boolean(selectedFile);

  function validateAndAttachFile(file: File | undefined) {
    if (!file) return;
    setErrorMessage(null);

    const extIndex = file.name.lastIndexOf('.');
    const ext = extIndex >= 0 ? file.name.slice(extIndex).toLowerCase() : '';
    if (!config.allowedExtensions.includes(ext)) {
      setErrorMessage(
        `File type "${ext || 'unknown'}" is not accepted. Allowed: ${config.allowedExtensions.join(', ')}`
      );
      return;
    }

    if (file.size === 0) {
      setErrorMessage('Selected file is empty. Please choose a file with content.');
      return;
    }

    if (file.size > config.maxFileSizeMb * 1024 * 1024) {
      setErrorMessage(`Selected file exceeds the ${config.maxFileSizeMb} MB limit.`);
      return;
    }

    setSelectedFile(file);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    validateAndAttachFile(e.dataTransfer.files?.[0]);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (studentName.trim().length < 2) {
      setErrorMessage('Enter your full name before submitting.');
      return;
    }
    if (studentEmail.trim().length > 120) {
      setErrorMessage('Email address must be 120 characters or fewer.');
      return;
    }
    if (studentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(studentEmail.trim())) {
      setErrorMessage('Enter a valid email address or leave the field blank.');
      return;
    }
    if (assignmentTitle.trim().length < 2) {
      setErrorMessage('Enter an assignment title before submitting.');
      return;
    }
    if (!selectedFile) {
      setErrorMessage('Attach an assignment file to submit.');
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('courseId', courseId);
      formData.append('studentName', studentName.trim());
      formData.append('studentId', studentId.trim());
      formData.append('studentEmail', studentEmail.trim());
      formData.append('assignmentTitle', assignmentTitle.trim());
      formData.append('notes', notes.trim());
      formData.append('file', selectedFile);

      const response = await fetch('/api/submissions', {
        method: 'POST',
        body: formData,
      });
      const rawText = await response.text();
      let payload: { error?: string; submission?: SubmissionRecord } = {};
      try {
        payload = rawText ? JSON.parse(rawText) : {};
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.submission) {
        setErrorMessage(payload.error || 'Upload failed. Please try again.');
        return;
      }

      const record: SubmissionRecord = payload.submission;
      setReceipt(record);
      onSubmitted(record);
    } catch {
      setErrorMessage('Unable to reach the server. Please try again.');
    } finally {
      setIsUploading(false);
    }
  }

  function handleResetForNew() {
    setReceipt(null);
    setEditingReceipt(false);
    setReceiptUpdated(false);
    setErrorMessage(null);
    setStudentName('');
    setStudentId('');
    setStudentEmail('');
    setAssignmentTitle('');
    setNotes('');
    setSelectedFile(null);
    setCopiedRef(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleCopyReference(refText: string) {
    try {
      await navigator.clipboard.writeText(refText);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  if (receipt) {
    const referenceId = receipt.etag.slice(0, 12).toUpperCase();
    return (
      <div className="max-w-[740px] space-y-8">
        <header className="space-y-2.5">
          <div className="flex items-center gap-2 text-[#1F5C4A] text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{receiptUpdated ? 'Changes saved' : 'Submission received'}</span>
          </div>
          <h1 className="text-[clamp(2rem,3.6vw,2.75rem)] font-bold tracking-tight text-[#1A1F1C] leading-[1.1]">
            Your assignment is filed.
          </h1>
          <p className="text-[15px] text-[#4B554F]">
            Saved in the <span className="font-medium text-[#1A1F1C]">{receipt.courseName}</span> folder and ready for instructor review.
          </p>
        </header>

        <div className="bg-white border border-[#E1E1DA] rounded-2xl overflow-hidden">
          <div className="px-6 sm:px-8 py-5 bg-[#FAFBF9] border-b border-[#E1E1DA] flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#66706A]">Confirmation reference</p>
              <p className="font-mono text-base font-medium text-[#1A1F1C] tabular-nums mt-0.5">
                {referenceId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleCopyReference(referenceId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedRef ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#1F5C4A]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy reference</span>
                </>
              )}
            </button>
          </div>

          <div className="px-6 sm:px-8 py-2">
            <dl className="divide-y divide-[#E1E1DA] text-sm">
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">Student</dt>
                <dd className="col-span-2 text-[#1A1F1C] font-medium">
                  {receipt.studentName}
                  {receipt.studentId ? ` · ${receipt.studentId}` : ''}
                </dd>
              </div>
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">Course</dt>
                <dd className="col-span-2 text-[#1A1F1C]">
                  {receipt.courseName}
                  <span className="ml-2 font-mono text-xs text-[#66706A]">{receipt.courseCode}</span>
                </dd>
              </div>
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">Assignment</dt>
                <dd className="col-span-2 text-[#1A1F1C]">{receipt.assignmentTitle}</dd>
              </div>
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">File</dt>
                <dd className="col-span-2 text-[#1A1F1C] font-mono text-[12.5px] break-all">
                  {receipt.originalFileName}
                </dd>
              </div>
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">Size</dt>
                <dd className="col-span-2 font-mono tabular-nums text-[13px] text-[#1A1F1C]">
                  {formatBytes(receipt.sizeBytes)}
                </dd>
              </div>
              <div className="py-3.5 grid grid-cols-3 gap-4">
                <dt className="text-[#66706A]">Received</dt>
                <dd className="col-span-2 tabular-nums text-[#1A1F1C]">
                  {formatDateTime(receipt.uploadedAt)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="px-6 sm:px-8 py-5 bg-[#FAFBF9] border-t border-[#E1E1DA] flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenFolder(receipt.courseId)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1F5C4A] hover:bg-[#174739] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Course Folder</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setEditingReceipt(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              <span>Edit Submission</span>
            </button>
            <a
              href={`/api/submissions/download?key=${encodeURIComponent(receipt.key)}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>Download Copy</span>
            </a>
            <button
              type="button"
              onClick={handleResetForNew}
              className="px-4 py-2.5 text-sm font-medium text-[#4B554F] hover:text-[#1A1F1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Submit Another
            </button>
          </div>
        </div>

        {editingReceipt && (
          <EditSubmissionDrawer
            record={receipt}
            onClose={() => setEditingReceipt(false)}
            onSaved={(previousKey, updated) => {
              setEditingReceipt(false);
              setReceipt(updated);
              setReceiptUpdated(true);
              onUpdated(previousKey, updated);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Editorial hero card */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E1E1DA] bg-[#E8E7E1] min-h-[200px] sm:min-h-[220px] flex items-end">
        {!heroFailed && (
          <img
            src={HERO_IMAGE_URL}
            alt="Sunlit university desk with linen notebook and stone wall"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#F4F4F1]/95 via-[#F4F4F1]/82 to-[#F4F4F1]/20"
          aria-hidden="true"
        />
        <div className="relative z-10 w-full p-6 sm:p-9 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-xl space-y-2">
            <h1 className="text-[clamp(2rem,3.6vw,2.85rem)] font-bold tracking-tight leading-[1.08] text-[#1A1F1C]">
              Submit an assignment
            </h1>
            <p className="text-[15px] leading-relaxed text-[#37413B]">
              One calm desk for turning in coursework. Select your class, add your details, and upload your file.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenFolder(selectedCourse.id)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1A1F1C] bg-white/95 hover:bg-white border border-[#C9C9C0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Browse {selectedCourse.name}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Main form container */}
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white border border-[#E1E1DA] rounded-2xl overflow-hidden"
      >
        {/* Live 3-step progress bar */}
        <div className="px-6 sm:px-8 py-4 bg-[#FAFBF9] border-b border-[#E1E1DA] flex flex-wrap items-center gap-x-8 gap-y-2 text-xs font-medium">
          {[
            { label: '01. Select course', done: stepCourseDone },
            { label: '02. Add details', done: stepDetailsDone },
            { label: '03. Attach file', done: stepFileDone },
          ].map((step) => (
            <div
              key={step.label}
              className={`flex items-center gap-2 transition-colors ${
                step.done ? 'text-[#1F5C4A]' : 'text-[#66706A]'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                  step.done
                    ? 'bg-[#1F5C4A] border-[#1F5C4A] text-white'
                    : 'border-[#C9C9C0] bg-white'
                }`}
                aria-hidden="true"
              >
                {step.done && <Check className="w-2.5 h-2.5 stroke-[3]" />}
              </span>
              <span className="whitespace-nowrap">{step.label}</span>
            </div>
          ))}
        </div>

        <div className="px-6 sm:px-8 divide-y divide-[#E1E1DA]">
          {/* Course */}
          <div className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-sm font-semibold text-[#1A1F1C] font-sans">Course</h2>
              <p className="text-xs text-[#66706A] leading-relaxed">
                Your file goes straight into the matching course folder.
              </p>
            </div>
            <div
              className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3"
              role="radiogroup"
              aria-label="Course"
            >
              {config.courses.map((course) => {
                const active = course.id === courseId;
                const count = countsByCourse[course.id] || 0;
                return (
                  <button
                    key={course.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setCourseId(course.id)}
                    className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-[#1F5C4A] bg-[#E8F1EE]'
                        : 'border-[#E1E1DA] bg-white hover:border-[#B7BDB7] hover:bg-[#FAFBF9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-[#66706A]">{course.code}</span>
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          active ? 'border-[#1F5C4A] bg-[#1F5C4A] text-white' : 'border-[#C9C9C0]'
                        }`}
                        aria-hidden="true"
                      >
                        {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </div>
                    <p className="mt-2 text-[15.5px] font-semibold text-[#1A1F1C]">
                      {course.name}
                    </p>
                    <p className="mt-1 text-xs text-[#66706A] tabular-nums">
                      {course.instructor}
                      <span className="mx-1.5 text-[#C9C9C0]" aria-hidden="true">·</span>
                      {count} {count === 1 ? 'file' : 'files'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Student details */}
          <div className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-sm font-semibold text-[#1A1F1C] font-sans">Student details</h2>
              <p className="text-xs text-[#66706A] leading-relaxed">
                Identify who is submitting this coursework.
              </p>
            </div>
            <div className="md:col-span-8 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="studentName" className="block text-[13px] font-medium text-[#37413B]">
                    Full name <span className="text-[#B42318]">*</span>
                  </label>
                  <input
                    id="studentName"
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Priya Sharma"
                    maxLength={100}
                    required
                    className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="studentId" className="block text-[13px] font-medium text-[#37413B]">
                    Student ID <span className="text-[#66706A] font-normal">(optional)</span>
                  </label>
                  <input
                    id="studentId"
                    type="text"
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    placeholder="S10524"
                    maxLength={40}
                    className="w-full px-3.5 py-2.5 text-sm font-mono text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:font-sans placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="studentEmail" className="block text-[13px] font-medium text-[#37413B]">
                  Email address <span className="text-[#66706A] font-normal">(optional)</span>
                </label>
                <input
                  id="studentEmail"
                  type="email"
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="name@university.edu"
                  className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
                />
              </div>
            </div>
          </div>

          {/* Assignment details */}
          <div className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-sm font-semibold text-[#1A1F1C] font-sans">Assignment</h2>
              <p className="text-xs text-[#66706A] leading-relaxed">
                Add a title and any optional note for your instructor.
              </p>
            </div>
            <div className="md:col-span-8 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="assignmentTitle" className="block text-[13px] font-medium text-[#37413B]">
                  Assignment title <span className="text-[#B42318]">*</span>
                </label>
                <input
                  id="assignmentTitle"
                  type="text"
                  value={assignmentTitle}
                  onChange={(e) => setAssignmentTitle(e.target.value)}
                  placeholder="Lab 4: Cloud Storage Design"
                  maxLength={120}
                  required
                  className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="notes" className="block text-[13px] font-medium text-[#37413B]">
                    Comments <span className="text-[#66706A] font-normal">(optional)</span>
                  </label>
                  <span className="text-xs font-mono tabular-nums text-[#66706A]">
                    {notes.length}/500
                  </span>
                </div>
                <textarea
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share context about your submission."
                  maxLength={500}
                  rows={2}
                  className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15 resize-none"
                />
              </div>
            </div>
          </div>

          {/* File upload */}
          <div className="py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start">
            <div className="md:col-span-4 space-y-1">
              <h2 className="text-sm font-semibold text-[#1A1F1C] font-sans">Attachment</h2>
              <p className="text-xs text-[#66706A] leading-relaxed">
                Up to {config.maxFileSizeMb} MB per upload. Documents, code, archives, and images supported.
              </p>
            </div>
            <div className="md:col-span-8 space-y-3">
              <input
                ref={fileInputRef}
                id="assignmentFile"
                type="file"
                accept={config.allowedExtensions.join(',')}
                onChange={(e) => validateAndAttachFile(e.target.files?.[0])}
                className="sr-only"
              />

              {selectedFile ? (
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#E8F1EE] border border-[#1F5C4A]">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-[#1F5C4A] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1A1F1C] truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[#4B554F]">
                        {formatBytes(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Remove file"
                    className="p-2 text-[#4B554F] hover:text-[#1A1F1C] rounded-lg cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  role="button"
                  tabIndex={0}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex flex-col items-center justify-center text-center px-6 py-10 rounded-xl border border-dashed transition-colors cursor-pointer ${
                    isDragging
                      ? 'border-[#1F5C4A] bg-[#E8F1EE]'
                      : 'border-[#C9C9C0] bg-[#FAFBF9] hover:border-[#1F5C4A] hover:bg-[#F4F7F5]'
                  }`}
                >
                  <Upload className="w-6 h-6 text-[#1F5C4A] mb-2.5" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#1A1F1C]">
                    Drop your file here, or{' '}
                    <span className="text-[#1F5C4A] underline underline-offset-2">browse</span>
                  </p>
                  <p className="mt-1.5 text-xs text-[#66706A]">
                    PDF, DOC, DOCX, TXT, MD, CSV, XLSX, PPTX, PY, IPYNB, ZIP, PNG, JPG, JPEG, JSON
                  </p>
                </div>
              )}

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer submit bar */}
        <div className="px-6 sm:px-8 py-5 bg-[#FAFBF9] border-t border-[#E1E1DA] flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-[#4B554F]">
            Filing into <span className="font-semibold text-[#1A1F1C]">{selectedCourse.name}</span>
          </p>
          <button
            type="submit"
            disabled={isUploading}
            className="inline-flex items-center justify-center gap-2 px-7 py-2.5 text-sm font-semibold text-white bg-[#1F5C4A] hover:bg-[#174739] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{isUploading ? 'Submitting...' : 'Submit Assignment'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
