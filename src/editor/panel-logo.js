// The logo on the editor panel's loading pages (docs/logo.md): lysark-dots.svg,
// the dashed line marching, as a data: address. Plain JavaScript, like
// panel-page.js, which shows it; a test checks that this is the file's text.

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="4 4 92 92" role="img" aria-label="Lysark logo, loading"><title>Lysark logo, loading</title><style>.lf-d{animation:lf-m 1.1s linear infinite}@keyframes lf-m{to{stroke-dashoffset:-11.333}}@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style><path d="M16 10H63a6 6 0 0 1 6 6V70a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V16a6 6 0 0 1 6-6Z" fill="#FEB6BF"/><path d="M37 24H84a6 6 0 0 1 6 6V84a6 6 0 0 1-6 6H37a6 6 0 0 1-6-6V30a6 6 0 0 1 6-6Z" fill="#C2E7FF"/><path class="lf-d" d="M66 64V24" fill="none" stroke="#C81E33" stroke-width="6" stroke-dasharray="6 5.333"/><path d="M31 30a6 6 0 0 1 6-6H43V76H31Z" fill="#045CA0"/><path d="M31 64H69V70a6 6 0 0 1-6 6H31Z" fill="#C81E33"/><rect x="31" y="64" width="12" height="12" fill="#3B1F5C"/></svg>`

/** the loading logo as an image address the panel's pages may show (img-src data:) */
export const LOADING_LOGO = `data:image/svg+xml,${encodeURIComponent(SVG)}`
