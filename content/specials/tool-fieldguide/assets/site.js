const filters = document.querySelectorAll('[data-filter]');
const cards = document.querySelectorAll('[data-category]');
const count = document.querySelector('[data-count]');

for (const filter of filters) {
  filter.addEventListener('click', () => {
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(button === filter));
    }
    let visible = 0;
    for (const card of cards) {
      card.hidden = filter.dataset.filter !== '全部' && card.dataset.category !== filter.dataset.filter;
      if (!card.hidden) visible += 1;
    }
    count.textContent = String(visible).padStart(2, '0');
  });
}

for (const button of document.querySelectorAll('[data-copy]')) {
  const original = button.innerHTML;
  let reset;
  button.addEventListener('click', async () => {
    const code = button.closest('.snippet').querySelector('code');
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = '已复制';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(code);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      button.textContent = '已选中，请手动复制';
    }
    clearTimeout(reset);
    reset = setTimeout(() => { button.innerHTML = original; }, 2200);
  });
}
