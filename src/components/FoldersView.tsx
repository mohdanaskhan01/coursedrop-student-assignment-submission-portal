import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  Pencil,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { EditSubmissionDrawer } from './EditSubmissionDrawer.tsx';
import type { CourseId, FilePreviewResponse, PortalConfig, SubmissionRecord } from '../types.ts';
import { formatBytes, formatDateTime, formatShortDate } from '../utils/format.ts';

const FOLDERS_BANNER_URL = '/src/assets/images/banner_course_folders_1798451442058.jpg';

type SortOption = 'newest' | 'oldest' | 'largest' | 'student';

interface FoldersViewProps {
  config: PortalConfig;
  submissions: SubmissionRecord[];
  selectedCourseFilter: 'all' | CourseId;
  onChangeCourseFilter: (filter: 'all' | CourseId) => void;
  isLoading: boolean;
  loadError: string | null;
  onRefresh: () => void;
  onUpdated: (previousKey: string, updated: SubmissionRecord) => void;
  onGoToSubmit: () => void;
}

function getFileExtensionLabel(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return 'FILE';
  return fileName.slice(dot + 1).toUpperCase().slice(0, 5);
}

function csvCell(value: string | number): string {
  const raw = String(value ?? '');
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${text.replace(/"/g, '""')}"`;
}

export function FoldersView({
  config,
  submissions,
  selectedCourseFilter,
  onChangeCourseFilter,
  isLoading,
  loadError,
  onRefresh,
  onUpdated,
  onGoToSubmit,
}: FoldersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [bannerFailed, setBannerFailed] = useState(false);
  const [previewState, setPreviewState] = useState<{
    loading: boolean;
    error: string | null;
    record: SubmissionRecord;
    data: FilePreviewResponse | null;
  } | null>(null);
  const [editingRecord, setEditingRecord] = useState<SubmissionRecord | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!noticeMessage) return;
    const timer = window.setTimeout(() => setNoticeMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [noticeMessage]);

  useEffect(() => {
    if (!previewState) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPreviewState(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewState]);

  const activeCourse =
    selectedCourseFilter === 'all'
      ? null
      : config.courses.find((c) => c.id === selectedCourseFilter) ?? null;

  const countsByCourse = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of submissions) {
      map[item.courseId] = (map[item.courseId] || 0) + 1;
    }
    return map;
  }, [submissions]);

  const filteredSubmissions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = submissions.filter((item) => {
      if (selectedCourseFilter !== 'all' && item.courseId !== selectedCourseFilter) {
        return false;
      }
      if (!query) return true;
      return (
        item.studentName.toLowerCase().includes(query) ||
        item.studentId.toLowerCase().includes(query) ||
        item.assignmentTitle.toLowerCase().includes(query) ||
        item.originalFileName.toLowerCase().includes(query) ||
        item.courseName.toLowerCase().includes(query)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
      }
      if (sortBy === 'largest') {
        return b.sizeBytes - a.sizeBytes;
      }
      if (sortBy === 'student') {
        return a.studentName.localeCompare(b.studentName);
      }
      return new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime();
    });
  }, [submissions, selectedCourseFilter, searchQuery, sortBy]);

  const totalFilteredBytes = useMemo(
    () => filteredSubmissions.reduce((acc, item) => acc + item.sizeBytes, 0),
    [filteredSubmissions]
  );

  function handleExportCsv() {
    const header = ['Assignment', 'Student', 'Student ID', 'Course', 'File', 'Size (Bytes)', 'Submitted'];
    const rows = filteredSubmissions.map((item) => [
      csvCell(item.assignmentTitle),
      csvCell(item.studentName),
      csvCell(item.studentId),
      csvCell(item.courseName),
      csvCell(item.originalFileName),
      csvCell(item.sizeBytes),
      csvCell(item.uploadedAt),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeCourse ? activeCourse.id : 'all-courses'}-submissions.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleOpenPreview(record: SubmissionRecord) {
    setPreviewState({ loading: true, error: null, record, data: null });
    try {
      const response = await fetch(`/api/submissions/preview?key=${encodeURIComponent(record.key)}`);
      const rawText = await response.text();
      let payload: Partial<FilePreviewResponse> & { error?: string } = {};
      try {
        payload = rawText ? JSON.parse(rawText) : {};
      } catch {
        payload = {};
      }
      if (!response.ok) {
        setPreviewState({
          loading: false,
          error: payload.error || 'Could not preview this file.',
          record,
          data: null,
        });
        return;
      }
      setPreviewState({
        loading: false,
        error: null,
        record,
        data: payload as FilePreviewResponse,
      });
    } catch {
      setPreviewState({
        loading: false,
        error: 'Unable to load preview.',
        record,
        data: null,
      });
    }
  }

  function handleSavedEdit(previousKey: string, updated: SubmissionRecord) {
    setEditingRecord(null);
    setNoticeMessage('Submission details updated.');
    onUpdated(previousKey, updated);
    if (previewState && previewState.record.key === previousKey) {
      setPreviewState(null);
    }
  }

  return (
    <div className="space-y-8">
      {/* Editorial folders banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[#E1E1DA] bg-white grid grid-cols-1 md:grid-cols-12 items-stretch">
        <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-2">
            <h1 className="text-[clamp(1.9rem,3.4vw,2.6rem)] font-bold tracking-tight leading-[1.1] text-[#1A1F1C]">
              {activeCourse ? activeCourse.name : 'Course folders'}
            </h1>
            <p className="text-[15px] text-[#4B554F] max-w-xl">
              {activeCourse
                ? `${activeCourse.code} · ${activeCourse.instructor}`
                : 'Every submitted assignment organized cleanly by course for easy review and download.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 border-t border-[#E1E1DA] text-sm">
            <div>
              <span className="font-mono font-medium tabular-nums text-[#1A1F1C]">
                {filteredSubmissions.length}
              </span>
              <span className="ml-1.5 text-[#66706A]">
                {filteredSubmissions.length === 1 ? 'submission' : 'submissions'}
              </span>
            </div>
            <div>
              <span className="font-mono font-medium tabular-nums text-[#1A1F1C]">
                {formatBytes(totalFilteredBytes)}
              </span>
              <span className="ml-1.5 text-[#66706A]">total size</span>
            </div>
            <div>
              <span className="font-mono font-medium tabular-nums text-[#1A1F1C]">
                {config.courses.length}
              </span>
              <span className="ml-1.5 text-[#66706A]">courses</span>
            </div>
          </div>
        </div>

        <div className="md:col-span-4 relative min-h-[160px] bg-[#E8E7E1] overflow-hidden">
          {!bannerFailed && (
            <img
              src={FOLDERS_BANNER_URL}
              alt="Organized linen-bound academic folders on a stone shelf"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full object-cover object-center"
            />
          )}
        </div>
      </section>

      {/* Tabs + controls */}
      <div className="space-y-4">
        <div className="border-b border-[#E1E1DA] flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-6 overflow-x-auto" role="tablist" aria-label="Course filter">
            <button
              type="button"
              role="tab"
              aria-selected={selectedCourseFilter === 'all'}
              onClick={() => onChangeCourseFilter('all')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCourseFilter === 'all'
                  ? 'border-[#1F5C4A] text-[#1A1F1C]'
                  : 'border-transparent text-[#66706A] hover:text-[#1A1F1C]'
              }`}
            >
              All Courses
              <span className="ml-2 font-mono text-xs tabular-nums text-[#66706A]">
                {submissions.length}
              </span>
            </button>

            {config.courses.map((course) => {
              const active = selectedCourseFilter === course.id;
              return (
                <button
                  key={course.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeCourseFilter(course.id)}
                  className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#1F5C4A] text-[#1A1F1C]'
                      : 'border-transparent text-[#66706A] hover:text-[#1A1F1C]'
                  }`}
                >
                  {course.name}
                  <span className="ml-2 font-mono text-xs tabular-nums text-[#66706A]">
                    {countsByCourse[course.id] || 0}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 pb-2.5">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredSubmissions.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              aria-label="Refresh submissions"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search
              className="w-4 h-4 text-[#66706A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student, assignment, or file"
              aria-label="Search submissions"
              className="w-full pl-9 pr-3 py-2 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg placeholder:text-[#98A19B] focus:border-[#1F5C4A] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="sortSubmissions" className="text-xs text-[#66706A] whitespace-nowrap">
              Sort by
            </label>
            <select
              id="sortSubmissions"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-2 text-sm text-[#1A1F1C] bg-white border border-[#C9C9C0] rounded-lg focus:border-[#1F5C4A] focus:outline-none cursor-pointer"
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="largest">Largest first</option>
              <option value="student">Student A–Z</option>
            </select>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-lg bg-[#FEF3F2] border border-[#FECDCA] text-[#B42318] text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
          <span>{loadError}</span>
        </div>
      )}

      {noticeMessage && (
        <div
          role="status"
          className="flex items-center gap-2.5 px-4 py-3 rounded-lg bg-[#E8F1EE] border border-[#BBD6CC] text-[#174739] text-sm font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{noticeMessage}</span>
        </div>
      )}

      {/* Editorial submission ledger */}
      <section className="bg-white border border-[#E1E1DA] rounded-2xl overflow-hidden">
        {isLoading && submissions.length === 0 ? (
          <div className="p-6 space-y-3" aria-label="Loading submissions">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-14 bg-[#ECECE7] rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredSubmissions.length === 0 ? (
          <div className="px-6 py-16 text-center space-y-3">
            <p className="text-base font-semibold text-[#1A1F1C]">
              No submissions found
            </p>
            <p className="text-sm text-[#66706A] max-w-md mx-auto">
              {searchQuery
                ? 'Try clearing your search or choosing another course tab.'
                : 'Turn in an assignment to see it listed in this folder.'}
            </p>
            <div className="pt-2">
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-4 py-2 text-sm font-medium text-[#1F5C4A] hover:underline cursor-pointer"
                >
                  Clear search
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToSubmit}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1F5C4A] hover:bg-[#174739] rounded-lg transition-colors cursor-pointer"
                >
                  Submit Assignment
                </button>
              )}
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-[#E1E1DA]">
            {filteredSubmissions.map((item) => {
              const extLabel = getFileExtensionLabel(item.originalFileName);
              return (
                <li
                  key={item.key}
                  className="px-5 sm:px-6 py-4.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FAFBF9] transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <span className="mt-0.5 w-11 text-center font-mono text-[11px] font-medium text-[#1F5C4A] py-1.5 rounded-md bg-[#E8F1EE] shrink-0">
                      {extLabel}
                    </span>
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(item)}
                        className="text-left text-[15.5px] font-semibold text-[#1A1F1C] hover:text-[#1F5C4A] transition-colors truncate block max-w-full cursor-pointer"
                      >
                        {item.assignmentTitle}
                      </button>
                      <p className="text-[13px] text-[#4B554F] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          {item.studentName}
                          {item.studentId ? ` (${item.studentId})` : ''}
                        </span>
                        <span className="text-[#C9C9C0]" aria-hidden="true">·</span>
                        <span>{item.courseName}</span>
                        <span className="text-[#C9C9C0]" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[12px] text-[#66706A]">
                          {formatBytes(item.sizeBytes)}
                        </span>
                        <span className="text-[#C9C9C0]" aria-hidden="true">·</span>
                        <span className="tabular-nums text-[12.5px] text-[#66706A]">
                          {formatShortDate(item.uploadedAt)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0 sm:pl-4">
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(item)}
                      title="Preview"
                      aria-label={`Preview ${item.assignmentTitle}`}
                      className="p-2 text-[#4B554F] hover:text-[#1F5C4A] hover:bg-[#E8F1EE] rounded-lg transition-colors cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingRecord(item)}
                      title="Edit details"
                      aria-label={`Edit details for ${item.assignmentTitle}`}
                      className="p-2 text-[#4B554F] hover:text-[#1F5C4A] hover:bg-[#E8F1EE] rounded-lg transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <a
                      href={`/api/submissions/download?key=${encodeURIComponent(item.key)}`}
                      title="Download"
                      aria-label={`Download ${item.assignmentTitle}`}
                      className="p-2 text-[#4B554F] hover:text-[#1F5C4A] hover:bg-[#E8F1EE] rounded-lg transition-colors"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Right slide-over preview drawer */}
      {previewState && (
        <div
          className="fixed inset-0 z-50 bg-[#12241F]/45 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Submission preview"
          onClick={() => setPreviewState(null)}
        >
          <div
            className="bg-white w-full max-w-xl h-full flex flex-col border-l border-[#E1E1DA]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[#E1E1DA] flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-medium text-[#1F5C4A]">
                  {previewState.record.courseName} · {previewState.record.courseCode}
                </p>
                <h2 className="text-xl font-bold text-[#1A1F1C] leading-snug">
                  {previewState.record.assignmentTitle}
                </h2>
                <p className="text-xs text-[#66706A]">
                  {previewState.record.studentName}
                  {previewState.record.studentId ? ` · ${previewState.record.studentId}` : ''}
                  {' · '}
                  <span className="tabular-nums">{formatDateTime(previewState.record.uploadedAt)}</span>
                  {previewState.record.updatedAt && (
                    <>
                      {' · Updated '}
                      <span className="tabular-nums">{formatDateTime(previewState.record.updatedAt)}</span>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewState(null)}
                aria-label="Close preview"
                className="p-2 text-[#66706A] hover:text-[#1A1F1C] rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 overflow-y-auto flex-1 space-y-4">
              <div className="text-xs text-[#66706A] flex flex-wrap items-center gap-x-2">
                <span className="font-mono text-[#1A1F1C]">{previewState.record.originalFileName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{formatBytes(previewState.record.sizeBytes)}</span>
              </div>

              {previewState.record.notes && (
                <p className="text-sm text-[#4B554F] bg-[#F4F4F1] rounded-lg px-4 py-3">
                  {previewState.record.notes}
                </p>
              )}

              {previewState.loading ? (
                <div className="py-12 text-center text-sm text-[#66706A]">
                  Loading file preview...
                </div>
              ) : previewState.error ? (
                <div className="py-6 text-sm text-[#B42318]">{previewState.error}</div>
              ) : previewState.data?.previewable && previewState.data.text !== undefined ? (
                <pre className="bg-[#FAFBF9] border border-[#E1E1DA] rounded-lg p-5 text-[12.5px] leading-relaxed font-mono text-[#1A1F1C] overflow-x-auto whitespace-pre-wrap break-words">
                  {previewState.data.text}
                </pre>
              ) : (
                <div className="py-10 px-4 rounded-lg bg-[#F4F4F1] text-center space-y-2">
                  <p className="text-sm font-medium text-[#1A1F1C]">
                    Preview isn’t available for this file type.
                  </p>
                  <p className="text-xs text-[#66706A]">
                    Download the file to open it on your device.
                  </p>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#E1E1DA] flex flex-wrap items-center justify-between gap-3 bg-[#F4F4F1]">
              <button
                type="button"
                onClick={() => {
                  const target = previewState.record;
                  setPreviewState(null);
                  setEditingRecord(target);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#1A1F1C] bg-white border border-[#C9C9C0] hover:bg-[#ECECE7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-4 h-4" aria-hidden="true" />
                <span>Edit</span>
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  className="px-4 py-2 text-sm font-medium text-[#4B554F] hover:text-[#1A1F1C] cursor-pointer"
                >
                  Close
                </button>
                <a
                  href={`/api/submissions/download?key=${encodeURIComponent(previewState.record.key)}`}
                  className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#1F5C4A] hover:bg-[#174739] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download File</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingRecord && (
        <EditSubmissionDrawer
          record={editingRecord}
          onClose={() => setEditingRecord(null)}
          onSaved={handleSavedEdit}
        />
      )}
    </div>
  );
}
