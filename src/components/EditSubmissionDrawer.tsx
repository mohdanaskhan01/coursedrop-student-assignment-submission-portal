import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, FileText, X } from 'lucide-react';
import type { SubmissionRecord } from '../types.ts';
import { formatBytes } from '../utils/format.ts';

interface EditSubmissionDrawerProps {
  record: SubmissionRecord;
  onClose: () => void;
  onSaved: (previousKey: string, updated: SubmissionRecord) => void;
}

export function EditSubmissionDrawer({
  record,
  onClose,
  onSaved,
}: EditSubmissionDrawerProps) {
  const [studentName, setStudentName] = useState(record.studentName);
  const [studentId, setStudentId] = useState(record.studentId);
  const [studentEmail, setStudentEmail] = useState(record.studentEmail);
  const [assignmentTitle, setAssignmentTitle] = useState(record.assignmentTitle);
  const [notes, setNotes] = useState(record.notes);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSaving, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (studentName.trim().length < 2) {
      setErrorMessage('Enter the student full name before saving.');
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
      setErrorMessage('Enter an assignment title before saving.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch('/api/submissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: record.key,
          studentName: studentName.trim(),
          studentId: studentId.trim(),
          studentEmail: studentEmail.trim(),
          assignmentTitle: assignmentTitle.trim(),
          notes: notes.trim(),
        }),
      });

      const rawText = await response.text();
      let payload: { error?: string; submission?: SubmissionRecord; previousKey?: string } = {};
      try {
        payload = rawText ? JSON.parse(rawText) : {};
      } catch {
        payload = {};
      }

      if (!response.ok || !payload.submission) {
        setErrorMessage(payload.error || 'Could not save changes. Please try again.');
        return;
      }

      onSaved(payload.previousKey || record.key, payload.submission);
    } catch {
      setErrorMessage('Unable to reach the server. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#12241F]/45 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Edit submission details"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="bg-white w-full max-w-xl h-full flex flex-col border-l border-[#E1E1DA]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-[#E1E1DA] flex items-start justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-[#1F5C4A]">
              {record.courseName} · {record.courseCode}
            </p>
            <h2 className="text-xl font-bold text-[#1A1F1C] leading-snug">
              Edit submission details
            </h2>
            <p className="text-xs text-[#66706A]">
              Uploaded files are preserved permanently and cannot be deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close edit drawer"
            className="p-2 text-[#66706A] hover:text-[#1A1F1C] rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-6 overflow-y-auto flex-1 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="editStudentName" className="block text-[13px] font-medium text-[#37413B]">
                Full name <span className="text-[#B42318]">*</span>
              </label>
              <input
                id="editStudentName"
                type="text"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                maxLength={100}
                required
                className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="editStudentId" className="block text-[13px] font-medium text-[#37413B]">
                Student ID <span className="text-[#66706A] font-normal">(optional)</span>
              </label>
              <input
                id="editStudentId"
                type="text"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                maxLength={40}
                className="w-full px-3.5 py-2.5 text-sm font-mono text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="editStudentEmail" className="block text-[13px] font-medium text-[#37413B]">
              Email address <span className="text-[#66706A] font-normal">(optional)</span>
            </label>
            <input
              id="editStudentEmail"
              type="email"
              value={studentEmail}
              onChange={(e) => setStudentEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="editAssignmentTitle" className="block text-[13px] font-medium text-[#37413B]">
              Assignment title <span className="text-[#B42318]">*</span>
            </label>
            <input
              id="editAssignmentTitle"
              type="text"
              value={assignmentTitle}
              onChange={(e) => setAssignmentTitle(e.target.value)}
              maxLength={120}
              required
              className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="editNotes" className="block text-[13px] font-medium text-[#37413B]">
                Comments <span className="text-[#66706A] font-normal">(optional)</span>
              </label>
              <span className="text-xs font-mono tabular-nums text-[#66706A]">
                {notes.length}/500
              </span>
            </div>
            <textarea
              id="editNotes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={3}
              className="w-full px-3.5 py-2.5 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none focus:ring-2 focus:ring-[#1F5C4A]/15 resize-none"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[#E1E1DA]">
            <p className="text-[13px] font-medium text-[#37413B]">Submitted file</p>
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-[#F4F4F1] border border-[#E1E1DA]">
              <FileText className="w-4 h-4 text-[#4B554F] shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#1A1F1C] truncate">
                  {record.originalFileName}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#66706A]">
                  {formatBytes(record.sizeBytes)}
                </p>
              </div>
            </div>
            <p className="text-xs text-[#66706A]">
              To turn in a revised file, submit a new upload under Submit Assignment.
            </p>
          </div>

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

        <div className="px-6 py-4 border-t border-[#E1E1DA] flex items-center justify-end gap-3 bg-[#F4F4F1]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="px-4 py-2 text-sm font-medium text-[#4B554F] hover:text-[#1A1F1C] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center px-5 py-2 text-sm font-semibold text-white bg-[#1F5C4A] hover:bg-[#174739] disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isSaving ? 'Saving changes...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
}
