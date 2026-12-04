(() => {
  const storageKey = 'hrtrack_checkup_plan_v1';
  const panel = document.getElementById('checkup-plan');
  const rows = document.getElementById('checkup-plan-items');
  const input = document.getElementById('checkup-plan-file');
  const status = document.getElementById('checkup-plan-status');
  const periods = { once: '受診・経過観察', daily: '毎日', weekly: '週1回' };

  if (!panel || !rows || !input || !status) return;

  const brainTraining = {
    "id": "brain-training",
    "period": "daily",
    "title": "脳トレ10分：学んだことを思い出す",
    "note": "資格の過去問や読書などに10分。最後に資料を閉じ、覚えていることを1つ、自分の言葉で説明するかメモする。"
  };

  function planItems(value) {
    const items = value?.items ?? [];
    return items.some(item => item.id === brainTraining.id) ? items : [...items, brainTraining];
  }

  function parsePlan(value) {
    if (value?.version !== 1 || !Array.isArray(value.items) || !value.items.length || value.items.length > 30) {
      throw new Error('健診後のルーティーン用の計画ファイルを選んでください。');
    }
    const ids = new Set();
    const items = value.items.map(item => {
      if (!item || typeof item.id !== 'string' || !/^[a-z0-9_-]{1,48}$/.test(item.id) ||
          ids.has(item.id) || !Object.hasOwn(periods, item.period) ||
          typeof item.title !== 'string' || !item.title.trim() || item.title.length > 100 ||
          typeof item.note !== 'string' || item.note.length > 500) {
        throw new Error('計画ファイルの項目を確認してください。');
      }
      ids.add(item.id);
      return { id: item.id, period: item.period, title: item.title, note: item.note };
    });
    return { version: 1, items };
  }

  function periodKey(period, now = new Date()) {
    if (period === 'once') return 'once';
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    if (period === 'weekly') date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-');
  }

  let plan;
  let checks = {};
  try {
    const cached = JSON.parse(localStorage.getItem(storageKey));
    if (cached) {
      plan = parsePlan(cached.plan);
      checks = cached.checks ?? {};
    }
  } catch {
    status.textContent = '保存済みの計画を読み込めませんでした。';
  }

  function render() {
    rows.replaceChildren();
    if (!plan) {
      rows.textContent = '計画ファイルを読み込むと、受診予定と日々の項目をチェックできます。';
      return;
    }
    for (const [period, heading] of Object.entries(periods)) {
      const items = planItems(plan).filter(item => item.period === period);
      if (!items.length) continue;
      const group = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = heading;
      group.append(legend);
      for (const item of items) {
        const line = document.createElement('div');
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        const key = periodKey(period);
        checkbox.type = 'checkbox';
        checkbox.checked = checks[item.id] === key;
        checkbox.addEventListener('change', () => {
          const next = { ...checks, [item.id]: checkbox.checked ? periodKey(period) : null };
          try {
            localStorage.setItem(storageKey, JSON.stringify({ plan, checks: next }));
            checks = next;
          } catch {
            status.textContent = 'チェック状況を保存できませんでした。';
          }
          render();
        });
        label.append(checkbox, ' ', item.title);
        line.append(label);
        if (item.note) {
          const note = document.createElement('p');
          note.className = 'quick-note';
          note.textContent = item.note;
          line.append(note);
        }
        group.append(line);
      }
      rows.append(group);
    }
  }

  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      if (file.size > 65536) throw new Error('64 KB 以下の計画ファイルを選んでください。');
      const next = parsePlan(JSON.parse(await file.text()));
      const previousItems = planItems(plan);
      const nextChecks = Object.fromEntries(planItems(next)
        .filter(item => previousItems.some(previous => previous.id === item.id && previous.period === item.period))
        .map(item => [item.id, checks[item.id] ?? null]));
      localStorage.setItem(storageKey, JSON.stringify({ plan: next, checks: nextChecks }));
      plan = next;
      checks = nextChecks;
      status.textContent = '計画を保存しました。';
      render();
    } catch (error) {
      status.textContent = error instanceof SyntaxError ? 'JSON 形式の計画ファイルを選んでください。' : '計画を読み込めませんでした。形式とブラウザの保存設定を確認してください。';
    } finally {
      input.value = '';
    }
  });

  panel.open = Boolean(plan);
  panel.addEventListener('toggle', () => { if (panel.open) render(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  render();
})();
