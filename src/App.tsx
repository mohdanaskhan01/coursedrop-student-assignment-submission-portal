import { useCallback, useEffect, useMemo, useState } from 'react';
import { Folder, FolderOpen, Upload } from 'lucide-react';
import { FoldersView } from './components/FoldersView.tsx';
import { SubmitView } from './components/SubmitView.tsx';
import type { CourseId, PortalConfig, SubmissionRecord } from './types.ts';

type ActiveTab = 'submit' | 'folders';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('submit');
  const [config, setConfig] = useState<PortalConfig | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>([]);
  const [courseFilter, setCourseFilter] = useState<'all' | CourseId>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resetCounter, setResetCounter] = useState(0);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [cfgRes, subRes] = await Promise.all([
        fetch('/api/config'),
        fetch('/api/submissions'),
      ]);
      if (!cfgRes.ok) throw new Error('Unable to load course information.');
      if (!subRes.ok) throw new Error('Unable to load submissions.');

      const cfgData = (await cfgRes.json()) as PortalConfig;
      const subData = await subRes.json();
      setConfig(cfgData);
      setSubmissions(Array.isArray(subData.submissions) ? subData.submissions : []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load portal data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const countsByCourse = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of submissions) {
      map[item.courseId] = (map[item.courseId] || 0) + 1;
    }
    return map;
  }, [submissions]);

  function handleSubmitted(record: SubmissionRecord) {
    setSubmissions((prev) => [record, ...prev.filter((item) => item.key !== record.key)]);
  }

  function handleUpdated(previousKey: string, updated: SubmissionRecord) {
    setSubmissions((prev) => {
      const next = prev.map((item) => (item.key === previousKey ? updated : item));
      return next.some((item) => item.key === updated.key)
        ? next
        : [updated, ...prev.filter((item) => item.key !== previousKey)];
    });
  }

  function handleOpenFolder(filter: 'all' | CourseId) {
    setCourseFilter(filter);
    setActiveTab('folders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleNewSubmission() {
    setActiveTab('submit');
    setResetCounter((c) => c + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F4F4F1] text-[#1A1F1C]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#12241F] text-[#F4F4F1]">
        <div className="px-6 pt-8 pb-7 border-b border-[#213B33]">
          <button
            type="button"
            onClick={handleNewSubmission}
            className="font-display text-[28px] font-bold tracking-tight text-white cursor-pointer text-left leading-none"
          >
            CourseDrop
          </button>
          <p className="mt-2 text-xs text-[#9BB2A9]">
            Academic Submission Portal
          </p>
        </div>

        <nav className="px-3.5 py-6 space-y-1.5" aria-label="Workspace navigation">
          <button
            type="button"
            onClick={handleNewSubmission}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'submit'
                ? 'bg-[#1F5C4A] text-white'
                : 'text-[#C8D6D0] hover:bg-[#1B332C] hover:text-white'
            }`}
          >
            <Upload className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Submit Assignment</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenFolder('all')}
            className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'folders' && courseFilter === 'all'
                ? 'bg-[#1F5C4A] text-white'
                : 'text-[#C8D6D0] hover:bg-[#1B332C] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <FolderOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">All Submissions</span>
            </span>
            <span className="font-mono text-xs tabular-nums text-[#9BB2A9]">
              {submissions.length}
            </span>
          </button>
        </nav>

        {config && (
          <div className="px-3.5 pt-2 flex-1">
            <p className="px-3.5 pb-2.5 text-xs font-medium text-[#7F9A90]">
              Course folders
            </p>
            <div className="space-y-1">
              {config.courses.map((course) => {
                const isActive = activeTab === 'folders' && courseFilter === course.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => handleOpenFolder(course.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-left text-sm transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#1B332C] text-white font-medium'
                        : 'text-[#C8D6D0] hover:bg-[#1B332C] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-4 h-4 shrink-0 text-[#7F9A90]" aria-hidden="true" />
                      <span className="truncate">{course.name}</span>
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#9BB2A9] shrink-0">
                      {countsByCourse[course.id] || 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="px-6 py-5 border-t border-[#213B33] text-xs text-[#7F9A90]">
          CourseDrop · Academic Desk
        </div>
      </aside>

      {/* Mobile header */}
      <header className="lg:hidden sticky top-0 z-30 bg-[#12241F] text-white px-4 py-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={handleNewSubmission}
          className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          CourseDrop
        </button>

        <nav className="flex items-center gap-5 text-xs font-medium" aria-label="Mobile navigation">
          <button
            type="button"
            onClick={handleNewSubmission}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'submit'
                ? 'border-white text-white'
                : 'border-transparent text-[#B7C7C1]'
            }`}
          >
            Submit
          </button>
          <button
            type="button"
            onClick={() => handleOpenFolder('all')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'folders'
                ? 'border-white text-white'
                : 'border-transparent text-[#B7C7C1]'
            }`}
          >
            Folders
          </button>
        </nav>
      </header>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 px-5 sm:px-8 lg:px-12 py-7 sm:py-10 lg:py-12">
        <div className="max-w-[980px] mx-auto">
          {!config ? (
            loadError ? (
              <div className="bg-white border border-[#E1E1DA] rounded-2xl p-8 text-center space-y-3">
                <p className="text-base font-semibold text-[#1A1F1C]">
                  Unable to load the submission portal
                </p>
                <p className="text-sm text-[#B42318]">{loadError}</p>
                <button
                  type="button"
                  onClick={loadData}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#1F5C4A] rounded-lg hover:bg-[#174739] cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : (
              <div className="space-y-6" aria-label="Loading portal">
                <div className="h-44 bg-[#E1E1DA] rounded-2xl animate-pulse" />
                <div className="h-80 bg-white border border-[#E1E1DA] rounded-2xl animate-pulse" />
              </div>
            )
          ) : activeTab === 'submit' ? (
            <SubmitView
              key={resetCounter}
              config={config}
              countsByCourse={countsByCourse}
              onSubmitted={handleSubmitted}
              onUpdated={handleUpdated}
              onOpenFolder={(courseId) => handleOpenFolder(courseId)}
            />
          ) : (
            <FoldersView
              config={config}
              submissions={submissions}
              selectedCourseFilter={courseFilter}
              onChangeCourseFilter={setCourseFilter}
              isLoading={isLoading}
              loadError={loadError}
              onRefresh={loadData}
              onUpdated={handleUpdated}
              onGoToSubmit={handleNewSubmission}
            />
          )}
        </div>
      </main>
    </div>
  );
}
