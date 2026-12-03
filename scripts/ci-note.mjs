// A check's failure (or a build's warning) as a GitHub Actions annotation, as well as its line in the
// log: a run's annotations can be read without signing in (the REST API's
// check-run annotations), its log can't. Outside GitHub Actions it does nothing.

// the workflow command's escapes (docs.github.com, "Workflow commands")
const data = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
const property = (s) => data(s).replace(/:/g, '%3A').replace(/,/g, '%2C')

/** a warning, as an annotation the same way: `title`, what it is about; `text`, what it says */
export function ciWarning(title, text) {
  if (process.env.GITHUB_ACTIONS !== 'true') return
  console.log(`::warning title=${property(title)}::${data(text)}`)
}

/** `title`: what failed (a file, a check); `text`: why, any number of lines */
export function ciError(title, text) {
  if (process.env.GITHUB_ACTIONS !== 'true') return
  console.log(`::error title=${property(title)}::${data(text)}`)
}
