/**
 * Runs inside the page and lists what a reader would see as broken: text cut by its box or leaving it, a control pushed
 * off screen, a lone item dropped to the next line, small touch targets, and a die that can be typed in two places.
 * Shared by `npm run shots` and e2e/layout.spec.ts. Self-contained: Playwright serialises the function.
 */
export function inspectLayout({ touch }) {
  const width = document.documentElement.clientWidth;
  const problems = { '가로 넘침': [], '글자 잘림': [], '칸 밖 글자': [], '화면 밖': [], '혼자 떨어진 항목': [], '작은 터치 대상': [], '주사위 입력 중복': [], '작은 글자': [], '겹친 버튼': [], '칸 밖 버튼': [] };
  const add = (kind, text) => { if (!problems[kind].includes(text)) problems[kind].push(text); };
  const name = (el) => {
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return `${el.tagName.toLowerCase()}${classes ? `.${classes}` : ''}`;
  };
  const shown = (el) => {
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && Number(style.opacity) > 0;
  };
  const skipped = (el) => el.closest('.sr-only, .skip, [hidden], svg, [data-roll-channel]');
  const scrolls = (el) => {
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      if (['auto', 'scroll'].includes(getComputedStyle(node).overflowX)) return true;
    }
    return false;
  };
  const over = document.documentElement.scrollWidth - width;
  if (over > 0) add('가로 넘침', `${over}px`);

  for (const el of document.querySelectorAll('body *')) {
    if (skipped(el) || !shown(el)) continue;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const texts = [...el.childNodes].filter((node) => node.nodeType === 3 && node.textContent.trim());
    const text = texts.map((node) => node.textContent.trim()).join(' ').slice(0, 40);
    if (text) {
      if (el.scrollWidth > el.clientWidth + 1 && ['hidden', 'clip'].includes(style.overflowX) && el.clientWidth) {
        add('글자 잘림', `${name(el)} "${text}"`);
      }
      if (parseFloat(style.fontSize) < 12) add('작은 글자', `${name(el)} ${style.fontSize} "${text}"`);
      const range = document.createRange();
      range.selectNodeContents(texts[0]);
      const line = range.getBoundingClientRect();
      if (line.width && !scrolls(el)) {
        if (line.right > width + 1 || line.left < -1) add('화면 밖', `${name(el)} "${text}"`);
        let frame = el;
        while (frame && frame !== document.body) {
          const edge = getComputedStyle(frame);
          if (parseFloat(edge.borderLeftWidth) + parseFloat(edge.borderRightWidth) > 0) break;
          frame = frame.parentElement;
        }
        if (frame && frame !== document.body) {
          const edge = frame.getBoundingClientRect();
          if (line.right > edge.right + 1.5 || line.left < edge.left - 1.5) add('칸 밖 글자', `${name(el)} in ${name(frame)} "${text}"`);
        }
      }
    }
    // A row of buttons whose last line holds a single leftover.
    if (style.display === 'flex' && style.flexWrap === 'wrap') {
      const items = [...el.children].filter((child) => shown(child) && !child.closest('.sr-only') && child.matches('button, .btn'));
      if (items.length >= 3 && items.length === [...el.children].filter(shown).length) {
        const rows = new Map();
        for (const item of items) { const top = Math.round(item.getBoundingClientRect().top / 8); rows.set(top, (rows.get(top) ?? 0) + 1); }
        const counts = [...rows.values()];
        if (counts.length > 1 && counts.at(-1) === 1 && Math.max(...counts) > 1) add('혼자 떨어진 항목', `${name(el)} "${items.at(-1).textContent.trim().slice(0, 24)}"`);
      }
    }
    if (touch && el.matches('button, a[href], input, select, summary') && !el.closest('p, li p, .reading, dd, td, figcaption')) {
      const target = el.matches('input[type="checkbox"], input[type="radio"]') ? el.closest('label') ?? el : el;
      const area = target.getBoundingClientRect();
      // A link may answer a larger area than its words (::after laid around it).
      const around = getComputedStyle(target, '::after');
      const tall = around.position === 'absolute' ? Math.max(area.height, parseFloat(around.height) || 0) : area.height;
      const wide = around.position === 'absolute' ? Math.max(area.width, parseFloat(around.width) || 0) : area.width;
      if (tall < 41.5 || wide < 39.5) add('작은 터치 대상', `${name(el)} ${Math.round(box.width)}×${Math.round(box.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}"`);
    }
  }
  // Controls that cover each other, or stick out of the framed box they belong to.
  const controls = [...document.querySelectorAll('button, .btn, input:not([type="checkbox"], [type="radio"]), select, .edge-toggle, .seg')]
    .filter((el) => !skipped(el) && shown(el) && !el.closest('.play-dock, .play-bar, .topbar, header.site, .tabbar'));
  // Bars that stay in place while the page scrolls under them cover controls on purpose.
  const pinned = new Map();
  const floats = (node) => {
    if (!node || node === document.body) return false;
    if (!pinned.has(node)) pinned.set(node, ['absolute', 'fixed', 'sticky'].includes(getComputedStyle(node).position) || floats(node.parentElement));
    return pinned.get(node);
  };
  for (const el of controls) {
    const box = el.getBoundingClientRect();
    if (el.matches('.edge-toggle, .seg') && el.nextElementSibling === null && !el.parentElement) continue;
    for (const other of controls) {
      if (other === el || el.contains(other) || other.contains(el) || !(el.compareDocumentPosition(other) & 4)) continue;
      const next = other.getBoundingClientRect();
      const across = Math.min(box.right, next.right) - Math.max(box.left, next.left);
      const down = Math.min(box.bottom, next.bottom) - Math.max(box.top, next.top);
      if (across > 2 && down > 2 && !floats(el) && !floats(other)) add('겹친 버튼', `${name(el)} "${(el.textContent || '').trim().slice(0, 14)}" × ${name(other)} "${(other.textContent || '').trim().slice(0, 14)}"`);
    }
    if (scrolls(el) || el.closest('.play-popover-body')) continue;
    let frame = el.parentElement;
    while (frame && frame !== document.body) {
      const edge = getComputedStyle(frame);
      if (parseFloat(edge.borderLeftWidth) > 0 && parseFloat(edge.borderRightWidth) > 0) break;
      frame = frame.parentElement;
    }
    if (!frame || frame === document.body) continue;
    const edge = frame.getBoundingClientRect();
    if (box.right > edge.right + 1.5 || box.left < edge.left - 1.5) add('칸 밖 버튼', `${name(el)} "${(el.textContent || '').trim().slice(0, 16)}" in ${name(frame)}`);
  }
  if (document.querySelector('.play-dock')) {
    for (const field of document.querySelectorAll('.play-stage:not([hidden]) input[data-play-roll-field]')) {
      if (!skipped(field) && shown(field) && field.getClientRects().length) add('주사위 입력 중복', field.dataset.playRollLabel ?? '');
    }
  }
  return { height: document.documentElement.scrollHeight, problems };
}
