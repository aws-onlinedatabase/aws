/** Marks what is being scrolled, and the page while the cursor is near its right edge. The slim scroll bars in style.css show by these marks. */
export function scrollMarks() {
  const ends = new WeakMap<Element, number>(), page = document.documentElement;
  document.addEventListener('scroll', (e) => {
    const el = e.target instanceof Element ? e.target : page;
    el.setAttribute('data-sc', ''); clearTimeout(ends.get(el)); ends.set(el, window.setTimeout(() => el.removeAttribute('data-sc'), 900));
  }, { capture: true, passive: true });
  document.addEventListener('mousemove', (e) => { page.toggleAttribute('data-edge', innerWidth - e.clientX < 32); }, { passive: true });
  page.addEventListener('mouseleave', (e) => { if (e.clientX > innerWidth || e.clientX < innerWidth - 32) page.removeAttribute('data-edge'); });
}
