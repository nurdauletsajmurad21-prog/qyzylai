// Единый кастомный выпадающий список QYZYL (Liquid Glass).
// Автоматически оборачивает все <select> на странице и при динамических
// перерисовках (MutationObserver), сохраняя оригинальный <select> в DOM
// и полностью синхронизируя value, disabled, список опций и событие change.

const ENHANCED_ATTR = 'qSelectEnhanced';
const CHEVRON_SVG = `<svg class="q-select-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
const CHECK_SVG = `<svg class="q-select-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

const instances = new Set();
let openInstance = null;
let globalBound = false;
let bodyObserver = null;
let uidCounter = 1;

function closeOpenMenu(restoreFocus = false) {
  if (!openInstance) return;
  const inst = openInstance;
  openInstance = null;
  inst.close(restoreFocus);
}

function bindGlobalListeners() {
  if (globalBound || typeof document === 'undefined') return;
  globalBound = true;

  document.addEventListener('pointerdown', (e) => {
    if (!openInstance) return;
    if (openInstance.wrap.contains(e.target) || openInstance.menu.contains(e.target)) return;
    closeOpenMenu(false);
  }, true);

  document.addEventListener('keydown', (e) => {
    if (!openInstance) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeOpenMenu(true);
    }
  });

  window.addEventListener('resize', () => {
    if (openInstance) openInstance.positionMenu();
  }, { passive: true });

  window.addEventListener('scroll', (e) => {
    if (!openInstance) return;
    if (openInstance.menu.contains(e.target)) return;
    openInstance.positionMenu();
  }, { capture: true, passive: true });
}

function pruneDetached() {
  for (const inst of instances) {
    if (!inst.select.isConnected) {
      if (openInstance === inst) openInstance = null;
      inst.destroy();
      instances.delete(inst);
    }
  }
}

function createSelectInstance(select) {
  if (select.dataset[ENHANCED_ATTR] === '1' || select.hasAttribute('data-native-select') || select.multiple) {
    return null;
  }
  select.dataset[ENHANCED_ATTR] = '1';

  const id = `q-select-menu-${uidCounter++}`;
  const wrap = document.createElement('div');
  wrap.className = 'q-select';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'q-select-trigger';
  trigger.setAttribute('role', 'combobox');
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', id);

  const labelEl = document.createElement('span');
  labelEl.className = 'q-select-label';
  trigger.appendChild(labelEl);
  trigger.insertAdjacentHTML('beforeend', CHEVRON_SVG);

  const menu = document.createElement('div');
  menu.id = id;
  menu.className = 'q-select-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;

  // Переносим select внутрь обёртки без потери его позиции в DOM
  const parent = select.parentNode;
  if (!parent) return null;
  parent.insertBefore(wrap, select);
  wrap.appendChild(select);
  wrap.appendChild(trigger);

  select.classList.add('q-select-native');
  select.setAttribute('tabindex', '-1');
  select.setAttribute('aria-hidden', 'true');

  // Привязываем <label for="..."> к кастомной кнопке-триггеру
  if (select.id) {
    const extLabel = document.querySelector(`label[for="${CSS.escape ? CSS.escape(select.id) : select.id}"]`);
    if (extLabel && !extLabel.dataset.qSelectLabelBound) {
      extLabel.dataset.qSelectLabelBound = '1';
      extLabel.addEventListener('click', (e) => {
        if (!trigger.isConnected) return;
        e.preventDefault();
        trigger.focus();
        if (!select.disabled) toggle();
      });
    }
  }

  let isOpen = false;
  let focusedIdx = -1;
  let optionButtons = [];

  const getEnabledIndices = () =>
    Array.from(select.options)
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter(idx => idx >= 0);

  const syncLabel = () => {
    const selOpt = select.options[select.selectedIndex] || select.options[0];
    labelEl.textContent = selOpt ? selOpt.textContent.trim() : '';
    const disabled = Boolean(select.disabled);
    trigger.disabled = disabled;
    trigger.setAttribute('aria-disabled', disabled ? 'true' : 'false');
    wrap.classList.toggle('is-disabled', disabled);
  };

  const renderOptions = () => {
    menu.innerHTML = '';
    optionButtons = [];
    const opts = Array.from(select.options);
    opts.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'q-select-option';
      btn.setAttribute('role', 'option');
      btn.dataset.index = String(idx);
      const selected = idx === select.selectedIndex;
      if (selected) btn.classList.add('is-selected');
      if (opt.disabled) {
        btn.disabled = true;
        btn.classList.add('is-disabled');
      }
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');

      const txt = document.createElement('span');
      txt.className = 'q-select-option-text';
      txt.textContent = opt.textContent.trim();
      btn.appendChild(txt);
      if (selected) btn.insertAdjacentHTML('beforeend', CHECK_SVG);

      btn.addEventListener('pointerenter', () => {
        if (!opt.disabled) setFocused(idx);
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (opt.disabled) return;
        selectIndex(idx);
      });

      menu.appendChild(btn);
      optionButtons.push(btn);
    });
  };

  const setFocused = (idx) => {
    focusedIdx = idx;
    optionButtons.forEach((b, i) => {
      b.classList.toggle('is-focused', i === idx);
    });
    if (optionButtons[idx]) {
      optionButtons[idx].scrollIntoView({ block: 'nearest' });
    }
  };

  const positionMenu = () => {
    if (!isOpen || !trigger.isConnected) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 6;
    const maxH = Math.min(280, window.innerHeight - 24);
    menu.style.minWidth = `${Math.max(rect.width, 160)}px`;
    menu.style.maxWidth = `${Math.max(rect.width, Math.min(360, window.innerWidth - 20))}px`;
    menu.style.maxHeight = `${maxH}px`;

    const menuH = Math.min(menu.scrollHeight || 180, maxH);
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const openUp = spaceBelow < menuH && spaceAbove > spaceBelow;

    const left = Math.max(10, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 160) - 10));
    menu.style.left = `${left}px`;
    if (openUp) {
      menu.style.top = `${Math.max(10, rect.top - menuH - gap)}px`;
      menu.classList.add('is-up');
    } else {
      menu.style.top = `${rect.bottom + gap}px`;
      menu.classList.remove('is-up');
    }
  };

  const open = () => {
    if (select.disabled || isOpen) return;
    if (openInstance && openInstance !== inst) closeOpenMenu(false);

    renderOptions();
    if (!menu.isConnected) document.body.appendChild(menu);
    isOpen = true;
    openInstance = inst;
    menu.hidden = false;
    wrap.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    positionMenu();
    requestAnimationFrame(() => {
      if (isOpen) {
        menu.classList.add('is-visible');
        positionMenu();
      }
    });
    const startIdx = select.selectedIndex >= 0 ? select.selectedIndex : (getEnabledIndices()[0] ?? -1);
    setFocused(startIdx);
  };

  const close = (restoreFocus = false) => {
    if (!isOpen) return;
    isOpen = false;
    wrap.classList.remove('is-open');
    trigger.setAttribute('aria-expanded', 'false');
    menu.classList.remove('is-visible');
    setTimeout(() => {
      if (!isOpen) {
        menu.hidden = true;
        if (menu.parentNode) menu.parentNode.removeChild(menu);
      }
    }, 150);
    if (restoreFocus && trigger.isConnected) trigger.focus();
  };

  const toggle = () => (isOpen ? close(true) : open());

  const selectIndex = (idx) => {
    const prevValue = select.value;
    select.selectedIndex = idx;
    syncLabel();
    closeOpenMenu(true);
    if (select.value !== prevValue) {
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };

  const moveFocus = (delta) => {
    const enabled = getEnabledIndices();
    if (!enabled.length) return;
    const pos = enabled.indexOf(focusedIdx);
    const nextPos = pos === -1 ? (delta > 0 ? 0 : enabled.length - 1) : (pos + delta + enabled.length) % enabled.length;
    setFocused(enabled[nextPos]);
  };

  trigger.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggle();
  });

  trigger.addEventListener('keydown', (e) => {
    if (select.disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) open();
      else moveFocus(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) open();
      else moveFocus(-1);
    } else if (e.key === 'Home' && isOpen) {
      e.preventDefault();
      const en = getEnabledIndices();
      if (en.length) setFocused(en[0]);
    } else if (e.key === 'End' && isOpen) {
      e.preventDefault();
      const en = getEnabledIndices();
      if (en.length) setFocused(en[en.length - 1]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) open();
      else if (focusedIdx >= 0 && !select.options[focusedIdx]?.disabled) selectIndex(focusedIdx);
    } else if (e.key === 'Tab' && isOpen) {
      closeOpenMenu(false);
    }
  });

  // Синхронизация при программном изменении select.value или select.selectedIndex
  const valDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  if (valDesc && valDesc.get && valDesc.set) {
    Object.defineProperty(select, 'value', {
      configurable: true,
      get() { return valDesc.get.call(this); },
      set(v) {
        valDesc.set.call(this, v);
        syncLabel();
        if (isOpen) renderOptions();
      }
    });
  }

  select.addEventListener('change', () => {
    syncLabel();
    if (isOpen) renderOptions();
  });

  // Наблюдатель за изменениями опций, текста (например, при смене языка RU/ҚАЗ/EN) и disabled
  const optObserver = new MutationObserver(() => {
    syncLabel();
    if (isOpen) renderOptions();
  });
  optObserver.observe(select, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['disabled', 'selected', 'label']
  });

  const destroy = () => {
    optObserver.disconnect();
    if (menu.parentNode) menu.parentNode.removeChild(menu);
  };

  const inst = { select, wrap, trigger, menu, open, close, positionMenu, syncLabel, renderOptions, destroy };
  syncLabel();
  instances.add(inst);
  return inst;
}

export function enhanceSelects(root = document) {
  if (typeof document === 'undefined' || !root) return;
  bindGlobalListeners();
  pruneDetached();
  const list = root.matches && root.matches('select')
    ? [root]
    : Array.from(root.querySelectorAll ? root.querySelectorAll('select') : []);
  list.forEach(createSelectInstance);
}

export function refreshCustomSelects() {
  pruneDetached();
  instances.forEach(inst => {
    inst.syncLabel();
    if (openInstance === inst) inst.renderOptions();
  });
}

export function initCustomSelects() {
  if (typeof document === 'undefined') return;
  bindGlobalListeners();
  enhanceSelects(document);
  if (bodyObserver) return;
  bodyObserver = new MutationObserver((mutations) => {
    let foundSelect = false;
    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.tagName === 'SELECT' || (node.querySelector && node.querySelector('select'))) {
          foundSelect = true;
          break;
        }
      }
      if (foundSelect) break;
    }
    if (foundSelect) enhanceSelects(document);
    else pruneDetached();
  });
  bodyObserver.observe(document.body, { childList: true, subtree: true });
}
