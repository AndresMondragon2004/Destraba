export const GITHUB_REPO_URL = 'https://github.com/AndresMondragon2004/destraba';
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues/new/choose`;

export type FeedbackKind = 'general' | 'error_frase' | 'nuevo_pack';

export interface FeedbackUrlParams {
  kind: FeedbackKind;
  cardId?: string;
  packId?: string;
}

const KIND_META: Record<FeedbackKind, { labelEs: string; issueTitle: string; issueBody: string }> = {
  general: {
    labelEs: 'sugerencia',
    issueTitle: '[Sugerencia] ',
    issueBody:
      '### ¿Qué te gustaría sugerir o reportar?\n\n(Describe tu idea, queja o mejora)\n\n### Dispositivo / navegador (opcional)\n- ',
  },
  error_frase: {
    labelEs: 'error_frase',
    issueTitle: '[Error en frase]',
    issueBody:
      '### ¿Qué error viste o escuchaste en esta frase?\n\n(Ej. audio confuso, traducción, respuesta no aceptada o contexto)\n',
  },
  nuevo_pack: {
    labelEs: 'nuevo_pack',
    issueTitle: '[Nuevo tema / idioma] ',
    issueBody:
      '### ¿Qué tema o idioma te gustaría ver en Destraba?\n\n(Ej. francés A2, inglés para medicina, entrevistas de ventas, etc.)\n',
  },
};

function readConfiguredFormUrl(): string {
  const raw = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_FEEDBACK_FORM_URL;
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Build an external feedback URL at $0/mo (zero backend).
 * - If `VITE_FEEDBACK_FORM_URL` (e.g. Tally.so or Google Forms) is configured, appends clean
 *   prefill query params (`tipo`, `tarjeta`, `pack`) so non-technical users need zero accounts.
 * - Otherwise gracefully falls back to a prefilled GitHub Issue URL so the button never breaks.
 */
export function buildFeedbackUrl(
  params: FeedbackUrlParams,
  overrideFormUrl?: string,
): string {
  const formUrl = (overrideFormUrl !== undefined ? overrideFormUrl : readConfiguredFormUrl()).trim();
  const meta = KIND_META[params.kind];

  if (formUrl) {
    try {
      const url = new URL(formUrl);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        url.searchParams.set('tipo', meta.labelEs);
        if (params.cardId) url.searchParams.set('tarjeta', params.cardId);
        if (params.packId) url.searchParams.set('pack', params.packId);
        return url.toString();
      }
    } catch {
      // Invalid URL in env -> fall back safely to GitHub Issues
    }
  }

  const issueUrl = new URL(`${GITHUB_REPO_URL}/issues/new`);
  const cardTag = params.cardId ? ` ${params.cardId}` : '';
  const title =
    params.kind === 'error_frase'
      ? `${meta.issueTitle}${cardTag}: `
      : meta.issueTitle;

  let body = meta.issueBody;
  if (params.cardId || params.packId) {
    const contextLines = [
      '',
      '### Referencia automática',
      params.cardId ? `- Tarjeta: \`${params.cardId}\`` : null,
      params.packId ? `- Pack: \`${params.packId}\`` : null,
    ].filter(Boolean);
    body += contextLines.join('\n');
  }

  issueUrl.searchParams.set('title', title);
  issueUrl.searchParams.set('body', body);
  return issueUrl.toString();
}

export function hasCustomFeedbackForm(overrideFormUrl?: string): boolean {
  const formUrl = (overrideFormUrl !== undefined ? overrideFormUrl : readConfiguredFormUrl()).trim();
  if (!formUrl) return false;
  try {
    const parsed = new URL(formUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
