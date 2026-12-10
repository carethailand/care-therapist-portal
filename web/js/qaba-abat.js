// QABA's ABAT credential requirements: a short summary + link to QABA's own page
// (Portal Q63). Shown on the ABAT course card (Training) and My ABAT hours
// (Supervision). Fixed text only, no database data. Fees left out on purpose
// (they change): QABA's page is the source of truth.
import { icon } from './icons.js';

export const QABA_ABAT_URL = 'https://qababoard.com/pages/aba-technician-credential-requirements/';

// external = an ABAT-only learner from outside CARE (therapists.track 'abat'):
// they also see what the course fee covers and what they arrange themselves.
export function qabaAbatHtml({ external = false } = {}) {
  return `<details class="qaba-req">
    <summary>${icon('award')} What QABA needs for the ABAT credential</summary>
    <ul>
      <li>18 or older, with a high school diploma (or equivalent).</li>
      <li>40 hours of approved ABA coursework, including 3 h ethics and 5 h autism core knowledge. CARE’s ABAT coursework covers this.</li>
      <li>The coursework must be finished within the 5 years before you apply (unless QABA says otherwise). Coursework older than 5 years doesn’t count, so plan to apply in time.</li>
      <li>15 hours of supervised fieldwork, with 1 hour of supervision for every 10 hours.</li>
      <li>One professional recommendation (supervisor, evaluator or administrator).</li>
      <li>A background check.</li>
      <li>QABA’s exam: 125 questions in 2 hours; pass mark 72%.</li>
      <li>Renew every 2 years, with at least 12 CEUs.</li>
    </ul>
    ${external ? `<p class="qaba-note"><b>What your course fee covers:</b> CARE’s 40-hour ABAT coursework and its certificate. It doesn’t include supervised fieldwork or QABA’s exam and fees. To earn the credential, you arrange your own supervision with a supervisor who meets QABA’s rules, then apply to QABA yourself. We’re cheering you on: if anything here is unclear, just ask the CARE team.</p>` : ''}
    <p><a href="${QABA_ABAT_URL}" target="_blank" rel="noopener">Check QABA’s full requirements ${icon('external-link')}</a></p>
    <p class="muted small">QABA can change its rules; its page is always the latest.</p>
  </details>`;
}
