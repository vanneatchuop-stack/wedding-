/**
 * The guests' web invitation (ធៀបការ) at /i (for everyone) and /i/CODE (one guest's own invitation).
 * The page itself is public/invite.html; here it gets a title and link preview for this wedding, so a
 * link shared on Telegram or Messenger shows the couple's names and the guest's name.
 */
import { formatDate } from './util.js';

export const INVITE_PATH = /^\/i(?:\/([A-Za-z0-9]{1,32}))?\/?$/;

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** info: what GET /api/invite[/CODE] returns. */
export function renderInvitePage(html, info) {
  const title = ['សិរីមង្គលអាពាហ៍ពិពាហ៍', info.coupleNames].filter(Boolean).join(' ');
  const description = [
    `សូមគោរពអញ្ជើញ ${info.guest?.name || 'ភ្ញៀវកិត្តិយស'}`,
    info.weddingDate ? formatDate(info.weddingDate) : '',
    info.venueName,
  ]
    .filter(Boolean)
    .join(' · ');
  const meta = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<meta property="og:title" content="${escapeHtml(title)}">`,
    `<meta property="og:description" content="${escapeHtml(description)}">`,
  ].join('\n  ');
  // A function replacement, so "$&" or "$1" in a name is never treated as a pattern.
  return html.replace(
    /<!-- invite-meta -->[\s\S]*?<!-- \/invite-meta -->/,
    () => `<!-- invite-meta -->\n  ${meta}\n  <!-- /invite-meta -->`,
  );
}
