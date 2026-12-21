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

  function toWarekiYearLabel_(year) {
    const y = Number(year);
    if (!Number.isFinite(y)) return '';
    if (y >= 2019) return `令和${y === 2019 ? '元' : (y - 2018)}年`;
    if (y >= 1989) return `平成${y === 1989 ? '元' : (y - 1988)}年`;
    if (y >= 1926) return `昭和${y === 1926 ? '元' : (y - 1925)}年`;
    return `${y}年`;
  }

  function toWarekiDateLabel_(val) {
    const iso = toIsoDate_(val);
    if (!iso) return '';
    const y = Number(iso.slice(0, 4));
    const m = Number(iso.slice(5, 7));
    const d = Number(iso.slice(8, 10));
    const dt = new Date(y, m - 1, d);
    const w = ['日', '月', '火', '水', '木', '金', '土'][dt.getDay()] || '';
    const era = (y === 2019 && m < 5) ? '平成31年' : toWarekiYearLabel_(y);
    return `${era}${m}月${d}日(${w})`;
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
    popupEl.className = 'hidden no-print';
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
    header.className = 'jp-dp-header';

    const prevYearBtn = document.createElement('button');
    prevYearBtn.type = 'button';
    prevYearBtn.className = 'jp-dp-nav-btn';
    prevYearBtn.title = '前年';
    prevYearBtn.textContent = '«';
    prevYearBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewYear -= 1;
      renderPopup_();
    });

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'jp-dp-nav-btn';
    prevBtn.title = '前月';
    prevBtn.textContent = '◀';
    prevBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewMonth -= 1;
      if (activeState.viewMonth < 0) { activeState.viewMonth = 11; activeState.viewYear -= 1; }
      renderPopup_();
    });

    const title = document.createElement('div');
    title.className = 'jp-dp-title';
    const warekiY = (viewYear === 2019 && viewMonth < 4) ? '平成31年' : toWarekiYearLabel_(viewYear);
    title.textContent = `${viewYear}年(${warekiY}) ${viewMonth + 1}月`;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'jp-dp-nav-btn';
    nextBtn.title = '翌月';
    nextBtn.textContent = '▶';
    nextBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewMonth += 1;
      if (activeState.viewMonth > 11) { activeState.viewMonth = 0; activeState.viewYear += 1; }
      renderPopup_();
    });

    const nextYearBtn = document.createElement('button');
    nextYearBtn.type = 'button';
    nextYearBtn.className = 'jp-dp-nav-btn';
    nextYearBtn.title = '翌年';
    nextYearBtn.textContent = '»';
    nextYearBtn.addEventListener('click', () => {
      if (!activeState) return;
      activeState.viewYear += 1;
      renderPopup_();
    });

    header.appendChild(prevYearBtn);
    header.appendChild(prevBtn);
    header.appendChild(title);
    header.appendChild(nextBtn);
    header.appendChild(nextYearBtn);
    pop.appendChild(header);

    const grid = document.createElement('div');
    grid.className = 'jp-dp-grid';

    weekdays.forEach((w, idx) => {
      const cell = document.createElement('div');
      cell.className = 'jp-dp-dow' + (idx === 0 ? ' is-sun' : (idx === 6 ? ' is-sat' : ''));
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
      const clsList = ['jp-dp-day'];
      if (dow === 0) clsList.push('is-sun');
      else if (dow === 6) clsList.push('is-sat');
      if (iso === todayIso) clsList.push('is-today');
      if (iso === selectedIso) clsList.push('is-selected');
      btn.className = clsList.join(' ');
      btn.addEventListener('click', () => commitDateSelection_(iso));
      grid.appendChild(btn);
    }
    pop.appendChild(grid);

    const warekiHint = document.createElement('div');
    warekiHint.className = 'text-[10px] font-bold text-emerald-700 dark:text-emerald-300 text-center pt-1.5';
    warekiHint.textContent = selectedIso ? `和暦: ${toWarekiDateLabel_(selectedIso)}` : `今日: ${toWarekiDateLabel_(todayIso)}`;
    pop.appendChild(warekiHint);

    const footer = document.createElement('div');
    footer.className = 'jp-dp-footer';

    const todayBtn = document.createElement('button');
    todayBtn.type = 'button';
    todayBtn.className = 'jp-dp-today-btn';
    todayBtn.textContent = '📅 今日';
    todayBtn.addEventListener('click', () => commitDateSelection_(todayIso));

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'jp-dp-close-btn';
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
    wrap.className = `jp-datepicker-wrap ${hasFullWidth ? 'jp-dp-full' : ''}`;

    const displayEl = document.createElement('input');
    displayEl.type = 'text';
    displayEl.inputMode = 'numeric';
    displayEl.maxLength = 10;
    displayEl.placeholder = 'yyyy/mm/dd';
    displayEl.autocomplete = 'off';
    displayEl.title = '日付（yyyy/mm/dd）';
    displayEl.className = origClass.replace(/\bhidden\b/g, '') + ' jp-datepicker-input';
    displayEl.value = toJpSlashDate_(initialIso);

    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.tabIndex = -1;
    calBtn.className = 'jp-datepicker-btn';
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
  window.toWarekiYearLabel_ = toWarekiYearLabel_;
  window.toWarekiDateLabel_ = toWarekiDateLabel_;
})();
