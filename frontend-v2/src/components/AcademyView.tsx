import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Copy,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HelpCircle,
  MapPin,
  Printer,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type { Locale, RouteId } from '@/lib/i18n';
import { LiquidSegmentedControl } from './LiquidSegmentedControl';
import {
  ACADEMY_MISSIONS,
  ACADEMY_UI,
  MODULE_LABEL,
  PASS_SCORE,
  PRACTICE_POINTS,
  QUIZ_POINTS,
  SCENARIO_LABEL,
  SUBJECT_COLOR,
  SUBJECT_LABEL,
  activateMissionInProject,
  buildDemoClass,
  buildLocalStudentRow,
  ensureQuizSet,
  evaluateMission,
  exportGradebookCsv,
  exportStudentProgressJson,
  generateQuizSet,
  gradeFor,
  isValidQuizSet,
  loadAcademyData,
  loadTeacherState,
  normalizeImportedStudent,
  quizPoints,
  readAcademySavedBase,
  saveAcademyData,
  saveTeacherState,
  studentSummary,
  type AcademyMission,
  type AcademyStoreData,
  type TeacherStoreState,
  type TeacherStudent,
} from '@/lib/academy-engine';

interface AcademyViewProps {
  locale: Locale;
  onNavigate: (next: RouteId) => void;
  onProgressChange: () => void;
  onToast: (msg: string) => void;
}

type AcademyRole = 'student' | 'teacher';

function gradePillClasses(cls: 'good' | 'warn' | 'bad' | '') {
  if (cls === 'good') return 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300';
  if (cls === 'warn') return 'border-amber-400/35 bg-amber-500/15 text-amber-300';
  if (cls === 'bad') return 'border-rose-400/35 bg-rose-500/15 text-rose-300';
  return 'border-white/12 bg-white/5 text-white/60';
}

function f1(v: number | null | undefined) {
  return v === null || v === undefined || Number.isNaN(v) ? '—' : String(Math.round(v * 10) / 10);
}
function f2(v: number) {
  return String(Math.round(v * 100) / 100);
}

export function AcademyView({
  locale,
  onNavigate,
  onProgressChange,
  onToast,
}: AcademyViewProps) {
  const ui = ACADEMY_UI[locale];
  const [role, setRole] = useState<AcademyRole>('student');
  const [openMissionId, setOpenMissionId] = useState<string | null>(null);
  const [data, setData] = useState<AcademyStoreData>(() => loadAcademyData());
  const [teacher, setTeacher] = useState<TeacherStoreState>(() => loadTeacherState());
  const [cleanBase, setCleanBase] = useState(true);
  const [certOpen, setCertOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [baseTick, setBaseTick] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  // Sync saved base & progress if changed in another tab/component
  useEffect(() => {
    const sync = () => {
      setData(loadAcademyData());
      setBaseTick((t) => t + 1);
    };
    const onTutorAcademy = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: AcademyRole; mission?: string }>).detail;
      if (!detail) return;
      if (detail.mode === 'teacher') {
        setRole('teacher');
        setOpenMissionId(null);
      } else if (detail.mode === 'student') {
        setRole('student');
      }
      if (detail.mission && ACADEMY_MISSIONS.some((m) => m.id === detail.mission)) {
        setRole('student');
        setOpenMissionId(detail.mission);
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('qyzyl:tutor-academy', onTutorAcademy);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('qyzyl:tutor-academy', onTutorAcademy);
    };
  }, []);

  const openMission = useMemo(
    () => ACADEMY_MISSIONS.find((m) => m.id === openMissionId) ?? null,
    [openMissionId]
  );

  // Ensure randomized 3-of-9 quiz set exists when opening a mission
  useEffect(() => {
    if (!openMission) return;
    const cur = data.current[openMission.id];
    if (!isValidQuizSet(openMission, cur?.quizSet)) {
      const { data: next } = ensureQuizSet(openMission, data);
      setData(next);
    }
    setCleanBase(data.activeMission !== openMission.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openMissionId]);

  const savedBase = useMemo(() => {
    void baseTick;
    return readAcademySavedBase();
  }, [baseTick, openMissionId, data.activeMission]);

  const persistAcademy = (updater: (prev: AcademyStoreData) => AcademyStoreData) => {
    setData((prev) => {
      const next = updater(prev);
      saveAcademyData(next);
      return next;
    });
    onProgressChange();
  };

  const persistTeacher = (updater: (prev: TeacherStoreState) => TeacherStoreState) => {
    setTeacher((prev) => {
      const next = updater(prev);
      saveTeacherState(next);
      return next;
    });
  };

  // Student summary metrics
  const completedMissions = useMemo(
    () => ACADEMY_MISSIONS.filter((m) => (data.progress[m.id]?.best || 0) >= PASS_SCORE),
    [data.progress]
  );
  const totalXp = useMemo(
    () => ACADEMY_MISSIONS.reduce((s, m) => s + (data.progress[m.id]?.xp || 0), 0),
    [data.progress]
  );
  const maxXp = useMemo(() => ACADEMY_MISSIONS.reduce((s, m) => s + m.xp, 0), []);
  const avgScore = useMemo(() => {
    const scored = ACADEMY_MISSIONS.map((m) => data.progress[m.id]?.best).filter(
      (v): v is number => typeof v === 'number'
    );
    return scored.length ? Math.round(scored.reduce((s, v) => s + v, 0) / scored.length) : null;
  }, [data.progress]);

  // Teacher summary metrics
  const allStudents = useMemo<TeacherStudent[]>(() => {
    const localRow = buildLocalStudentRow(data, teacher.classCode, locale);
    return [...(localRow ? [localRow] : []), ...(teacher.students || [])];
  }, [data, teacher.classCode, teacher.students, locale]);

  const missionAnalytics = useMemo(() => {
    return ACADEMY_MISSIONS.map((m) => {
      const results = allStudents
        .map((s) => s.missions?.[m.id])
        .filter((r): r is { best: number; attempts: number } => Boolean(r && typeof r.best === 'number'));
      const passed = results.filter((r) => r.best >= PASS_SCORE).length;
      const avg = results.length
        ? Math.round(results.reduce((s, r) => s + r.best, 0) / results.length)
        : null;
      const passRate = results.length ? Math.round((passed / results.length) * 100) : null;
      const avgAttempts = results.length
        ? (results.reduce((s, r) => s + (r.attempts || 1), 0) / results.length).toFixed(1)
        : '—';
      return { mission: m, count: results.length, passed, avg, passRate, avgAttempts };
    });
  }, [allStudents]);

  const classStats = useMemo(() => {
    const scores = allStudents
      .map((s) => studentSummary(s).avg)
      .filter((v): v is number => v !== null);
    const classAvg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
    const totalAttempts = missionAnalytics.reduce((s, x) => s + x.count, 0);
    const totalPassed = missionAnalytics.reduce((s, x) => s + x.passed, 0);
    const passRate = totalAttempts ? Math.round((totalPassed / totalAttempts) * 100) : null;
    const hardest =
      [...missionAnalytics]
        .filter((x) => x.avg !== null)
        .sort((a, b) => (a.avg ?? 999) - (b.avg ?? 999))[0] || null;
    return { classAvg, passRate, hardest };
  }, [allStudents, missionAnalytics]);

  // Handlers — Student
  const handleStartMission = (mission: AcademyMission) => {
    const next = activateMissionInProject(mission, cleanBase);
    setData(next);
    setBaseTick((t) => t + 1);
    onProgressChange();
    onNavigate('ares');
  };

  const handleCancelMission = (mission: AcademyMission) => {
    persistAcademy((prev) => ({
      ...prev,
      activeMission: prev.activeMission === mission.id ? null : prev.activeMission,
    }));
  };

  const handleCheckSolution = (mission: AcademyMission) => {
    setBaseTick((t) => t + 1);
    persistAcademy((prev) => {
      const cur = prev.current[mission.id] || { quiz: {}, checked: false };
      const quizSet = isValidQuizSet(mission, cur.quizSet) ? cur.quizSet : generateQuizSet(mission);
      return {
        ...prev,
        current: {
          ...prev.current,
          [mission.id]: {
            ...cur,
            quizSet,
            checked: true,
            checkedAt: new Date().toISOString(),
          },
        },
      };
    });
    setTimeout(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleAnswerOption = (mission: AcademyMission, slot: number, origIdx: number) => {
    persistAcademy((prev) => {
      const cur = prev.current[mission.id] || { quiz: {}, checked: true };
      const quizSet = isValidQuizSet(mission, cur.quizSet) ? cur.quizSet : generateQuizSet(mission);
      if (cur.quiz?.[slot] !== undefined) return prev;
      return {
        ...prev,
        current: {
          ...prev.current,
          [mission.id]: {
            ...cur,
            quizSet,
            quiz: { ...(cur.quiz || {}), [slot]: origIdx },
          },
        },
      };
    });
  };

  const handleRetakeQuiz = (mission: AcademyMission) => {
    persistAcademy((prev) => {
      const cur = prev.current[mission.id] || { quiz: {}, checked: true };
      const prevIndices = Array.isArray(cur.quizSet) ? cur.quizSet.map((x) => x.qIdx) : [];
      return {
        ...prev,
        current: {
          ...prev.current,
          [mission.id]: {
            ...cur,
            quizSet: generateQuizSet(mission, prevIndices),
            quiz: {},
          },
        },
      };
    });
    onToast(ui.retakeToast);
  };

  const handleSaveMissionResult = (mission: AcademyMission, total: number, xpEarned: number) => {
    persistAcademy((prev) => {
      const old = prev.progress[mission.id] || { best: 0, attempts: 0, xp: 0 };
      const nextBest = Math.max(old.best || 0, total);
      const nextXp = Math.max(old.xp || 0, xpEarned);
      return {
        ...prev,
        activeMission: total >= PASS_SCORE && prev.activeMission === mission.id ? null : prev.activeMission,
        progress: {
          ...prev.progress,
          [mission.id]: {
            best: nextBest,
            xp: nextXp,
            attempts: (old.attempts || 0) + 1,
            last: total,
            completedAt:
              total >= PASS_SCORE
                ? old.completedAt || new Date().toISOString()
                : old.completedAt || null,
            updatedAt: new Date().toISOString(),
          },
        },
      };
    });
    onToast(total >= PASS_SCORE ? ui.savedPassToast(mission.code, total) : ui.savedFailToast(total));
  };

  const handleResetProgress = () => {
    if (!window.confirm(ui.confirmReset)) return;
    persistAcademy((prev) => ({
      student: prev.student,
      classCode: prev.classCode,
      activeMission: null,
      progress: {},
      current: {},
    }));
  };

  const handleOpenCert = () => {
    if (!completedMissions.length) return;
    if (!data.student.trim()) {
      onToast(ui.certNeedName);
    }
    setCertOpen(true);
  };

  // Handlers — Teacher
  const handleImportFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    let added = 0;
    const imported: TeacherStudent[] = [];
    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const st = normalizeImportedStudent(parsed, teacher.classCode);
        if (st) {
          imported.push(st);
          added++;
        }
      } catch {
        // skip invalid json
      }
    }
    if (added > 0) {
      persistTeacher((prev) => {
        const nextList = [...(prev.students || [])];
        imported.forEach((st) => {
          const idx = nextList.findIndex((x) => x.id === st.id);
          if (idx >= 0) nextList[idx] = st;
          else nextList.push(st);
        });
        return { ...prev, students: nextList };
      });
      onToast(ui.tLoadedReports(added));
    } else {
      onToast(ui.tLoadFailed);
    }
  };

  const handleLoadDemoClass = () => {
    persistTeacher((prev) => {
      const demo = buildDemoClass(prev.classCode);
      const nonDemo = (prev.students || []).filter((s) => s.source !== 'demo');
      return { ...prev, students: [...nonDemo, ...demo] };
    });
    onToast(ui.tDemoLoaded);
  };

  const handleCopyClassCode = async () => {
    const code = (teacher.classCode || 'QYZYL-10B').toUpperCase();
    try {
      await navigator.clipboard.writeText(code);
      onToast(ui.tCodeCopied(code));
    } catch {
      onToast(`${ui.classCode}: ${code}`);
    }
  };

  const handleExportCsv = () => {
    if (!allStudents.length) return;
    exportGradebookCsv(allStudents, teacher.classCode);
    onToast(ui.tCsvSaved);
  };

  const handleClearTeacherList = () => {
    if (!window.confirm(ui.tConfirmClear)) return;
    persistTeacher((prev) => ({ ...prev, students: [] }));
    onToast(ui.tClearedToast);
  };

  const handleDeleteStudent = (id: string) => {
    persistTeacher((prev) => ({
      ...prev,
      students: (prev.students || []).filter((s) => s.id !== id),
    }));
  };

  // Mode Toggle Header (Draggable GPU CSS Liquid Glass 2-way slider)
  const renderRoleBar = () => {
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div data-tutor-target="academy-mode-switch" className="w-full rounded-full sm:w-auto">
          <LiquidSegmentedControl<AcademyRole>
            role="tablist"
            ariaLabel="Academy mode"
            value={role}
            onChange={(next) => {
              setRole(next);
              if (next === 'teacher') setOpenMissionId(null);
            }}
            options={[
              { value: 'student', label: ui.modeStudent, icon: <GraduationCap className="size-4" /> },
              { value: 'teacher', label: ui.modeTeacher, icon: <ClipboardList className="size-4" /> },
            ]}
            className="w-full sm:w-auto sm:min-w-[356px]"
            buttonClassName="gap-2 px-4 py-2 text-xs font-semibold"
          />
        </div>

        <span className="text-xs text-white/50">
          {role === 'teacher' ? ui.modeNoteTeacher : ui.modeNoteStudent}
        </span>
      </div>
    );
  };

  // ============================================================================
  // STUDENT MISSION DETAIL VIEW
  // ============================================================================
  const renderMissionDetail = (mission: AcademyMission) => {
    const cur = data.current[mission.id] || { quiz: {}, checked: false };
    const best = data.progress[mission.id];
    const isActive = data.activeMission === mission.id;
    const criteriaList = mission.criteria();
    const quizSet = isValidQuizSet(mission, cur.quizSet)
      ? cur.quizSet
      : mission.quiz.slice(0, 3).map((_, i) => ({ qIdx: i, order: [0, 1, 2, 3] }));
    const answers = cur.quiz || {};
    const qp = quizPoints(mission, answers, quizSet);
    const hasAnyAnswer = quizSet.some((_, slot) => answers[slot] !== undefined);
    const answeredAll = quizSet.every((_, slot) => answers[slot] !== undefined);

    const evalRes = cur.checked && savedBase ? evaluateMission(mission, savedBase) : null;
    const passedCount = evalRes ? evalRes.items.filter((i) => i.pass).length : 0;
    const inventoryStr = evalRes
      ? Object.entries(evalRes.ev.modules)
          .filter(([, n]) => n > 0)
          .map(([k, n]) => `${MODULE_LABEL[locale][k] || k} × ${n}`)
          .join(' · ') || '—'
      : '';

    const finalTotal = evalRes ? evalRes.practicePoints + qp.points : 0;
    const finalGrade = gradeFor(finalTotal, locale);
    const finalXp = finalTotal >= PASS_SCORE ? Math.round((mission.xp * finalTotal) / 100) : 0;

    return (
      <div className="space-y-5 pb-10">
        {/* Back + Best badge */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setOpenMissionId(null)}
            className="lg-btn h-9 rounded-full px-4 text-xs"
          >
            <ArrowLeft className="relative z-10 size-3.5" />
            <span className="relative z-10">{ui.backAll}</span>
          </button>

          {best && (
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${gradePillClasses(
                gradeFor(best.best, locale).cls
              )}`}
            >
              {ui.bestScore}: {best.best} · {gradeFor(best.best, locale).letter} · {ui.attemptsWord}:{' '}
              {best.attempts}
            </span>
          )}
        </div>

        {/* Mission Hero Card */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-lg border border-[#FF682D]/40 bg-[#FF682D]/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#FF682D]">
              {mission.code}
            </span>
            <div className="flex items-center gap-1" title={`${mission.difficulty} / 3`}>
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`size-2 rounded-full ${
                    i <= mission.difficulty ? 'bg-[#FF682D] shadow-[0_0_8px_#FF682D]' : 'bg-white/15'
                  }`}
                />
              ))}
            </div>
            <span className="font-mono text-xs font-semibold text-amber-300">+{mission.xp} XP</span>
            <div className="flex flex-wrap gap-1.5 sm:ml-auto">
              {mission.subjects.map((s) => (
                <span
                  key={s}
                  className="rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    color: SUBJECT_COLOR[s] || '#94a3b8',
                    borderColor: `${SUBJECT_COLOR[s] || '#94a3b8'}44`,
                    backgroundColor: `${SUBJECT_COLOR[s] || '#94a3b8'}16`,
                  }}
                >
                  {SUBJECT_LABEL[locale][s] || s}
                </span>
              ))}
            </div>
          </div>

          <h2 className="mt-3 text-2xl font-bold text-[#fff5f2]">{mission.title}</h2>
          <p className="mt-2 max-w-4xl text-sm leading-relaxed text-white/75">{mission.story}</p>
        </section>

        {/* Conditions + Theory Grid */}
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Conditions */}
          <section className="qyzyl-glass-card rounded-3xl p-6">
            <h3 className="flex items-center gap-2 text-sm font-bold tracking-wide text-[#fff5f2] uppercase">
              <ShieldAlert className="size-4 text-[#FF682D]" />
              {ui.conditionsTitle}
            </h3>

            <div className="mt-4 divide-y divide-white/8 text-sm">
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-white/55">{ui.siteRow}</span>
                <span className="font-medium text-white/95">
                  {mission.site.name} · {mission.site.lat}°, {mission.site.lon}° E
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-white/55">{ui.crewRow}</span>
                <span className="font-mono font-semibold text-white/95">{mission.crew}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-white/55">{ui.scenarioRow}</span>
                <span className="font-medium text-[#ffb494]">
                  {SCENARIO_LABEL[locale][mission.scenario]} · {ui.intensityWord}{' '}
                  {Math.round(mission.intensity * 100)}%
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 py-2.5">
                <span className="text-white/55">{ui.durationRow}</span>
                <span className="font-mono font-semibold text-white/95">
                  {mission.durationH} {ui.hoursUnit}
                </span>
              </div>
            </div>

            <div className="mt-5 text-[11px] font-bold tracking-wider text-white/45 uppercase">
              {ui.criteriaSub}
            </div>
            <ul className="mt-2 space-y-1.5 text-sm text-white/80">
              {criteriaList.map((c) => (
                <li key={c.id} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#FF682D]" />
                  <span>{c.title}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 text-[11px] font-bold tracking-wider text-white/45 uppercase">
              {ui.goalsSub}
            </div>
            <ul className="mt-2 space-y-1.5 text-sm text-white/70">
              {mission.goals.map((g) => (
                <li key={g} className="flex items-start gap-2">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-sky-400/80" />
                  <span>{g}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Theory & NASA Fact */}
          <section className="qyzyl-glass-card flex flex-col rounded-3xl p-6">
            <h3 className="flex items-center gap-2 text-sm font-bold tracking-wide text-[#fff5f2] uppercase">
              <BookOpen className="size-4 text-[#FF682D]" />
              {ui.theoryTitle}
            </h3>

            <div className="mt-4 space-y-4">
              {mission.theory.map((t) => (
                <div
                  key={t.title}
                  className="rounded-2xl border border-white/10 bg-black/25 p-4"
                >
                  <div className="text-sm font-semibold text-[#fff5f2]">{t.title}</div>
                  <div className="mt-2 overflow-x-auto rounded-xl border border-[#FF682D]/25 bg-[#FF682D]/8 px-3 py-2 font-mono text-xs text-[#ffd2be]">
                    {t.formula}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-white/70">{t.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-4 rounded-2xl border border-sky-400/25 bg-sky-500/10 p-4 text-xs leading-relaxed text-sky-100/90">
              <strong className="font-semibold text-sky-300">{ui.factLabel}</strong> {mission.fact}
            </div>
          </section>
        </div>

        {/* Mission Launch / Action Bar */}
        <section className="qyzyl-glass-card flex flex-col gap-4 rounded-3xl p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-base font-bold text-[#fff5f2]">
              {isActive ? ui.launchActiveTitle : ui.launchReadyTitle}
            </div>
            <p className="mt-1 text-xs text-white/65">
              {isActive ? ui.launchActiveDesc : ui.launchReadyDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3.5 py-2 text-xs text-white/80">
              <input
                type="checkbox"
                checked={cleanBase}
                onChange={(e) => setCleanBase(e.target.checked)}
                className="accent-[#FF682D]"
              />
              <span>{ui.cleanBaseLabel}</span>
            </label>

            <button
              type="button"
              onClick={() => handleStartMission(mission)}
              className={`${isActive ? 'lg-btn' : 'lg-btn-accent'} h-10 rounded-full px-5 text-xs`}
            >
              <Rocket className="relative z-10 size-4" />
              <span className="relative z-10">{isActive ? ui.btnRestart : ui.btnStart}</span>
            </button>

            <button
              type="button"
              data-tutor-target="academy-check-base"
              onClick={() => handleCheckSolution(mission)}
              className="lg-btn-accent h-10 rounded-full px-5 text-xs"
            >
              <CheckCircle2 className="relative z-10 size-4" />
              <span className="relative z-10">{ui.btnCheck}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('optimization')}
              className="lg-btn h-10 rounded-full px-4 text-xs"
            >
              <Sparkles className="relative z-10 size-3.5 text-[#FF682D]" />
              <span className="relative z-10">{ui.btnOptimize}</span>
            </button>

            {isActive && (
              <button
                type="button"
                onClick={() => handleCancelMission(mission)}
                className="lg-btn h-10 rounded-full px-4 text-xs text-white/70"
              >
                <span className="relative z-10">{ui.btnCancelMission}</span>
              </button>
            )}
          </div>
        </section>

        {/* Auto-check Results */}
        <div ref={resultsRef}>
          {cur.checked && !savedBase && (
            <section className="qyzyl-glass-card rounded-3xl p-6 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-[#FF682D]/35 bg-[#FF682D]/15 text-[#FF682D]">
                <Rocket className="size-6" />
              </div>
              <h3 className="mt-3 text-base font-bold text-[#fff5f2]">{ui.noBaseTitle}</h3>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-white/65">
                {ui.noBaseDesc}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('ares')}
                  className="lg-btn h-10 rounded-full px-5 text-xs"
                >
                  <span className="relative z-10">{ui.openDesigner}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('optimization')}
                  className="lg-btn-accent h-10 rounded-full px-5 text-xs"
                >
                  <Sparkles className="relative z-10 size-4" />
                  <span className="relative z-10">{ui.openOptimizer}</span>
                </button>
              </div>
            </section>
          )}

          {cur.checked && savedBase && evalRes && (
            <section className="qyzyl-glass-card rounded-3xl p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#fff5f2]">{ui.resultsTitle}</h3>
                  <p className="mt-1 text-xs text-white/60">
                    {ui.baseFrom}{' '}
                    {savedBase.savedAt
                      ? new Date(savedBase.savedAt).toLocaleString(locale === 'en' ? 'en-US' : 'ru-RU')
                      : '—'}
                    : <span className="text-white/85">{inventoryStr}</span>
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3.5 py-1.5 font-mono text-xs font-bold ${gradePillClasses(
                    passedCount === evalRes.items.length
                      ? 'good'
                      : passedCount >= evalRes.items.length / 2
                        ? 'warn'
                        : 'bad'
                  )}`}
                >
                  {passedCount}/{evalRes.items.length} · {evalRes.practicePoints}/{PRACTICE_POINTS}{' '}
                  {ui.pointsWord}
                </span>
              </div>

              {/* Telemetry KPIs */}
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: ui.kpiGen, value: `${f1(evalRes.ev.generationKW)} кВт` },
                  { label: ui.kpiLoad, value: `${f1(evalRes.ev.loadKW)} кВт` },
                  { label: ui.kpiDose, value: `${f2(evalRes.ev.radiationDoseMilliSv)} мЗв` },
                  { label: ui.kpiMass, value: `${f1(evalRes.ev.massTonnes)} т` },
                  { label: ui.kpiSurv, value: `${evalRes.ev.survivalScore}%` },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-2xl border border-white/10 bg-black/25 px-3.5 py-3"
                  >
                    <div className="text-[11px] text-white/50">{k.label}</div>
                    <div className="mt-1 font-mono text-sm font-bold text-[#fff5f2]">{k.value}</div>
                  </div>
                ))}
              </div>

              {/* Expandable Criteria Breakdown */}
              <div className="mt-4 space-y-2.5">
                {evalRes.items.map((item) => (
                  <details
                    key={item.id}
                    open={!item.pass}
                    className={`group rounded-2xl border transition-colors ${
                      item.pass
                        ? 'border-emerald-400/25 bg-emerald-500/[0.06]'
                        : 'border-rose-400/30 bg-rose-500/[0.08]'
                    }`}
                  >
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm">
                      <div className="flex items-center gap-2.5">
                        {item.pass ? (
                          <CheckCircle2 className="size-4 shrink-0 text-emerald-400" />
                        ) : (
                          <XCircle className="size-4 shrink-0 text-rose-400" />
                        )}
                        <span className="font-semibold text-[#fff5f2]">{item.title}</span>
                      </div>
                      <div className="flex items-center gap-2.5 font-mono text-xs">
                        <span className={item.pass ? 'text-emerald-300' : 'text-rose-300'}>
                          {item.value}
                        </span>
                        <span className="hidden text-white/45 sm:inline">
                          {ui.targetWord} {item.target}
                        </span>
                        <ChevronDown className="size-4 text-white/40 transition-transform group-open:rotate-180" />
                      </div>
                    </summary>

                    <div className="space-y-2.5 border-t border-white/8 px-4 py-3 text-xs text-white/75">
                      {item.formula && (
                        <div>
                          <div className="mb-1 text-[10px] font-bold tracking-wider text-white/45 uppercase">
                            {ui.physicsSub}
                          </div>
                          <pre className="overflow-x-auto rounded-xl border border-white/10 bg-black/35 px-3 py-2 font-mono text-[11px] leading-relaxed text-[#ffd2be]">
                            {item.formula}
                          </pre>
                        </div>
                      )}
                      <p>
                        <strong className="text-white/95">{ui.whyLabel}</strong> {item.why}
                      </p>
                      {item.hint && (
                        <div className="rounded-xl border border-[#FF682D]/30 bg-[#FF682D]/12 px-3 py-2 text-[#ffd8c8]">
                          <strong className="text-[#FF682D]">{ui.mentorLabel}</strong> {item.hint}
                        </div>
                      )}
                    </div>
                  </details>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('ares')}
                  className="lg-btn h-9 rounded-full px-4 text-xs"
                >
                  <span className="relative z-10">{ui.refineDesigner}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('argus')}
                  className="lg-btn h-9 rounded-full px-4 text-xs"
                >
                  <span className="relative z-10">{ui.viewStress}</span>
                </button>
              </div>
            </section>
          )}
        </div>

        {/* Randomized 3-of-9 Quiz */}
        {cur.checked && (
          <section data-tutor-target="academy-quiz" className="qyzyl-glass-card rounded-3xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[#fff5f2]">
                  <HelpCircle className="size-4 text-[#FF682D]" />
                  {ui.quizTitle}
                </h3>
                <p className="mt-1 text-xs text-white/55">
                  {ui.quizSubPrefix} {quizSet.length} / {mission.quiz.length} {ui.quizSubSuffix}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-full border border-white/15 bg-white/6 px-3 py-1 font-mono text-xs font-bold text-[#fff5f2]">
                  {qp.correct}/{qp.total} · {qp.points}/{QUIZ_POINTS}
                </span>
                {hasAnyAnswer && (
                  <button
                    type="button"
                    onClick={() => handleRetakeQuiz(mission)}
                    className="lg-btn h-9 rounded-full px-4 text-xs"
                  >
                    <RefreshCw className="relative z-10 size-3.5 text-[#FF682D]" />
                    <span className="relative z-10">{ui.retakeBtn}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="mt-5 space-y-5">
              {quizSet.map((entry, slot) => {
                const q = mission.quiz[entry.qIdx];
                const chosen = answers[slot];
                const locked = chosen !== undefined;
                return (
                  <div
                    key={`${mission.id}-${entry.qIdx}-${slot}`}
                    className="rounded-2xl border border-white/10 bg-black/25 p-4"
                  >
                    <div className="text-sm font-semibold text-[#fff5f2]">
                      <span className="mr-1.5 font-mono text-[#FF682D]">{slot + 1}.</span>
                      {q.q}
                    </div>

                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {entry.order.map((origIdx) => {
                        const isCorrectOpt = locked && origIdx === q.correct;
                        const isWrongOpt = locked && origIdx === chosen && origIdx !== q.correct;
                        return (
                          <button
                            key={origIdx}
                            type="button"
                            disabled={locked}
                            onClick={() => handleAnswerOption(mission, slot, origIdx)}
                            className={`rounded-xl border px-3.5 py-2.5 text-left text-xs leading-snug transition-all ${
                              isCorrectOpt
                                ? 'border-emerald-400/55 bg-emerald-500/20 font-semibold text-emerald-200'
                                : isWrongOpt
                                  ? 'border-rose-400/55 bg-rose-500/20 font-semibold text-rose-200'
                                  : locked
                                    ? 'border-white/8 bg-white/[0.02] text-white/40'
                                    : 'cursor-pointer border-white/12 bg-white/[0.04] text-white/85 hover:border-[#FF682D]/50 hover:bg-[#FF682D]/12 hover:text-white'
                            }`}
                          >
                            {q.options[origIdx]}
                          </button>
                        );
                      })}
                    </div>

                    {locked && (
                      <div
                        className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
                          chosen === q.correct
                            ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                            : 'border-rose-400/25 bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        <strong>{chosen === q.correct ? ui.correctWord : ui.wrongWord}</strong>{' '}
                        {q.explain}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Final Score & Save Result */}
        {cur.checked && (
          <section className="qyzyl-glass-card rounded-3xl p-6">
            {!savedBase || !answeredAll || !evalRes ? (
              <p className="text-center text-xs text-white/60">
                {!savedBase ? ui.waitBase : ui.waitQuiz}
              </p>
            ) : (
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <div
                  className={`flex size-24 shrink-0 flex-col items-center justify-center rounded-2xl border ${gradePillClasses(
                    finalGrade.cls
                  )}`}
                >
                  <span className="font-mono text-3xl font-extrabold">{finalTotal}</span>
                  <span className="font-mono text-[11px] opacity-75">/ 100</span>
                </div>

                <div className="flex-1">
                  <div className="text-lg font-bold text-[#fff5f2]">
                    {ui.finalTitle}: {finalGrade.letter} · {finalGrade.label}
                  </div>
                  <div className="mt-1 text-xs text-white/65">
                    {ui.practiceWord} {evalRes.practicePoints}/{PRACTICE_POINTS} + {ui.quizWord}{' '}
                    {qp.points}/{QUIZ_POINTS}
                    {finalXp > 0 ? ` · +${finalXp} XP` : ''}
                  </div>

                  <div className="mt-4 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => handleSaveMissionResult(mission, finalTotal, finalXp)}
                      className="lg-btn-accent h-10 rounded-full px-5 text-xs"
                    >
                      <Award className="relative z-10 size-4" />
                      <span className="relative z-10">{ui.saveResultBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRetakeQuiz(mission)}
                      className="lg-btn h-10 rounded-full px-4 text-xs"
                    >
                      <RefreshCw className="relative z-10 size-3.5 text-[#FF682D]" />
                      <span className="relative z-10">{ui.retakeBtn}</span>
                    </button>
                  </div>

                  {finalTotal < PASS_SCORE && (
                    <div className="mt-3 rounded-xl border border-[#FF682D]/30 bg-[#FF682D]/12 px-3.5 py-2 text-xs text-[#ffd8c8]">
                      <strong className="text-[#FF682D]">{ui.mentorLabel}</strong> {ui.passHint}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}
      </div>
    );
  };

  // ============================================================================
  // STUDENT MISSIONS LIST VIEW
  // ============================================================================
  const renderStudentList = () => {
    const xpPct = Math.round((totalXp / Math.max(1, maxXp)) * 100);

    return (
      <div className="space-y-5 pb-10">
        {/* Hero + Profile + Progress Stats */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
            <div>
              <div className="font-mono text-[11px] font-bold tracking-[0.18em] text-[#FF682D] uppercase">
                {ui.heroEyebrow}
              </div>
              <h2 className="mt-1.5 text-2xl font-bold text-[#fff5f2]">{ui.heroTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/70">{ui.heroDesc}</p>

              <div className="mt-5 flex flex-wrap gap-3">
                <label className="flex min-w-[220px] flex-1 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-white/55">{ui.studentName}</span>
                  <input
                    maxLength={60}
                    placeholder={ui.studentPlaceholder}
                    value={data.student}
                    onChange={(e) => {
                      const val = e.target.value;
                      persistAcademy((prev) => ({ ...prev, student: val }));
                    }}
                    className="h-10 rounded-xl border border-white/14 bg-black/35 px-3.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#FF682D]/60"
                  />
                </label>

                <label className="flex w-40 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-white/55">{ui.classCode}</span>
                  <input
                    maxLength={20}
                    placeholder="QYZYL-10B"
                    value={data.classCode}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      persistAcademy((prev) => ({ ...prev, classCode: val }));
                    }}
                    className="h-10 rounded-xl border border-white/14 bg-black/35 px-3.5 font-mono text-sm uppercase text-white outline-none placeholder:text-white/30 focus:border-[#FF682D]/60"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] text-white/50">{ui.statDone}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#fff5f2]">
                    {completedMissions.length}
                    <span className="text-xs font-normal text-white/45">
                      /{ACADEMY_MISSIONS.length}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/50">{ui.statXp}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-amber-300">
                    {totalXp}
                    <span className="text-xs font-normal text-white/45">/{maxXp}</span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/50">{ui.statAvg}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#fff5f2]">
                    {avgScore === null ? '—' : avgScore}
                    {avgScore !== null && (
                      <span className="text-xs font-normal text-white/45">/100</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-5">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-white/50">
                  <span>XP Progress</span>
                  <span className="font-mono text-[#FF682D]">{xpPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF682D] to-amber-400 transition-all duration-500"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5 Mission Cards Grid */}
        <div
          data-tutor-target="academy-missions"
          className="grid gap-4 rounded-3xl md:grid-cols-2 xl:grid-cols-3"
        >
          {ACADEMY_MISSIONS.map((m) => {
            const p = data.progress[m.id];
            const active = data.activeMission === m.id;
            const passed = (p?.best || 0) >= PASS_SCORE;

            return (
              <button
                key={m.id}
                type="button"
                data-tutor-target={`academy-mission-${m.id}`}
                onClick={() => setOpenMissionId(m.id)}
                className={`qyzyl-glass-card group flex flex-col justify-between rounded-3xl p-5 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                  active
                    ? 'border-[#FF682D]/60 shadow-[0_0_28px_rgba(255,104,45,0.22)]'
                    : 'hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg border border-[#FF682D]/35 bg-[#FF682D]/14 px-2.5 py-0.5 font-mono text-xs font-bold text-[#FF682D]">
                      {m.code}
                    </span>
                    <div className="flex items-center gap-1" title={`${m.difficulty} / 3`}>
                      {[1, 2, 3].map((i) => (
                        <span
                          key={i}
                          className={`size-2 rounded-full ${
                            i <= m.difficulty ? 'bg-[#FF682D]' : 'bg-white/15'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 text-base font-bold text-[#fff5f2] transition-colors group-hover:text-[#ffb494]">
                    {m.title}
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/60">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5 text-[#FF682D]/80" />
                      {m.site.name}
                    </span>
                    <span>
                      {SCENARIO_LABEL[locale][m.scenario]} · {m.durationH} {ui.hoursUnit}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="size-3.5 text-white/45" />
                      {ui.crewLabel} {m.crew}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {m.subjects.map((s) => (
                      <span
                        key={s}
                        className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          color: SUBJECT_COLOR[s] || '#94a3b8',
                          borderColor: `${SUBJECT_COLOR[s] || '#94a3b8'}44`,
                          backgroundColor: `${SUBJECT_COLOR[s] || '#94a3b8'}14`,
                        }}
                      >
                        {SUBJECT_LABEL[locale][s] || s}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-white/8 pt-3.5">
                  {passed ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                      ✓ {p.best} · {gradeFor(p.best, locale).letter}
                    </span>
                  ) : active ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FF682D]/45 bg-[#FF682D]/18 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffb494]">
                      ● {ui.statusActive}
                    </span>
                  ) : p?.attempts ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/35 bg-rose-500/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-rose-300">
                      {p.best} · {ui.statusRetry}
                    </span>
                  ) : (
                    <span className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 text-[11px] text-white/55">
                      {ui.statusNotStarted}
                    </span>
                  )}

                  <span className="font-mono text-xs font-semibold text-amber-300">+{m.xp} XP</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* How It Works + Export / Certificate Actions */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <h3 className="text-sm font-bold tracking-wide text-[#fff5f2] uppercase">
            {ui.howTitle}
          </h3>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ui.steps.map((st, idx) => (
              <div
                key={st.title}
                className="rounded-2xl border border-white/10 bg-black/25 p-4"
              >
                <div className="grid size-7 place-items-center rounded-full bg-[#FF682D]/20 font-mono text-xs font-bold text-[#FF682D]">
                  {idx + 1}
                </div>
                <div className="mt-2.5 text-sm font-semibold text-[#fff5f2]">{st.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-white/60">{st.desc}</p>
              </div>
            ))}
          </div>

          <div
            data-tutor-target="academy-export"
            className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl p-1"
          >
            <button
              type="button"
              disabled={!completedMissions.length}
              onClick={handleOpenCert}
              className="lg-btn-accent h-10 rounded-full px-5 text-xs disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Award className="relative z-10 size-4" />
              <span className="relative z-10">{ui.btnCert}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportStudentProgressJson(data);
                onToast(ui.tExportedToast);
              }}
              className="lg-btn h-10 rounded-full px-5 text-xs"
            >
              <Download className="relative z-10 size-4" />
              <span className="relative z-10">{ui.btnExport}</span>
            </button>

            <button
              type="button"
              onClick={handleResetProgress}
              className="lg-btn h-10 rounded-full px-4 text-xs text-white/65"
            >
              <RotateCcw className="relative z-10 size-3.5" />
              <span className="relative z-10">{ui.btnReset}</span>
            </button>
          </div>
        </section>
      </div>
    );
  };

  // ============================================================================
  // TEACHER CABINET VIEW
  // ============================================================================
  const renderTeacherView = () => {
    return (
      <div className="space-y-5 pb-10">
        {/* Teacher Hero + Class Code + KPIs */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
            <div>
              <div className="font-mono text-[11px] font-bold tracking-[0.18em] text-[#FF682D] uppercase">
                {ui.tEyebrow}
              </div>
              <h2 className="mt-1.5 text-2xl font-bold text-[#fff5f2]">{ui.tTitle}</h2>
              <p className="mt-2 text-sm leading-relaxed text-white/70">{ui.tDesc}</p>

              <div className="mt-5 flex flex-wrap items-end gap-3">
                <label className="flex min-w-[180px] flex-1 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-white/55">{ui.tClassLabel}</span>
                  <input
                    maxLength={40}
                    value={teacher.className}
                    onChange={(e) => {
                      const val = e.target.value;
                      persistTeacher((prev) => ({ ...prev, className: val }));
                    }}
                    className="h-10 rounded-xl border border-white/14 bg-black/35 px-3.5 text-sm text-white outline-none focus:border-[#FF682D]/60"
                  />
                </label>

                <label className="flex w-40 flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-white/55">{ui.classCode}</span>
                  <input
                    maxLength={20}
                    value={teacher.classCode}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      persistTeacher((prev) => ({ ...prev, classCode: val }));
                    }}
                    className="h-10 rounded-xl border border-white/14 bg-black/35 px-3.5 font-mono text-sm uppercase text-white outline-none focus:border-[#FF682D]/60"
                  />
                </label>

                <button
                  type="button"
                  onClick={handleCopyClassCode}
                  className="lg-btn h-10 rounded-full px-4 text-xs"
                >
                  <Copy className="relative z-10 size-3.5" />
                  <span className="relative z-10">{ui.tCopyCode}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-black/25 p-5">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="text-[11px] text-white/50">{ui.tStudentsStat}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#fff5f2]">
                    {allStudents.length}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/50">{ui.tAvgStat}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[#fff5f2]">
                    {classStats.classAvg === null ? '—' : classStats.classAvg}
                    {classStats.classAvg !== null && (
                      <span className="text-xs font-normal text-white/45">/100</span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/50">{ui.tPassStat}</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-300">
                    {classStats.passRate === null ? '—' : `${classStats.passRate}%`}
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <div className="text-[10px] font-bold tracking-wider text-white/45 uppercase">
                  {ui.tHardestLabel}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-[#ffb494]">
                  {classStats.hardest
                    ? `${classStats.hardest.mission.code} · ${classStats.hardest.mission.title} (${classStats.hardest.avg})`
                    : ui.tNoData}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Drag & Drop JSON Import + Demo Class + CSV Export */}
        <section
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleImportFiles(e.dataTransfer?.files);
          }}
          className={`qyzyl-glass-card rounded-3xl p-6 transition-all ${
            isDragging
              ? 'border-[#FF682D] bg-[#FF682D]/15 shadow-[0_0_32px_rgba(255,104,45,0.3)]'
              : 'border-dashed'
          }`}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="flex items-center gap-2 text-base font-bold text-[#fff5f2]">
                <Upload className="size-4 text-[#FF682D]" />
                {ui.tUploadTitle}
              </h3>
              <p className="mt-1 text-xs text-white/60">{ui.tUploadSub}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                data-tutor-target="teacher-import"
                onClick={() => fileInputRef.current?.click()}
                className="lg-btn-accent h-10 rounded-full px-5 text-xs"
              >
                <Upload className="relative z-10 size-4" />
                <span className="relative z-10">{ui.tUploadBtn}</span>
              </button>

              <button
                type="button"
                onClick={handleLoadDemoClass}
                className="lg-btn h-10 rounded-full px-4 text-xs"
              >
                <Users className="relative z-10 size-4 text-[#FF682D]" />
                <span className="relative z-10">{ui.tDemoBtn}</span>
              </button>

              <button
                type="button"
                data-tutor-target="teacher-export-csv"
                disabled={!allStudents.length}
                onClick={handleExportCsv}
                className="lg-btn h-10 rounded-full px-4 text-xs disabled:cursor-not-allowed disabled:opacity-45"
              >
                <FileSpreadsheet className="relative z-10 size-4 text-emerald-400" />
                <span className="relative z-10">{ui.tCsvBtn}</span>
              </button>

              {teacher.students.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearTeacherList}
                  className="lg-btn h-10 rounded-full px-4 text-xs text-rose-300"
                >
                  <Trash2 className="relative z-10 size-3.5" />
                  <span className="relative z-10">{ui.tClearBtn}</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Gradebook Table */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#fff5f2]">{ui.tTableTitle}</h3>
              <p className="mt-0.5 text-xs text-white/55">{ui.tTableSub}</p>
            </div>
            <span className="rounded-full border border-white/12 bg-white/5 px-3 py-1 font-mono text-xs text-white/75">
              {teacher.className} · {teacher.classCode}
            </span>
          </div>

          {allStudents.length > 0 ? (
            <div className="qyzyl-scroll mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] font-bold tracking-wider text-white/45 uppercase">
                    <th className="py-2.5 pr-4">{ui.tColStudent}</th>
                    {ACADEMY_MISSIONS.map((m) => (
                      <th key={m.id} className="px-2 py-2.5 text-center" title={m.title}>
                        {m.code}
                      </th>
                    ))}
                    <th className="px-2 py-2.5 text-center">{ui.tColAvg}</th>
                    <th className="px-2 py-2.5 text-right">{ui.tColXp}</th>
                    <th className="px-2 py-2.5 text-center">{ui.tColSource}</th>
                    <th className="w-8 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/8">
                  {allStudents.map((st) => {
                    const sum = studentSummary(st);
                    const g = gradeFor(sum.avg, locale);
                    const srcLabel =
                      st.source === 'local'
                        ? ui.tSrcLocal
                        : st.source === 'import'
                          ? ui.tSrcImport
                          : ui.tSrcDemo;
                    return (
                      <tr key={st.id} className="hover:bg-white/[0.025]">
                        <td className="py-3 pr-4">
                          <div className="font-semibold text-[#fff5f2]">{st.name}</div>
                          <div className="mt-0.5 text-[11px] text-white/45">
                            {st.classCode || teacher.classCode} · {ui.tPassedShort} {sum.passed}/
                            {ACADEMY_MISSIONS.length}
                          </div>
                        </td>
                        {ACADEMY_MISSIONS.map((m) => {
                          const r = st.missions?.[m.id];
                          if (!r || typeof r.best !== 'number') {
                            return (
                              <td key={m.id} className="px-2 py-3 text-center text-white/25">
                                —
                              </td>
                            );
                          }
                          const cg = gradeFor(r.best, locale);
                          return (
                            <td key={m.id} className="px-2 py-3 text-center">
                              <span
                                title={`${ui.attemptsWord}: ${r.attempts || 1}`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${gradePillClasses(
                                  cg.cls
                                )}`}
                              >
                                {r.best} <b>{cg.letter}</b>
                              </span>
                            </td>
                          );
                        })}
                        <td className="px-2 py-3 text-center">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${gradePillClasses(
                              g.cls
                            )}`}
                          >
                            {sum.avg === null ? '—' : `${sum.avg} ${g.letter}`}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right font-mono font-semibold text-amber-300">
                          {sum.xp} XP
                        </td>
                        <td className="px-2 py-3 text-center">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              st.source === 'import'
                                ? 'border-sky-400/35 bg-sky-500/15 text-sky-300'
                                : st.source === 'local'
                                  ? 'border-[#FF682D]/35 bg-[#FF682D]/15 text-[#ffb494]'
                                  : 'border-white/15 bg-white/5 text-white/60'
                            }`}
                          >
                            {srcLabel}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          {st.source !== 'local' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(st.id)}
                              className="inline-grid size-7 place-items-center rounded-full text-white/40 transition-colors hover:bg-rose-500/20 hover:text-rose-300"
                              title="Remove"
                            >
                              <X className="size-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-8 text-center text-xs leading-relaxed text-white/60">
              {ui.tEmpty}
            </div>
          )}
        </section>

        {/* Mistake Analytics by Mission */}
        <section className="qyzyl-glass-card rounded-3xl p-6">
          <h3 className="text-base font-bold text-[#fff5f2]">{ui.tAnalyticsTitle}</h3>
          <p className="mt-0.5 text-xs text-white/55">{ui.tAnalyticsSub}</p>

          <div className="mt-4 grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {missionAnalytics.map((st) => {
              const pct = st.avg ?? 0;
              const level: 'good' | 'warn' | 'bad' | '' =
                st.avg === null ? '' : st.avg >= 80 ? 'good' : st.avg >= 65 ? 'warn' : 'bad';
              const barColor =
                level === 'good'
                  ? 'bg-emerald-400'
                  : level === 'warn'
                    ? 'bg-amber-400'
                    : level === 'bad'
                      ? 'bg-rose-400'
                      : 'bg-white/20';
              const subjectsLocalized = st.mission.subjects
                .map((s) => SUBJECT_LABEL[locale][s] || s)
                .join(', ');
              const advice =
                st.avg === null
                  ? ui.tAdviceNone
                  : st.avg >= 80
                    ? ui.tAdviceGood
                    : st.avg >= 65
                      ? ui.tAdviceWarn
                      : ui.tAdviceBad(subjectsLocalized);

              return (
                <div
                  key={st.mission.id}
                  className="rounded-2xl border border-white/10 bg-black/25 p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg border border-[#FF682D]/35 bg-[#FF682D]/14 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FF682D]">
                      {st.mission.code}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${gradePillClasses(
                        level
                      )}`}
                    >
                      {st.avg === null ? ui.tNoData : `${st.avg} · ${st.passRate}%`}
                    </span>
                  </div>

                  <div className="mt-2.5 text-sm font-bold text-[#fff5f2]">{st.mission.title}</div>
                  <div className="mt-1 text-[11px] text-white/55">
                    {subjectsLocalized} · {ui.tSubmittedShort} {st.passed}/{st.count} ·{' '}
                    {ui.tAvgAttempts}: {st.avgAttempts}
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <p className="mt-2.5 text-xs leading-relaxed text-white/65">{advice}</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  };

  // ============================================================================
  // PRINTABLE PDF CERTIFICATE MODAL (@media print)
  // ============================================================================
  const renderCertificateModal = () => {
    if (!certOpen) return null;
    const subjects = [
      ...new Set(
        completedMissions.flatMap((m) => m.subjects.map((s) => SUBJECT_LABEL[locale][s] || s))
      ),
    ];
    const studentDisplay = data.student.trim() || ui.studentPlaceholder;

    return (
      <div
        className="fixed inset-0 z-[99985] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
        onClick={(e) => {
          if (e.target === e.currentTarget) setCertOpen(false);
        }}
      >
        <div className="qyzyl-print-cert relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border-4 border-[#1c1412] bg-[#fffdfb] p-8 text-center text-[#1c1412] shadow-2xl outline outline-2 -outline-offset-[14px] outline-[#FF682D]">
          <div
            data-print-hide="true"
            className="mb-5 flex items-center justify-between gap-3 border-b border-black/10 pb-4"
          >
            <button
              type="button"
              onClick={() => window.print()}
              className="lg-btn-accent h-9 rounded-full px-5 text-xs"
            >
              <Printer className="relative z-10 size-4" />
              <span className="relative z-10">{ui.certPrintBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => setCertOpen(false)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/15 bg-black/5 px-4 text-xs font-semibold text-[#1c1412] hover:bg-black/10"
            >
              <X className="size-4" />
              <span>{ui.certCloseBtn}</span>
            </button>
          </div>

          <div className="font-mono text-[11px] font-bold tracking-[0.28em] text-[#c84b2a] uppercase">
            {ui.certEyebrow}
          </div>
          <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-[#1c1412]">
            {ui.certTitle}
          </h1>
          <div className="mt-2 text-sm text-[#5b4e4a]">{ui.certConfirm}</div>
          <div className="mx-auto my-4 inline-block border-b-2 border-[#FF682D] px-8 pb-1.5 text-3xl font-bold text-[#1c1412]">
            {studentDisplay}
          </div>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-[#3a2f2c]">
            {ui.certBody(completedMissions.length, ACADEMY_MISSIONS.length, totalXp)}
          </p>

          <table className="my-6 w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e5dcd6] text-[10px] tracking-wider text-[#7a6a66] uppercase">
                <th className="px-2.5 py-2">{ui.colCode}</th>
                <th className="px-2.5 py-2">{ui.colMission}</th>
                <th className="px-2.5 py-2">{ui.colSubjects}</th>
                <th className="px-2.5 py-2 text-right">{ui.colScore}</th>
              </tr>
            </thead>
            <tbody>
              {completedMissions.map((m) => {
                const p = data.progress[m.id];
                return (
                  <tr key={m.id} className="border-b border-[#e5dcd6]">
                    <td className="px-2.5 py-2 font-mono font-bold text-[#c84b2a]">{m.code}</td>
                    <td className="px-2.5 py-2 font-semibold">{m.title}</td>
                    <td className="px-2.5 py-2 text-[#5b4e4a]">
                      {m.subjects.map((s) => SUBJECT_LABEL[locale][s] || s).join(', ')}
                    </td>
                    <td className="px-2.5 py-2 text-right font-mono font-bold">
                      {p.best} · {gradeFor(p.best, locale).letter}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="text-xs text-[#3a2f2c]">
            {ui.certDomains} <strong>{subjects.join(' · ')}</strong>
          </div>

          <div className="mt-8 flex items-center justify-between border-t border-[#e5dcd6] pt-4 text-xs text-[#5b4e4a]">
            <span>
              {ui.certDate} {new Date().toLocaleDateString(locale === 'en' ? 'en-US' : 'ru-RU')}
            </span>
            <span>{ui.certPlatform}</span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      {renderRoleBar()}
      {role === 'teacher'
        ? renderTeacherView()
        : openMission
          ? renderMissionDetail(openMission)
          : renderStudentList()}
      {renderCertificateModal()}
    </div>
  );
}
