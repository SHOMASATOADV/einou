/**
 * 日本式 Datepicker コンポーネント (yyyy/mm/dd)
 * ブラウザやOSのロケールに依存せず、すべての date 入力を yyyy/mm/dd 形式＆日本語カレンダーで統一する。
 * 元の input 要素の .value は ISO形式 (YYYY-MM-DD) を維持するため、既存ロジック・テストと完全互換。
 */
(function () {
  const nativeValueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  let popupEl = null;
  let activeState = null; // { targetEl, displayEl, viewYear, viewMonth }
  let observerBound = false;

  function toIsoDate_(val) {
    const m = String(val || '').trim().match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})$/);
    if (!m) return '';
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
    return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function toJpSlashDate_(val) {
    const iso = toIsoDate_(val);
    return iso ? iso.replace(/-/g, '/') : '';
  }

  function getNativeValue_(el) {
    return nativeValueDesc && nativeValueDesc.get ? nativeValueDesc.get.call(el) : el.value;
  }

  function setNativeValue_(el, v) {
    if (nativeValueDesc && nativeValueDesc.set) nativeValueDesc.set.call(el, v);
    else el.value = v;
  }

  function ensurePopup_() {
    if (popupEl && document.body.contains(popupEl)) return popupEl;
    popupEl = document.createElement('div');
    popupEl.id = 'jpDatePickerPopup';
    popupEl.className = 'hidden no-print fixed z-[9999] w-72 rounded-2xl border-2 border-emerald-500/50 bg-[var(--card)] text-[var(--foreground)] shadow-2xl p-3 text-xs select-none';
    document.body.appendChild(popupEl);

    document.addEventListener('mousedown', (ev) => {
      if (!popupEl || popupEl.classList.contains('hidden')) return;
      if (popupEl.contains(ev.target)) return;
      if (activeState && (activeState.displayEl === ev.target || activeState.btnEl === ev.target)) return;
      closePopup_();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closePopup_();
    });
    return popupEl;
  }

  function closePopup_() {
    if (popupEl) popupEl.classList.add('hidden');
    activeState = null;
  }

  function commitDateSelection_(isoStr) {
    if (!activeState) return;
    const { targetEl, displayEl } = activeState;
    targetEl.value = isoStr;
    displayEl.value = toJpSlashDate_(isoStr);
    targetEl.dispatchEvent(new Event('change', { bubbles: true }));
    targetEl.dispatchEvent(new Event('input', { bubbles: true }));
    closePopup_();
  }

  function renderPopup_() {
    if (!activeState) return;
    const pop = ensurePopup_();
    const { viewYear, viewMonth, targetEl } = activeState;
    const selectedIso = toIsoDate_(targetEl.value);
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const weekdays = ['日', '月', '火', '水', '木', '金', '土'];

    pop.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'flex items-center justify-between mb-2 pb-2 border-b border-[var(--border)]';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:opacity-80 font-bold';
    prevBtn.textContent = '◀';
    prevBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewMonth -= 1;
      if (activeState.viewMonth < 0) { activeState.viewMonth = 11; activeState.viewYear -= 1; }
      renderPopup_();
    });

    const title = document.createElement('div');
    title.className = 'font-bold text-sm text-[var(--foreground)]';
    title.textContent = `${viewYear}年 ${viewMonth + 1}月`;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:opacity-80 font-bold';
    nextBtn.textContent = '▶';
    nextBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewMonth += 1;
      if (activeState.viewMonth > 11) { activeState.viewMonth = 0; activeState.viewYear += 1; }
      renderPopup_();
    });

    header.appendChild(prevBtn);
    header.appendChild(title);
    header.appendChild(nextBtn);
    pop.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-7 gap-1 text-center';

    weekdays.forEach((w, idx) => {
      const cell = document.createElement('div');
      cell.className = 'py-1 font-bold text-[11px] ' + (idx === 0 ? 'text-red-500' : (idx === 6 ? 'text-sky-600' : 'text-[var(--muted-foreground)]'));
      cell.textContent = w;
      grid.appendChild(cell);
    });

    for (let i = 0; i < firstDay; i++) {
      const empty = document.createElement('div');
      grid.appendChild(empty);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dow = (firstDay + day - 1) % 7;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = String(day);
      btn.dataset.iso = iso;
      if (iso === selectedIso) {
        btn.className = 'py-1.5 rounded-lg bg-emerald-600 text-white font-bold shadow-sm';
      } else if (iso === todayIso) {
        btn.className = 'py-1.5 rounded-lg border-2 border-emerald-500 font-bold hover:bg-emerald-500/15';
      } else {
        const colorCls = dow === 0 ? 'text-red-500' : (dow === 6 ? 'text-sky-600' : 'text-[var(--foreground)]');
        btn.className = `py-1.5 rounded-lg font-semibold hover:bg-[var(--secondary)] ${colorCls}`;
      }
      btn.addEventListener('click', () => commitDateSelection_(iso));
      grid.appendChild(btn);
    }
    pop.appendChild(grid);

    const footer = document.createElement('div');
    footer.className = 'flex items-center justify-between mt-2.5 pt-2 border-t border-[var(--border)]';

    const todayBtn = document.createElement('button');
    todayBtn.type = 'button';
    todayBtn.className = 'px-2.5 py-1 rounded-lg bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25 font-bold';
    todayBtn.textContent = '📅 今日';
    todayBtn.addEventListener('click', () => commitDateSelection_(todayIso));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'px-2.5 py-1 rounded-lg bg-[var(--secondary)] text-[var(--secondary-foreground)] hover:opacity-80 font-bold';
    closeBtn.textContent = '閉じる';
    closeBtn.addEventListener('click', closePopup_);

    footer.appendChild(todayBtn);
    footer.appendChild(closeBtn);
    pop.appendChild(footer);
  }

  function openPopupFor_(targetEl, displayEl, btnEl) {
    const curIso = toIsoDate_(targetEl.value);
    const base = curIso ? new Date(Number(curIso.slice(0, 4)), Number(curIso.slice(5, 7)) - 1, 1) : new Date();
    activeState = {
      targetEl,
      displayEl,
      btnEl,
      viewYear: base.getFullYear(),
      viewMonth: base.getMonth()
    };
    const pop = ensurePopup_();
    renderPopup_();
    pop.classList.remove('hidden');

    const rect = displayEl.getBoundingClientRect();
    const popW = 288;
    const popH = pop.offsetHeight || 290;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popH + 8
      ? rect.bottom + 4
      : Math.max(8, rect.top - popH - 4);
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function enhanceSingleDateInput_(el) {
    if (!el || el.dataset.jpDatepicker === '1') return;
    if (el.getAttribute('type') !== 'date') return;
    el.dataset.jpDatepicker = '1';

    const initialIso = toIsoDate_(getNativeValue_(el));
    const origClass = el.className || '';
    const hasFullWidth = /\bw-full\b/.test(origClass);

    el.type = 'text';
    el.classList.add('hidden');
    if (initialIso) setNativeValue_(el, initialIso);

    const wrap = document.createElement('span');
    wrap.className = `jp-datepicker-wrap inline-flex items-center relative ${hasFullWidth ? 'w-full' : ''}`;

    const displayEl = document.createElement('input');
    displayEl.type = 'text';
    displayEl.inputMode = 'numeric';
    displayEl.maxLength = 10;
    displayEl.placeholder = 'yyyy/mm/dd';
    displayEl.autocomplete = 'off';
    displayEl.title = '日付（yyyy/mm/dd）';
    displayEl.className = origClass.replace(/\bhidden\b/g, '') + ' pr-7 font-mono';
    displayEl.value = toJpSlashDate_(initialIso);

    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.tabIndex = -1;
    calBtn.className = 'absolute right-1.5 text-xs opacity-75 hover:opacity-100 leading-none p-1';
    calBtn.textContent = '📅';
    calBtn.title = '日本式カレンダーを開く';

    if (nativeValueDesc) {
      Object.defineProperty(el, 'value', {
        configurable: true,
        enumerable: true,
        get() {
          return getNativeValue_(el);
        },
        set(v) {
          const iso = toIsoDate_(v) || String(v || '');
          setNativeValue_(el, iso);
          displayEl.value = toJpSlashDate_(iso);
        }
      });
    }

    displayEl.addEventListener('click', () => openPopupFor_(el, displayEl, calBtn));
    calBtn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (activeState && activeState.targetEl === el && popupEl && !popupEl.classList.contains('hidden')) {
        closePopup_();
      } else {
        openPopupFor_(el, displayEl, calBtn);
      }
    });

    displayEl.addEventListener('change', () => {
      const iso = toIsoDate_(displayEl.value);
      if (iso) {
        el.value = iso;
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (!displayEl.value.trim()) {
        el.value = '';
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } else {
        displayEl.value = toJpSlashDate_(el.value);
      }
    });

    el.parentNode.insertBefore(wrap, el.nextSibling);
    wrap.appendChild(displayEl);
    wrap.appendChild(calBtn);
  }

  function initJpDatePickers_(rootEl) {
    const scope = rootEl && rootEl.querySelectorAll ? rootEl : document;
    scope.querySelectorAll('input[type="date"]').forEach(enhanceSingleDateInput_);
    if (!observerBound && typeof MutationObserver !== 'undefined' && document.body) {
      observerBound = true;
      const obs = new MutationObserver((mutations) => {
        mutations.forEach((m) => {
          m.addedNodes.forEach((node) => {
            if (node && node.nodeType === 1) {
              if (node.matches && node.matches('input[type="date"]')) enhanceSingleDateInput_(node);
              else if (node.querySelectorAll) node.querySelectorAll('input[type="date"]').forEach(enhanceSingleDateInput_);
            }
          });
        });
      });
      obs.observe(document.body, { childList: true, subtree: true });
    }
  }

  window.initJpDatePickers_ = initJpDatePickers_;
})();
