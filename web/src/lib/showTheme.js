/**
 * Shows a theme: the colours of the page and, around it, the bar of the browser on a phone.
 * @param {string} theme 'light' or 'dark'
 * @param {string} surface The colour token of what lies at the top edge of the page.
 */
export function showTheme(theme, surface) {
  const page = document.documentElement;
  page.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(page).getPropertyValue(surface).trim());
}
