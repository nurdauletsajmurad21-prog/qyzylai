// Кабинет учителя QYZYL Academy: таблица класса, аналитика по темам,
// загрузка отчётов учеников (.json), демо-класс для презентации и экспорт ведомости в CSV.
const TEACHER_KEY = 'qyzyl-academy-teacher-v1';
const PASS_SCORE = 60;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function gradeFor(score) {
  if (score === null || score === undefined) return { letter: '—', cls: '' };
  if (score >= 90) return { letter: 'A', cls: 'good' };
  if (score >= 75) return { letter: 'B', cls: 'good' };
  if (score >= PASS_SCORE) return { letter: 'C', cls: 'warn' };
  return { letter: 'F', cls: 'bad' };
}

export function loadTeacherState() {
  try {
    const raw = JSON.parse(localStorage.getItem(TEACHER_KEY) || 'null');
    return {
      classCode: 'QYZYL-10B',
      className: '10 «Б» · STEM',
      students: [],
      ...(raw || {})
    };
  } catch {
    return { classCode: 'QYZYL-10B', className: '10 «Б» · STEM', students: [] };
  }
}

export function saveTeacherState(ts) {
  try { localStorage.setItem(TEACHER_KEY, JSON.stringify(ts)); } catch (_) {}
}

function buildDemoClass(classCode) {
  return [
    {
      id: 'demo-1', name: 'Айгерим Нурлан', classCode, source: 'demo',
      missions: { outpost: { best: 96, attempts: 1 }, flare: { best: 92, attempts: 2 }, ice: { best: 88, attempts: 1 }, night: { best: 84, attempts: 2 }, budget: { best: 91, attempts: 2 } }
    },
    {
      id: 'demo-2', name: 'Данияр Касымов', classCode, source: 'demo',
      missions: { outpost: { best: 87, attempts: 1 }, flare: { best: 64, attempts: 3 }, ice: { best: 79, attempts: 2 }, night: { best: 72, attempts: 2 }, budget: { best: 54, attempts: 2 } }
    },
    {
      id: 'demo-3', name: 'Алина Серикова', classCode, source: 'demo',
      missions: { outpost: { best: 100, attempts: 1 }, flare: { best: 95, attempts: 1 }, ice: { best: 94, attempts: 1 }, night: { best: 90, attempts: 1 }, budget: { best: 86, attempts: 2 } }
    },
    {
      id: 'demo-4', name: 'Нурсултан Толеген', classCode, source: 'demo',
      missions: { outpost: { best: 78, attempts: 2 }, flare: { best: 48, attempts: 2 }, ice: { best: 66, attempts: 2 }, night: { best: 52, attempts: 3 }, budget: null }
    },
    {
      id: 'demo-5', name: 'Мадина Бекова', classCode, source: 'demo',
      missions: { outpost: { best: 91, attempts: 1 }, flare: { best: 82, attempts: 2 }, ice: { best: 85, attempts: 1 }, night: { best: 68, attempts: 2 }, budget: { best: 74, attempts: 3 } }
    },
    {
      id: 'demo-6', name: 'Арман Жумабаев', classCode, source: 'demo',
      missions: { outpost: { best: 68, attempts: 2 }, flare: { best: 55, attempts: 2 }, ice: { best: 71, attempts: 1 }, night: null, budget: null }
    },
    {
      id: 'demo-7', name: 'София Лебедева', classCode, source: 'demo',
      missions: { outpost: { best: 93, attempts: 1 }, flare: { best: 76, attempts: 2 }, ice: { best: 90, attempts: 1 }, night: { best: 81, attempts: 1 }, budget: { best: 62, attempts: 2 } }
    },
    {
      id: 'demo-8', name: 'Тимур Муратов', classCode, source: 'demo',
      missions: { outpost: { best: 82, attempts: 1 }, flare: { best: 42, attempts: 2 }, ice: { best: 58, attempts: 2 }, night: { best: 46, attempts: 2 }, budget: null }
    }
  ];
}

function normalizeImportedStudent(payload, missions, fallbackCode) {
  if (!payload || !Array.isArray(payload.missions)) return null;
  const byCode = Object.fromEntries(missions.map(m => [m.code, m.id]));
  const map = {};
  payload.missions.forEach(item => {
    const mid = byCode[item.code] || item.id;
    if (!mid) return;
    if (typeof item.best === 'number') {
      map[mid] = { best: Math.round(item.best), attempts: Number(item.attempts) || 1 };
    }
  });
  const name = (payload.student || 'Ученик без имени').trim();
  return {
    id: `imp-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    classCode: (payload.classCode || fallbackCode || 'QYZYL-10B').trim(),
    source: 'import',
    exportedAt: payload.exportedAt || new Date().toISOString(),
    missions: map
  };
}

function buildLocalStudentRow(localData, missions, fallbackCode) {
  const hasAny = missions.some(m => typeof localData.progress?.[m.id]?.best === 'number');
  if (!hasAny && !localData.student) return null;
  const map = {};
  missions.forEach(m => {
    const p = localData.progress?.[m.id];
    if (typeof p?.best === 'number') {
      map[m.id] = { best: p.best, attempts: p.attempts || 1 };
    }
  });
  return {
    id: 'local-current',
    name: localData.student || 'Текущий ученик (этот браузер)',
    classCode: localData.classCode || fallbackCode || 'QYZYL-10B',
    source: 'local',
    missions: map
  };
}

function studentSummary(student, missions) {
  const scores = [];
  let passed = 0;
  let attempts = 0;
  let xp = 0;
  missions.forEach(m => {
    const r = student.missions?.[m.id];
    if (r && typeof r.best === 'number') {
      scores.push(r.best);
      attempts += r.attempts || 1;
      if (r.best >= PASS_SCORE) {
        passed++;
        xp += Math.round((m.xp * r.best) / 100);
      }
    }
  });
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
  return { avg, passed, attempted: scores.length, attempts, xp };
}

function exportGradebookCsv(rows, missions, classCode) {
  const csvEsc = v => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const header = ['Ученик', 'Код класса', ...missions.map(m => `${m.code} ${m.title}`), 'Пройдено', 'Средний балл', 'Оценка', 'Опыт'];
  const lines = [header.map(csvEsc).join(';')];
  rows.forEach(st => {
    const sum = studentSummary(st, missions);
    const cols = [
      st.name,
      st.classCode || classCode,
      ...missions.map(m => st.missions?.[m.id]?.best ?? ''),
      `${sum.passed}/${missions.length}`,
      sum.avg ?? '',
      gradeFor(sum.avg).letter,
      sum.xp
    ];
    lines.push(cols.map(csvEsc).join(';'));
  });
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `qyzyl-vedomost-${(classCode || 'class').replace(/[^a-zA-Z0-9_-]/g, '')}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function renderTeacherView(container, { missions, localData, notify, onRerender }) {
  const ts = loadTeacherState();
  const localRow = buildLocalStudentRow(localData, missions, ts.classCode);
  const allStudents = [
    ...(localRow ? [localRow] : []),
    ...(ts.students || [])
  ];

  // Вычисляем аналитику класса и по каждой миссии
  const missionStats = missions.map(m => {
    const results = allStudents
      .map(s => s.missions?.[m.id])
      .filter(r => r && typeof r.best === 'number');
    const passed = results.filter(r => r.best >= PASS_SCORE).length;
    const avg = results.length ? Math.round(results.reduce((s, r) => s + r.best, 0) / results.length) : null;
    const passRate = results.length ? Math.round((passed / results.length) * 100) : null;
    const avgAttempts = results.length ? (results.reduce((s, r) => s + (r.attempts || 1), 0) / results.length).toFixed(1) : '—';
    return { mission: m, count: results.length, passed, avg, passRate, avgAttempts };
  });

  const allScores = allStudents.map(s => studentSummary(s, missions).avg).filter(v => v !== null);
  const classAvg = allScores.length ? Math.round(allScores.reduce((a, b) => a + b, 0) / allScores.length) : null;
  const totalAttemptsCount = missionStats.reduce((s, x) => s + x.count, 0);
  const totalPassedCount = missionStats.reduce((s, x) => s + x.passed, 0);
  const overallPassRate = totalAttemptsCount ? Math.round((totalPassedCount / totalAttemptsCount) * 100) : null;

  const hardest = missionStats
    .filter(x => x.avg !== null)
    .sort((a, b) => a.avg - b.avg)[0] || null;

  container.innerHTML = `
    <section class="ac-hero tc-hero">
      <div class="ac-hero-text">
        <div class="ac-eyebrow">QYZYL · КАБИНЕТ УЧИТЕЛЯ</div>
        <h2>Управление классом и аналитика</h2>
        <p>Раздайте ученикам код класса — они выполнят миссии и отправят файл прогресса. Загрузите отчёты сюда, чтобы увидеть оценки, пробелы по предметам и выгрузить ведомость в таблицу.</p>
        <div class="tc-class-row">
          <div class="ac-student">
            <label for="tc-class-name">Класс</label>
            <input id="tc-class-name" maxlength="40" value="${esc(ts.className)}">
          </div>
          <div class="ac-student">
            <label for="tc-class-code">Код класса</label>
            <input id="tc-class-code" maxlength="20" style="width:140px;font-family:var(--mono);text-transform:uppercase" value="${esc(ts.classCode)}">
          </div>
          <button type="button" class="button button-quiet" id="tc-copy-code">Скопировать код</button>
        </div>
      </div>
      <div class="ac-stats tc-stats">
        <div class="ac-stat"><span>Учеников</span><b>${allStudents.length}</b></div>
        <div class="ac-stat"><span>Средний балл</span><b>${classAvg === null ? '—' : classAvg}<small>${classAvg === null ? '' : ' / 100'}</small></b></div>
        <div class="ac-stat"><span>Зачёт миссий</span><b>${overallPassRate === null ? '—' : overallPassRate + '%'}</b></div>
        <div class="tc-hardest">
          <span>Сложнее всего классу</span>
          <b>${hardest ? `${hardest.mission.code} · ${esc(hardest.mission.title)} (ср. ${hardest.avg})` : 'Пока нет данных'}</b>
        </div>
      </div>
    </section>

    <section class="card tc-toolbar-card">
      <div class="tc-dropzone" id="tc-dropzone">
        <div>
          <div class="card-title">Загрузка отчётов учеников (.json)</div>
          <div class="card-sub">Перетащите сюда один или сразу несколько файлов <code>qyzyl-academy-*.json</code> от учеников или выберите их с компьютера.</div>
        </div>
        <div class="ac-actions-row">
          <input type="file" id="tc-file-input" accept=".json,application/json" multiple style="display:none">
          <button type="button" class="button" id="tc-upload-btn">Загрузить отчёты (.json)</button>
          <button type="button" class="button button-quiet" id="tc-demo-btn">Загрузить демо-класс (8 чел.)</button>
          <button type="button" class="button button-quiet" id="tc-csv-btn" ${allStudents.length ? '' : 'disabled'}>Экспорт ведомости (CSV)</button>
          ${ts.students?.length ? '<button type="button" class="button button-quiet" id="tc-clear-btn">Очистить список</button>' : ''}
        </div>
      </div>
    </section>

    <section class="card" style="margin-bottom:16px">
      <div class="card-head">
        <div>
          <div class="card-title">Журнал успеваемости класса</div>
          <div class="card-sub">Сводка по всем 5 учебным миссиям · зелёный ≥ 75, оранжевый ≥ 60, красный &lt; 60</div>
        </div>
        <span class="ac-status">${esc(ts.className)} · ${esc(ts.classCode)}</span>
      </div>
      ${allStudents.length ? `
        <div class="tc-table-wrap">
          <table class="table tc-table">
            <thead>
              <tr>
                <th>УЧЕНИК</th>
                ${missions.map(m => `<th title="${esc(m.title)}">${m.code}</th>`).join('')}
                <th>СРЕДНИЙ</th>
                <th>ОПЫТ</th>
                <th>ИСТОЧНИК</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${allStudents.map(st => {
                const sum = studentSummary(st, missions);
                const g = gradeFor(sum.avg);
                const srcLabel = st.source === 'local' ? 'Этот ПК' : st.source === 'import' ? 'Импорт' : 'Демо';
                return `
                  <tr>
                    <td>
                      <strong class="tc-st-name">${esc(st.name)}</strong>
                      <div class="tc-st-sub">${esc(st.classCode || ts.classCode)} · пройдено ${sum.passed}/${missions.length}</div>
                    </td>
                    ${missions.map(m => {
                      const r = st.missions?.[m.id];
                      if (!r || typeof r.best !== 'number') return '<td><span class="tc-cell-empty">—</span></td>';
                      const cg = gradeFor(r.best);
                      return `<td><span class="tc-score-chip ${cg.cls}" title="Попыток: ${r.attempts || 1}">${r.best} <b>${cg.letter}</b></span></td>`;
                    }).join('')}
                    <td><span class="tc-score-chip ${g.cls}">${sum.avg === null ? '—' : `${sum.avg} <b>${g.letter}</b>`}</span></td>
                    <td style="font-family:var(--mono);color:#fbbf24">${sum.xp} XP</td>
                    <td><span class="tc-src-tag is-${st.source}">${srcLabel}</span></td>
                    <td>${st.source === 'local' ? '' : `<button type="button" class="tc-del-btn" data-del-st="${esc(st.id)}" title="Удалить из журнала">✕</button>`}</td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      ` : `
        <div class="tc-empty">
          В журнале пока нет учеников. Загрузите отчёты <code>.json</code> от учеников или нажмите <b>«Загрузить демо-класс (8 чел.)»</b>, чтобы посмотреть, как выглядит аналитика класса.
        </div>
      `}
    </section>

    <section class="card">
      <div class="card-head">
        <div>
          <div class="card-title">Аналитика по темам и миссиям</div>
          <div class="card-sub">Показывает учителю, какую тему класс усвоил хорошо, а что нужно разобрать повторно на уроке</div>
        </div>
      </div>
      <div class="tc-analytics-grid">
        ${missionStats.map(st => {
          const pct = st.avg ?? 0;
          const level = st.avg === null ? '' : st.avg >= 80 ? 'good' : st.avg >= 65 ? 'warn' : 'bad';
          const advice = st.avg === null
            ? 'Ещё никто из класса не сдавал эту миссию.'
            : st.avg >= 80
              ? 'Класс уверенно справляется с темой.'
              : st.avg >= 65
                ? 'Есть отдельные ошибки — полезно разобрать формулы в классе.'
                : `Рекомендуется повторный разбор темы (${st.mission.subjects.join(', ')}).`;
          return `
            <div class="tc-topic-card">
              <div class="ac-card-top">
                <span class="ac-code">${st.mission.code}</span>
                <span class="tc-topic-rate ${level}">${st.avg === null ? 'нет данных' : `ср. ${st.avg} · зачёт ${st.passRate}%`}</span>
              </div>
              <div class="tc-topic-title">${esc(st.mission.title)}</div>
              <div class="tc-topic-meta">${esc(st.mission.subjects.join(' · '))} · сдали ${st.passed}/${st.count} · попыток в ср.: ${st.avgAttempts}</div>
              <div class="tc-bar"><i class="${level}" style="width:${pct}%"></i></div>
              <div class="tc-topic-advice">${esc(advice)}</div>
            </div>`;
        }).join('')}
      </div>
    </section>
  `;

  // Обработчики
  const nameIn = container.querySelector('#tc-class-name');
  const codeIn = container.querySelector('#tc-class-code');
  const persistMeta = () => {
    const cur = loadTeacherState();
    cur.className = nameIn.value.trim() || '10 «Б» · STEM';
    cur.classCode = (codeIn.value.trim() || 'QYZYL-10B').toUpperCase();
    codeIn.value = cur.classCode;
    saveTeacherState(cur);
  };
  nameIn.onchange = persistMeta;
  codeIn.onchange = persistMeta;

  container.querySelector('#tc-copy-code').onclick = async () => {
    persistMeta();
    const code = codeIn.value.trim();
    try {
      await navigator.clipboard.writeText(code);
      notify(`Код класса ${code} скопирован`);
    } catch {
      notify(`Код класса: ${code}`);
    }
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const cur = loadTeacherState();
    let added = 0;
    for (const file of files) {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const st = normalizeImportedStudent(parsed, missions, cur.classCode);
        if (!st) continue;
        const idx = cur.students.findIndex(x => x.id === st.id);
        if (idx >= 0) cur.students[idx] = st;
        else cur.students.push(st);
        added++;
      } catch (_) {}
    }
    saveTeacherState(cur);
    notify(added ? `Загружено отчётов учеников: ${added}` : 'Не удалось распознать файлы отчётов');
    onRerender();
  };

  const fileInput = container.querySelector('#tc-file-input');
  container.querySelector('#tc-upload-btn').onclick = () => fileInput.click();
  fileInput.onchange = () => handleFiles(fileInput.files);

  const dz = container.querySelector('#tc-dropzone');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('is-over'); };
  dz.ondragleave = () => dz.classList.remove('is-over');
  dz.ondrop = e => {
    e.preventDefault();
    dz.classList.remove('is-over');
    handleFiles(e.dataTransfer?.files);
  };

  container.querySelector('#tc-demo-btn').onclick = () => {
    const cur = loadTeacherState();
    const demo = buildDemoClass(cur.classCode);
    const nonDemo = (cur.students || []).filter(s => s.source !== 'demo');
    cur.students = [...nonDemo, ...demo];
    saveTeacherState(cur);
    notify('Загружен демо-класс (8 учеников)');
    onRerender();
  };

  container.querySelector('#tc-csv-btn').onclick = () => {
    exportGradebookCsv(allStudents, missions, ts.classCode);
    notify('Ведомость класса сохранена в CSV');
  };

  const clearBtn = container.querySelector('#tc-clear-btn');
  if (clearBtn) {
    clearBtn.onclick = () => {
      if (!confirm('Очистить импортированных и демо-учеников из журнала?')) return;
      const cur = loadTeacherState();
      cur.students = [];
      saveTeacherState(cur);
      notify('Список класса очищен');
      onRerender();
    };
  }

  container.querySelectorAll('[data-del-st]').forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.delSt;
      const cur = loadTeacherState();
      cur.students = (cur.students || []).filter(s => s.id !== id);
      saveTeacherState(cur);
      onRerender();
    };
  });
}

export { normalizeImportedStudent, studentSummary };
