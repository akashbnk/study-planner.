/* ================================================
   STUDY PLANNER — app.js
   ================================================ */

'use strict';

// ── STORAGE ──────────────────────────────────────
const Store = {
  get(k, d = null) {
    try { const v = localStorage.getItem('sp_' + k); return v ? JSON.parse(v) : d; }
    catch { return d; }
  },
  set(k, v) { localStorage.setItem('sp_' + k, JSON.stringify(v)); }
};

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── TODO MANAGER ─────────────────────────────────
class TodoManager {
  constructor() {
    this.tasks  = Store.get('todos', []);
    this.filter = 'all';
    this._init();
  }

  _init() {
    document.getElementById('todo-add-btn')    .addEventListener('click',  () => this.openModal());
    document.getElementById('todo-save-btn')   .addEventListener('click',  () => this.addTask());
    document.getElementById('todo-cancel-btn') .addEventListener('click',  () => this.closeModal());
    document.getElementById('todo-modal-close').addEventListener('click',  () => this.closeModal());
    document.getElementById('todo-title')      .addEventListener('keydown', e => { if (e.key==='Enter') this.addTask(); });

    document.querySelectorAll('.filter-btn').forEach(b =>
      b.addEventListener('click', () => {
        document.querySelectorAll('.filter-btn').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        this.filter = b.dataset.filter;
        this.render();
      })
    );
    this.render();
  }

  openModal() {
    document.getElementById('todo-modal').classList.add('open');
    setTimeout(() => document.getElementById('todo-title').focus(), 50);
  }

  closeModal() {
    document.getElementById('todo-modal').classList.remove('open');
    document.getElementById('todo-title').value = '';
    document.getElementById('todo-tag').value   = '';
    document.querySelector('input[name="priority"][value="medium"]').checked = true;
  }

  addTask() {
    const title = document.getElementById('todo-title').value.trim();
    if (!title) { document.getElementById('todo-title').focus(); return; }
    const priority = document.querySelector('input[name="priority"]:checked')?.value || 'medium';
    const tag      = document.getElementById('todo-tag').value.trim();

    this.tasks.unshift({ id: Date.now(), title, tag, priority, completed: false });
    this._save(); this.render(); this.closeModal();
  }

  toggleTask(id) {
    const t = this.tasks.find(t => t.id === id);
    if (t) { t.completed = !t.completed; this._save(); this.render(); }
  }

  deleteTask(id) {
    this.tasks = this.tasks.filter(t => t.id !== id);
    this._save(); this.render();
  }

  _filtered() {
    switch (this.filter) {
      case 'pending':   return this.tasks.filter(t => !t.completed);
      case 'completed': return this.tasks.filter(t =>  t.completed);
      case 'high':      return this.tasks.filter(t => t.priority === 'high');
      case 'medium':    return this.tasks.filter(t => t.priority === 'medium');
      case 'low':       return this.tasks.filter(t => t.priority === 'low');
      default:          return this.tasks;
    }
  }

  render() {
    // progress
    const total     = this.tasks.length;
    const done      = this.tasks.filter(t => t.completed).length;
    const pct       = total ? Math.round(done/total*100) : 0;
    document.getElementById('todo-progress-text').textContent = `${done} / ${total} tasks completed`;
    document.getElementById('todo-progress-fill').style.width = pct + '%';

    const list    = document.getElementById('todo-list');
    const empty   = document.getElementById('todo-empty');
    const items   = this._filtered();
    list.querySelectorAll('.todo-item').forEach(el => el.remove());

    empty.style.display = items.length ? 'none' : 'block';

    items.forEach(t => {
      const el = document.createElement('div');
      el.className = 'todo-item' + (t.completed ? ' completed' : '');
      el.innerHTML = `
        <div class="todo-checkbox ${t.completed?'checked':''}" onclick="app.todo.toggleTask(${t.id})"></div>
        <div class="todo-content">
          <div class="todo-title">${esc(t.title)}</div>
          <div class="todo-meta">
            ${t.tag ? `<span class="tag tag-subject">${esc(t.tag)}</span>` : ''}
            <span class="tag tag-${t.priority}">${t.priority==='high'?'🔴 High':t.priority==='medium'?'🟡 Medium':'🟢 Low'}</span>
          </div>
        </div>
        <button class="todo-delete" onclick="app.todo.deleteTask(${t.id})" title="Delete">🗑️</button>`;
      list.appendChild(el);
    });
  }

  _save() { Store.set('todos', this.tasks); }
}

// ── POMODORO TIMER ───────────────────────────────
class PomodoroTimer {
  constructor() {
    const saved        = Store.get('pomo_settings', { work:25, short:5, long:15 });
    this.dur           = saved;
    this.mode          = 'work';
    this.totalTime     = saved.work * 60;
    this.timeLeft      = this.totalTime;
    this.running       = false;
    this.interval      = null;
    const today        = new Date().toDateString();
    const dc           = Store.get('pomo_day', { date:'', count:0, mins:0 });
    this.dayCount      = dc.date === today ? dc : { date:today, count:0, mins:0 };
    this._init();
  }

  _init() {
    document.getElementById('timer-start-btn')   .addEventListener('click', () => this._toggle());
    document.getElementById('timer-reset-btn')   .addEventListener('click', () => this._reset());
    document.getElementById('timer-skip-btn')    .addEventListener('click', () => this._skip());
    document.getElementById('apply-settings-btn').addEventListener('click', () => this._applySettings());

    document.querySelectorAll('.mode-tab').forEach(tab =>
      tab.addEventListener('click', () => {
        this._pause();
        document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        this._setMode(tab.dataset.mode);
      })
    );

    document.addEventListener('keydown', e => {
      if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); this._toggle(); }
    });

    document.getElementById('work-duration') .value = this.dur.work;
    document.getElementById('short-duration').value = this.dur.short;
    document.getElementById('long-duration') .value = this.dur.long;

    this._updateDisplay();
    this._updateStats();
  }

  _toggle() { this.running ? this._pause() : this._start(); }

  _start() {
    this.running = true;
    document.getElementById('timer-start-btn').textContent = '⏸ Pause';
    this.interval = setInterval(() => this._tick(), 1000);
  }

  _pause() {
    this.running = false;
    document.getElementById('timer-start-btn').textContent = '▶ Resume';
    clearInterval(this.interval);
  }

  _reset() {
    this._pause();
    this.timeLeft = this.totalTime;
    document.getElementById('timer-start-btn').textContent = '▶ Start';
    this._updateDisplay();
  }

  _skip() {
    if (this.mode === 'work') {
      this.dayCount.count++;
      this.dayCount.mins += Math.round((this.totalTime - this.timeLeft) / 60);
      Store.set('pomo_day', this.dayCount);
      this._updateStats();
    }
    this._pause();
    const next = this.mode === 'work'
      ? (this.dayCount.count % 4 === 0 ? 'long' : 'short')
      : 'work';
    const tab = document.querySelector(`.mode-tab[data-mode="${next}"]`);
    document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    this._setMode(next);
    document.getElementById('timer-start-btn').textContent = '▶ Start';
  }

  _tick() {
    if (this.timeLeft <= 0) { this._onComplete(); return; }
    this.timeLeft--;
    this._updateDisplay();
  }

  _onComplete() {
    this._pause();
    this._beep();
    if (this.mode === 'work') {
      this.dayCount.count++;
      this.dayCount.mins += this.dur.work;
      Store.set('pomo_day', this.dayCount);
      this._updateStats();
    }
    this._skip();
    this._start();
  }

  _setMode(mode) {
    this.mode      = mode;
    this.totalTime = (mode==='work' ? this.dur.work : mode==='short' ? this.dur.short : this.dur.long) * 60;
    this.timeLeft  = this.totalTime;
    const labels   = { work:'Focus Time', short:'Short Break', long:'Long Break' };
    document.getElementById('timer-mode-label').textContent = labels[mode];
    this._updateDisplay();
  }

  _applySettings() {
    const w = parseInt(document.getElementById('work-duration') .value) || 25;
    const s = parseInt(document.getElementById('short-duration').value) || 5;
    const l = parseInt(document.getElementById('long-duration') .value) || 15;
    this.dur = { work:w, short:s, long:l };
    Store.set('pomo_settings', this.dur);
    this._pause();
    this._setMode(this.mode);
    document.getElementById('timer-start-btn').textContent = '▶ Start';
    const btn = document.getElementById('apply-settings-btn');
    btn.textContent = '✓ Applied!';
    setTimeout(() => { btn.textContent = 'Apply Settings'; }, 2000);
  }

  _updateDisplay() {
    const m = Math.floor(this.timeLeft / 60);
    const s = this.timeLeft % 60;
    const str = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    document.getElementById('timer-display').textContent = str;

    // SVG ring  r=115  circumference≈722.57
    const C  = 722.57;
    const off = C * (1 - this.timeLeft / this.totalTime);
    document.getElementById('ring-progress').style.strokeDashoffset = off;

    document.title = this.running ? `${str} — StudyPlanner` : 'StudyPlanner';
  }

  _updateStats() {
    document.getElementById('pomodoro-count').textContent = this.dayCount.count;
    document.getElementById('focus-minutes') .textContent = this.dayCount.mins;
  }

  _beep() {
    try {
      const ctx   = new (window.AudioContext || window.webkitAudioContext)();
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = freq; osc.type = 'sine';
        const t0 = ctx.currentTime + i * 0.22;
        gain.gain.setValueAtTime(0.4, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.42);
        osc.start(t0); osc.stop(t0 + 0.45);
      });
    } catch {}
  }
}

// ── REMINDER MANAGER ─────────────────────────────
class ReminderManager {
  constructor() {
    this.reminders = Store.get('reminders', []);
    this._init();
  }

  _init() {
    document.getElementById('reminder-add-btn')   .addEventListener('click', () => this.openModal());
    document.getElementById('reminder-save-btn')  .addEventListener('click', () => this.add());
    document.getElementById('reminder-cancel-btn').addEventListener('click', () => this.closeModal());
    document.getElementById('reminder-modal-close').addEventListener('click', () => this.closeModal());

    // Default date = today
    document.getElementById('reminder-date').value = new Date().toISOString().split('T')[0];

    this.render();
    this._requestPerm();
    this._checkReminders();
    setInterval(() => this._checkReminders(), 30000);
  }

  _requestPerm() {
    if ('Notification' in window && Notification.permission === 'default')
      Notification.requestPermission();
  }

  openModal() {
    document.getElementById('reminder-modal').classList.add('open');
    setTimeout(() => document.getElementById('reminder-title').focus(), 50);
  }

  closeModal() {
    document.getElementById('reminder-modal').classList.remove('open');
    document.getElementById('reminder-title').value = '';
    document.getElementById('reminder-note') .value = '';
    document.getElementById('reminder-time') .value = '';
  }

  add() {
    const title = document.getElementById('reminder-title').value.trim();
    const note  = document.getElementById('reminder-note') .value.trim();
    const date  = document.getElementById('reminder-date') .value;
    const time  = document.getElementById('reminder-time') .value;
    if (!title || !date || !time) { alert('Please fill in title, date, and time.'); return; }

    this.reminders.push({ id: Date.now(), title, note, datetime:`${date}T${time}`, fired:false });
    this.reminders.sort((a,b) => new Date(a.datetime) - new Date(b.datetime));
    this._save(); this.render(); this.closeModal();
  }

  snooze(id) {
    const r = this.reminders.find(r => r.id===id);
    if (!r) return;
    const dt = new Date(r.datetime);
    dt.setMinutes(dt.getMinutes() + 10);
    r.datetime = dt.toISOString().slice(0,16);
    r.fired    = false;
    this._save(); this.render();
  }

  dismiss(id) {
    this.reminders = this.reminders.filter(r => r.id!==id);
    this._save(); this.render();
  }

  _checkReminders() {
    const now = new Date();
    let changed = false;
    this.reminders.forEach(r => {
      if (!r.fired && new Date(r.datetime) <= now) {
        r.fired = true; changed = true;
        if ('Notification' in window && Notification.permission==='granted') {
          new Notification(`⏰ ${r.title}`, { body: r.note || 'Study reminder!', icon:'📚' });
        }
      }
    });
    if (changed) { this._save(); this.render(); }
  }

  render() {
    const list  = document.getElementById('reminders-list');
    const empty = document.getElementById('reminders-empty');
    list.querySelectorAll('.reminder-item').forEach(el => el.remove());
    empty.style.display = this.reminders.length ? 'none' : 'block';

    const now = new Date();
    this.reminders.forEach(r => {
      const dt      = new Date(r.datetime);
      const isPast  = dt < now;
      const dateStr = dt.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'});
      const timeStr = dt.toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit'});
      const el = document.createElement('div');
      el.className = 'reminder-item' + (r.fired ? ' fired' : '');
      el.innerHTML = `
        <div class="reminder-icon ${r.fired?'fired-icon':''}">${r.fired?'✅':'🔔'}</div>
        <div class="reminder-content">
          <div class="reminder-title">${esc(r.title)}</div>
          ${r.note ? `<div class="reminder-note">${esc(r.note)}</div>` : ''}
          <div class="reminder-time ${isPast&&!r.fired?'past':''}">
            📅 ${dateStr} at ${timeStr}${r.fired?' — ✓ Fired':''}
          </div>
        </div>
        <div class="reminder-actions">
          ${!r.fired ? `<button class="btn btn-secondary" onclick="app.reminders.snooze(${r.id})">+10 min</button>` : ''}
          <button class="btn btn-ghost" onclick="app.reminders.dismiss(${r.id})">✕</button>
        </div>`;
      list.appendChild(el);
    });
  }

  _save() { Store.set('reminders', this.reminders); }
}

// ── QUIZ MAKER ───────────────────────────────────
class QuizMaker {
  constructor() {
    this.sets          = Store.get('quiz_sets', []);
    this.editingQuiz   = null;
    this.takingQuiz    = null;
    this.qIndex        = 0;
    this.answers       = {};
    this._blockCounter = 0;
    this._init();
  }

  _init() {
    document.getElementById('quiz-create-btn') .addEventListener('click',  () => this.openEditor());
    document.getElementById('add-question-btn').addEventListener('click',  () => this.addBlock());
    document.getElementById('quiz-save-btn')   .addEventListener('click',  () => this.saveQuiz());
    document.getElementById('quiz-cancel-btn') .addEventListener('click',  () => this._showView('list'));
    document.getElementById('quiz-next-btn')   .addEventListener('click',  () => this.next());
    document.getElementById('quiz-back-btn')   .addEventListener('click',  () => this.prev());
    document.getElementById('results-done-btn') .addEventListener('click', () => { this._showView('list'); this.renderList(); });
    document.getElementById('results-retake-btn').addEventListener('click',() => this.startQuiz(this.takingQuiz.id));
    this.renderList();
  }

  openEditor(quiz = null) {
    this.editingQuiz   = quiz;
    this._blockCounter = 0;
    document.getElementById('quiz-title-input').value = quiz ? quiz.title : '';
    document.getElementById('quiz-questions-list').innerHTML = '';

    if (quiz) {
      quiz.questions.forEach(q => {
        this.addBlock();
        const blocks = document.querySelectorAll('.quiz-question-block');
        const b = blocks[blocks.length - 1];
        b.querySelector('.question-text-input').value = q.text;
        b.querySelectorAll('.option-text').forEach((inp, i) => { if (q.options[i]) inp.value = q.options[i]; });
        const radios = b.querySelectorAll('.correct-radio');
        if (radios[q.correct]) radios[q.correct].checked = true;
      });
    }
    this._showView('editor');
    this._updateCounter();
  }

  addBlock() {
    const idx = this._blockCounter++;
    const uid = `q${Date.now()}_${idx}`;
    const el  = document.createElement('div');
    el.className = 'quiz-question-block';
    el.innerHTML = `
      <div class="question-block-header">
        <span class="question-block-number">Question ${document.querySelectorAll('.quiz-question-block').length + 1}</span>
        <button class="delete-question-btn" onclick="app.quiz._removeBlock(this)">🗑 Remove</button>
      </div>
      <input type="text" class="question-text-input" placeholder="Type your question here...">
      <div class="options-grid">
        ${['A','B','C','D'].map((L,i) => `
          <div class="option-row">
            <input type="radio" name="correct_${uid}" class="correct-radio" value="${i}" title="Mark as correct answer">
            <span class="option-label">${L}</span>
            <input type="text" class="option-text" placeholder="Option ${L}">
          </div>`).join('')}
      </div>`;
    document.getElementById('quiz-questions-list').appendChild(el);
    this._updateCounter();
    el.scrollIntoView({ behavior:'smooth', block:'end' });
  }

  _removeBlock(btn) {
    btn.closest('.quiz-question-block').remove();
    document.querySelectorAll('.quiz-question-block').forEach((b, i) => {
      b.querySelector('.question-block-number').textContent = `Question ${i+1}`;
    });
    this._updateCounter();
  }

  _updateCounter() {
    const n   = document.querySelectorAll('.quiz-question-block').length;
    const el  = document.getElementById('question-count');
    const ctr = document.getElementById('question-counter');
    el.textContent = n;
    ctr.classList.toggle('met', n >= 10);
    document.getElementById('quiz-save-btn').disabled = n < 10;
  }

  _collectQuestions() {
    const blocks = document.querySelectorAll('.quiz-question-block');
    const qs = []; let valid = true;
    blocks.forEach(b => {
      const text   = b.querySelector('.question-text-input').value.trim();
      const opts   = Array.from(b.querySelectorAll('.option-text')).map(i => i.value.trim());
      const radio  = b.querySelector('.correct-radio:checked');
      if (!text || opts.some(o => !o) || !radio) valid = false;
      qs.push({ text, options: opts, correct: radio ? parseInt(radio.value) : 0 });
    });
    return { questions:qs, valid };
  }

  saveQuiz() {
    const title = document.getElementById('quiz-title-input').value.trim();
    if (!title) { document.getElementById('quiz-title-input').focus(); return; }
    const { questions, valid } = this._collectQuestions();
    if (!valid) { alert('Please fill in all questions, all 4 options, and select the correct answer for each question.'); return; }

    if (this.editingQuiz) {
      const idx = this.sets.findIndex(s => s.id === this.editingQuiz.id);
      if (idx > -1) this.sets[idx] = { ...this.editingQuiz, title, questions };
    } else {
      this.sets.push({ id: Date.now(), title, questions, bestScore: null });
    }
    this._save(); this._showView('list'); this.renderList();
  }

  deleteQuiz(id) {
    if (!confirm('Delete this quiz permanently?')) return;
    this.sets = this.sets.filter(s => s.id !== id);
    this._save(); this.renderList();
  }

  startQuiz(id, shuffle=false) {
    const quiz = this.sets.find(s => s.id === id);
    if (!quiz) return;
    this.takingQuiz = { ...quiz, questions: shuffle ? [...quiz.questions].sort(()=>Math.random()-.5) : [...quiz.questions] };
    this.qIndex     = 0;
    this.answers    = {};
    document.getElementById('quiz-name-label').textContent = quiz.title;
    this._showView('taking');
    this._renderQ();
  }

  _renderQ() {
    const q   = this.takingQuiz.questions[this.qIndex];
    const tot = this.takingQuiz.questions.length;
    document.getElementById('quiz-question-number').textContent = `Question ${this.qIndex+1} of ${tot}`;
    document.getElementById('quiz-progress-fill') .style.width  = `${(this.qIndex/tot)*100}%`;
    document.getElementById('quiz-question-text') .textContent  = q.text;

    const optsEl = document.getElementById('quiz-options');
    optsEl.innerHTML = '';
    ['A','B','C','D'].forEach((L,i) => {
      const div = document.createElement('div');
      div.className = 'quiz-option' + (this.answers[this.qIndex]===i?' selected':'');
      div.innerHTML = `<div class="option-letter">${L}</div><span>${esc(q.options[i])}</span>`;
      div.addEventListener('click', () => this._selectAnswer(i));
      optsEl.appendChild(div);
    });

    document.getElementById('quiz-next-btn').disabled = this.answers[this.qIndex] === undefined;
    document.getElementById('quiz-next-btn').textContent = this.qIndex===tot-1 ? 'Submit ✓' : 'Next →';
    document.getElementById('quiz-back-btn').disabled = this.qIndex === 0;
  }

  _selectAnswer(i) {
    this.answers[this.qIndex] = i;
    document.querySelectorAll('.quiz-option').forEach((el,j) => el.classList.toggle('selected', j===i));
    document.getElementById('quiz-next-btn').disabled = false;
  }

  next() {
    const tot = this.takingQuiz.questions.length;
    if (this.qIndex === tot - 1) { this._showResults(); }
    else { this.qIndex++; this._renderQ(); }
  }

  prev() { if (this.qIndex > 0) { this.qIndex--; this._renderQ(); } }

  _showResults() {
    const qs   = this.takingQuiz.questions;
    const tot  = qs.length;
    let correct = 0;
    qs.forEach((q,i) => { if (this.answers[i] === q.correct) correct++; });
    const pct = Math.round(correct/tot*100);

    document.getElementById('results-score')  .textContent = `${correct}/${tot}`;
    document.getElementById('results-percent').textContent = `${pct}%`;

    // Animate ring  r=70  C≈439.82
    const ring  = document.getElementById('results-ring');
    const color = pct>=70 ? '#22c55e' : pct>=40 ? '#f59e0b' : '#ef4444';
    ring.style.stroke             = color;
    ring.style.strokeDashoffset   = '439.82';
    ring.style.transition         = 'none';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ring.style.transition     = 'stroke-dashoffset 1.1s cubic-bezier(.4,0,.2,1)';
        ring.style.strokeDashoffset = String(439.82 * (1 - correct/tot));
      });
    });

    const badge = document.getElementById('results-badge');
    if      (pct>=90) { badge.textContent='🏆 Excellent!';    badge.style.color='#ffd700'; }
    else if (pct>=70) { badge.textContent='🎯 Good Job!';     badge.style.color='#22c55e'; }
    else if (pct>=50) { badge.textContent='📚 Keep Studying'; badge.style.color='#f59e0b'; }
    else              { badge.textContent='💪 Keep Practising!'; badge.style.color='#ef4444'; }

    // Wrong-answer review
    const reviewEl = document.getElementById('results-review');
    const wrong    = qs.filter((_,i) => this.answers[i] !== qs[i].correct);

    if (!wrong.length) {
      reviewEl.innerHTML = `<p style="text-align:center;color:var(--success);font-weight:600;margin:1rem 0">🎉 Perfect! All answers correct!</p>`;
    } else {
      reviewEl.innerHTML = `<h3 style="font-family:var(--font-heading);margin-bottom:1rem;color:var(--text-secondary)">Review Wrong Answers (${wrong.length})</h3>` +
        qs.map((q,i) => {
          if (this.answers[i] === q.correct) return '';
          const yours = this.answers[i] !== undefined ? esc(q.options[this.answers[i]]) : 'Skipped';
          return `<div class="review-item">
            <div class="review-item-q">Q: ${esc(q.text)}</div>
            <div class="review-item-your">✗ Your answer: ${yours}</div>
            <div class="review-item-correct">✓ Correct: ${esc(q.options[q.correct])}</div>
          </div>`;
        }).join('');
    }

    // Update best score
    const set = this.sets.find(s => s.id === this.takingQuiz.id);
    if (set && (set.bestScore === null || pct > set.bestScore)) { set.bestScore = pct; this._save(); }

    this._showView('results');
  }

  renderList() {
    const grid  = document.getElementById('quiz-sets-grid');
    const empty = document.getElementById('quiz-empty');
    grid.querySelectorAll('.quiz-set-card').forEach(el => el.remove());
    empty.style.display = this.sets.length ? 'none' : 'block';

    this.sets.forEach(q => {
      const card = document.createElement('div');
      card.className = 'quiz-set-card';
      card.innerHTML = `
        <div class="quiz-card-icon">🧠</div>
        <div class="quiz-card-title">${esc(q.title)}</div>
        <div class="quiz-card-count">${q.questions.length} questions${q.bestScore!==null?` · Best: ${q.bestScore}%`:''}</div>
        <div class="quiz-card-actions">
          <button class="btn btn-primary"   onclick="app.quiz.startQuiz(${q.id})">▶ Take</button>
          <button class="btn btn-secondary" onclick="app.quiz.startQuiz(${q.id},true)">🔀 Shuffle</button>
          <button class="btn btn-ghost"     onclick="app.quiz.openEditor(app.quiz.sets.find(s=>s.id===${q.id}))">✏️</button>
          <button class="btn btn-ghost" style="color:var(--danger)" onclick="app.quiz.deleteQuiz(${q.id})">🗑</button>
        </div>`;
      grid.appendChild(card);
    });
  }

  _showView(v) {
    ['list','editor','taking','results'].forEach(n => {
      document.getElementById(`quiz-${n}-view`).style.display = n===v ? '' : 'none';
    });
    if (v==='list') this.renderList();
  }

  _save() { Store.set('quiz_sets', this.sets); }
}

// ── FLASHCARD MANAGER ────────────────────────────
class FlashcardManager {
  constructor() {
    this.decks         = Store.get('fc_decks', []);
    this.activeDeck    = null;
    this.studyQueue    = [];
    this.studyIdx      = 0;
    this.masteredCount = 0;
    this.reviewCount   = 0;
    this.isFlipped     = false;
    this._init();
  }

  _init() {
    document.getElementById('deck-create-btn')  .addEventListener('click', () => this.openDeckModal());
    document.getElementById('deck-save-btn')    .addEventListener('click', () => this.saveDeck());
    document.getElementById('deck-cancel-btn')  .addEventListener('click', () => this.closeDeckModal());
    document.getElementById('deck-modal-close') .addEventListener('click', () => this.closeDeckModal());
    document.getElementById('card-save-btn')    .addEventListener('click', () => this.saveCard());
    document.getElementById('card-cancel-btn')  .addEventListener('click', () => this.closeCardModal());
    document.getElementById('card-modal-close') .addEventListener('click', () => this.closeCardModal());
    document.getElementById('study-back-btn')   .addEventListener('click', () => this.exitStudy());
    document.getElementById('got-it-btn')       .addEventListener('click', () => this.gotIt());
    document.getElementById('needs-review-btn') .addEventListener('click', () => this.needsReview());
    document.getElementById('flashcard')        .addEventListener('click', () => this.flipCard());
    this.renderDecks();
  }

  openDeckModal() {
    document.getElementById('deck-modal').classList.add('open');
    setTimeout(() => document.getElementById('deck-name').focus(), 50);
  }

  closeDeckModal() {
    document.getElementById('deck-modal').classList.remove('open');
    document.getElementById('deck-name')   .value = '';
    document.getElementById('deck-subject').value = '';
  }

  saveDeck() {
    const name = document.getElementById('deck-name').value.trim();
    if (!name) { document.getElementById('deck-name').focus(); return; }
    const subject = document.getElementById('deck-subject').value.trim();
    this.decks.push({ id:Date.now(), name, subject, cards:[], createdAt:new Date().toISOString() });
    this._save(); this.renderDecks(); this.closeDeckModal();
  }

  deleteDeck(id) {
    if (!confirm('Delete this deck and all its cards?')) return;
    this.decks = this.decks.filter(d => d.id!==id);
    this._save(); this.renderDecks();
  }

  openCardModal(deckId) {
    this.activeDeck = this.decks.find(d => d.id===deckId);
    document.getElementById('card-modal').classList.add('open');
    setTimeout(() => document.getElementById('card-front').focus(), 50);
  }

  closeCardModal() {
    document.getElementById('card-modal').classList.remove('open');
    document.getElementById('card-front').value = '';
    document.getElementById('card-back') .value = '';
  }

  saveCard() {
    const front = document.getElementById('card-front').value.trim();
    const back  = document.getElementById('card-back') .value.trim();
    if (!front || !back) { alert('Please fill in both sides of the card.'); return; }
    if (!this.activeDeck) return;
    this.activeDeck.cards.push({ id:Date.now(), front, back, mastered:false });
    this._save(); this.renderDecks(); this.closeCardModal();
  }

  startStudy(deckId) {
    const deck = this.decks.find(d => d.id===deckId);
    if (!deck) return;
    if (!deck.cards.length) { alert('This deck has no cards yet. Add some cards first!'); return; }
    this.activeDeck    = deck;
    this.studyQueue    = [...deck.cards].sort(() => Math.random()-.5);
    this.studyIdx      = 0;
    this.masteredCount = deck.cards.filter(c => c.mastered).length;
    this.reviewCount   = 0;
    this.isFlipped     = false;
    document.getElementById('deck-list-view')      .style.display = 'none';
    document.getElementById('flashcard-study-view').style.display = '';
    document.getElementById('deck-create-btn')     .style.display = 'none';
    this._renderCard();
  }

  exitStudy() {
    document.getElementById('deck-list-view')      .style.display = '';
    document.getElementById('flashcard-study-view').style.display = 'none';
    document.getElementById('deck-create-btn')     .style.display = '';
    this.renderDecks();
  }

  _renderCard() {
    if (this.studyIdx >= this.studyQueue.length) { this._studyComplete(); return; }
    const card = this.studyQueue[this.studyIdx];
    const tot  = this.studyQueue.length;
    document.getElementById('card-front-content').textContent = card.front;
    document.getElementById('card-back-content') .textContent = card.back;
    document.getElementById('study-card-count')  .textContent = `Card ${this.studyIdx+1} of ${tot}`;
    document.getElementById('study-progress-fill').style.width = `${(this.studyIdx/tot)*100}%`;
    document.getElementById('mastered-count') .textContent = this.masteredCount;
    document.getElementById('review-count')   .textContent = this.reviewCount;
    document.getElementById('remaining-count').textContent = tot - this.studyIdx;

    this.isFlipped = false;
    document.getElementById('flashcard-inner')  .classList.remove('flipped');
    document.getElementById('flashcard-actions').style.display = 'none';
  }

  flipCard() {
    this.isFlipped = !this.isFlipped;
    document.getElementById('flashcard-inner')  .classList.toggle('flipped', this.isFlipped);
    document.getElementById('flashcard-actions').style.display = this.isFlipped ? 'flex' : 'none';
  }

  gotIt() {
    const card     = this.studyQueue[this.studyIdx];
    const deckCard = this.activeDeck.cards.find(c => c.id===card.id);
    if (deckCard && !deckCard.mastered) { deckCard.mastered = true; this.masteredCount++; }
    this._save(); this.studyIdx++; this._renderCard();
  }

  needsReview() {
    const card     = this.studyQueue[this.studyIdx];
    const deckCard = this.activeDeck.cards.find(c => c.id===card.id);
    if (deckCard && deckCard.mastered) { deckCard.mastered = false; this.masteredCount = Math.max(0,this.masteredCount-1); }
    this.reviewCount++;
    this.studyQueue.push(this.studyQueue.splice(this.studyIdx, 1)[0]);
    this._save(); this._renderCard();
  }

  _studyComplete() {
    document.getElementById('card-front-content') .textContent = '🎉 Session Complete!';
    document.getElementById('card-back-content')  .textContent = `You mastered ${this.masteredCount} / ${this.activeDeck.cards.length} cards!`;
    document.getElementById('study-card-count')   .textContent = 'Session Complete';
    document.getElementById('flashcard-actions')  .style.display = 'none';
    document.getElementById('flashcard-inner')    .classList.remove('flipped');
    document.getElementById('study-progress-fill').style.width = '100%';
    this._save();
  }

  renderDecks() {
    const grid  = document.getElementById('decks-grid');
    const empty = document.getElementById('decks-empty');
    grid.querySelectorAll('.deck-card').forEach(el => el.remove());
    empty.style.display = this.decks.length ? 'none' : 'block';

    this.decks.forEach(d => {
      const tot      = d.cards.length;
      const mastered = d.cards.filter(c => c.mastered).length;
      const pct      = tot ? Math.round(mastered/tot*100) : 0;
      const card     = document.createElement('div');
      card.className = 'deck-card';
      card.innerHTML = `
        <div class="deck-card-icon">🃏</div>
        <div class="deck-card-title">${esc(d.name)}</div>
        ${d.subject?`<div class="deck-card-subject">${esc(d.subject)}</div>`:''}
        <div class="deck-card-count">${tot} cards · ${mastered} mastered (${pct}%)</div>
        <div class="deck-progress-small"><div class="deck-progress-small-fill" style="width:${pct}%"></div></div>
        <div class="deck-card-actions">
          <button class="btn btn-primary"   onclick="app.flashcards.startStudy(${d.id})">📖 Study</button>
          <button class="btn btn-secondary" onclick="app.flashcards.openCardModal(${d.id})">+ Card</button>
          <button class="btn btn-ghost" style="color:var(--danger)" onclick="app.flashcards.deleteDeck(${d.id})">🗑</button>
        </div>`;
      grid.appendChild(card);
    });
  }

  _save() { Store.set('fc_decks', this.decks); }
}

// ── STREAK TRACKER ───────────────────────────────
class StreakTracker {
  constructor() {
    this.data = Store.get('streak', { streak:0, lastDate:null });
    this.render();
  }

  record() {
    const today = new Date().toDateString();
    if (this.data.lastDate === today) return;
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate()-1);
    this.data.streak = this.data.lastDate === yesterday.toDateString() ? this.data.streak + 1 : 1;
    this.data.lastDate = today;
    Store.set('streak', this.data);
    this.render();
  }

  render() {
    document.getElementById('streak-count').textContent = `${this.data.streak} day${this.data.streak!==1?'s':''}`;
  }
}

// ── APP CONTROLLER ───────────────────────────────
class App {
  constructor() {
    this.streak     = new StreakTracker();
    this.todo       = new TodoManager();
    this.pomodoro   = new PomodoroTimer();
    this.reminders  = new ReminderManager();
    this.quiz       = new QuizMaker();
    this.flashcards = new FlashcardManager();
    this._initNav();
  }

  _initNav() {
    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.module').forEach(m => m.classList.remove('active'));
        document.getElementById(`module-${btn.dataset.module}`).classList.add('active');
        this.streak.record();
      });
    });

    // Close modals on backdrop click
    document.querySelectorAll('.modal-overlay').forEach(ov =>
      ov.addEventListener('click', e => { if (e.target===ov) ov.classList.remove('open'); })
    );

    // ESC closes modals
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') document.querySelectorAll('.modal-overlay.open').forEach(o => o.classList.remove('open'));
    });
  }
}

// ── BOOT ─────────────────────────────────────────
const app = new App();
