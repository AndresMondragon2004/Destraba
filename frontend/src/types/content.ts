export type TrapCategory =
  | 'prepositions_es_en'
  | 'phrasal_verbs'
  | 'connected_speech'
  | 'tenses_auxiliaries'
  | 'false_friends';

export type ConnectedSpeechPhenomenon =
  | 'weak_form'
  | 'linking'
  | 'reduction'
  | 'elision'
  | 'assimilation'
  | 'flap_t'
  | 'contraction';

export type VoiceId =
  | 'af_heart'
  | 'af_bella'
  | 'am_michael'
  | 'am_adam'
  | 'bf_emma'
  | 'bm_george';

export type Accent = 'en-US' | 'en-GB';
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
export type PackAudience = 'tech_remote' | 'general' | 'diagnostic';
export type LearningTrack = 'foundations' | 'everyday' | 'tech_remote';
export type PackTrack = LearningTrack | 'diagnostic';
export type ComfortTier = 'guided' | 'assisted' | 'pro';
export type ChallengeSlug = 'oido' | 'calcos' | 'tech';

export interface ConnectedSpeechFeature {
  written: string;
  spoken_hint: string;
  phenomenon: ConnectedSpeechPhenomenon;
}

export interface GlossaryItem {
  term: string;
  meaning_es: string;
}

export interface CadenceCard {
  id: string;
  cefr: CefrLevel;
  situation_es: string;
  situation_en: string;
  text: string;
  cloze_prompt: string;
  cloze_answer: string;
  accepted_answers: string[];
  distractors?: string[];
  glossary?: GlossaryItem[];
  trap_category: TrapCategory;
  micro_rule_es: string;
  translation_es: string;
  connected_speech: ConnectedSpeechFeature[];
  voice_id: VoiceId;
  accent: Accent;
  audio_normal: string;
  audio_slow: string;
}

export interface CadencePack {
  spec_version: '1.0' | '1.1';
  pack_id: string;
  title: string;
  title_es: string;
  description_es: string;
  audience: PackAudience;
  track?: PackTrack;
  challenge_slug?: string;
  challenge_hook_es?: string;
  cefr_range: [CefrLevel, CefrLevel];
  license: string;
  author: string;
  cards: CadenceCard[];
}

export interface PackManifestEntry {
  pack_id: string;
  title: string;
  title_es: string;
  description_es: string;
  audience: PackAudience;
  track: PackTrack;
  challenge_slug?: string;
  challenge_hook_es?: string;
  cefr_range: [CefrLevel, CefrLevel];
  card_count: number;
  url: string;
  audio_urls: string[];
  audio_bytes: number;
}

export interface PackManifest {
  spec_version: '1.0' | '1.1';
  total_cards: number;
  total_interview_prompts: number;
  total_audio_files: number;
  total_audio_bytes: number;
  packs: PackManifestEntry[];
  interview_prompts: {
    pack_id: 'interview-sim-15';
    count: number;
    url: string;
    audio_urls: string[];
    audio_bytes: number;
  };
}

export type InterviewCategory =
  | 'everyday'
  | 'travel'
  | 'social'
  | 'behavioral'
  | 'technical'
  | 'architecture'
  | 'collaboration'
  | 'leadership';

export interface InterviewPrompt {
  id: string;
  track: 'everyday' | 'tech_remote';
  category: InterviewCategory;
  cefr: CefrLevel;
  question: string;
  question_es: string;
  context_es: string;
  star_bullets_es: [string, string, string];
  connectors: string[];
  sample_opener_en: string;
  recommended_seconds: number;
  voice_id: VoiceId;
  accent: Accent;
  audio_url: string;
}

export interface InterviewPromptsPack {
  spec_version: '1.0' | '1.1';
  pack_id: 'interview-sim-15';
  title: string;
  description_es: string;
  license: string;
  author: string;
  prompts: InterviewPrompt[];
}

export const TRACK_META: Record<
  LearningTrack,
  {
    emoji: string;
    label: string;
    shortLabel: string;
    subtitle: string;
    packIds: string[];
  }
> = {
  foundations: {
    emoji: '☀️',
    label: 'Día a día y básico',
    shortLabel: 'Día a día',
    subtitle: 'Frases cotidianas claras A2–B1: saludos, café, horas, compras y calcos básicos.',
    packIds: ['basics-everyday-a2', 'es-en-traps-cotidiano', 'travel-conversation-a2'],
  },
  everyday: {
    emoji: '✈️',
    label: 'Viajes y conversación',
    shortLabel: 'Viajes y vida real',
    subtitle: 'Aeropuertos, hoteles, restaurantes, charlas reales y calcos universales ES→EN.',
    packIds: ['travel-conversation-a2', 'es-en-traps-cotidiano', 'everyday-connected', 'basics-everyday-a2'],
  },
  tech_remote: {
    emoji: '💼',
    label: 'Trabajo remoto y tech',
    shortLabel: 'Remoto y tech',
    subtitle: 'Standups, entrevistas STAR, code reviews e inglés profesional sin trabarte.',
    packIds: ['remote-standups', 'tech-interviews', 'code-reviews-arch', 'es-en-traps'],
  },
};

export const COMFORT_TIER_META: Record<
  ComfortTier,
  { emoji: string; label: string; shortLabel: string; description: string }
> = {
  guided: {
    emoji: '🌱',
    label: 'Paso a paso',
    shortLabel: 'Paso a paso',
    description: 'Audio claro primero y 3–4 opciones para destrabar el oído sin frustrarte.',
  },
  assisted: {
    emoji: '🎧',
    label: 'Con pistas',
    shortLabel: 'Con pistas',
    description: 'Completa el hueco con botón de pistas progresivas y tolerancia ortográfica.',
  },
  pro: {
    emoji: '🚀',
    label: 'Reto real',
    shortLabel: 'Reto real',
    description: 'Hueco abierto o dictado completo a velocidad natural sin ayudas.',
  },
};

export const TRAP_CATEGORY_LABELS: Record<
  TrapCategory,
  { label: string; shortLabel: string; description: string }
> = {
  prepositions_es_en: {
    label: 'Preposiciones ES→EN',
    shortLabel: 'Preposiciones',
    description: 'Calcos clásicos como depend on, explain to me o married to.',
  },
  phrasal_verbs: {
    label: 'Verbos compuestos',
    shortLabel: 'Verbos compuestos',
    description: 'Expresiones cotidianas como wake up, pick up, look into o end up.',
  },
  connected_speech: {
    label: 'Inglés al oído',
    shortLabel: 'Oído rápido',
    description: 'Palabras que se unen, se acortan o suavizan al hablar natural.',
  },
  tenses_auxiliaries: {
    label: 'Tiempos y estructura',
    shortLabel: 'Tiempos',
    description: 'I agree (sin am), for vs. since, preguntas y tiempos verbales.',
  },
  false_friends: {
    label: 'Falsos amigos',
    shortLabel: 'Falsos amigos',
    description: 'Palabras engañosas como actually, sensible, attend o realize.',
  },
};

export const PHENOMENON_LABELS: Record<
  ConnectedSpeechPhenomenon,
  { human: string; technical: string }
> = {
  weak_form: { human: 'Suena suave', technical: 'weak form' },
  linking: { human: 'Se unen', technical: 'linking' },
  reduction: { human: 'Se acorta', technical: 'reduction' },
  elision: { human: 'Letra muda', technical: 'elision' },
  assimilation: { human: 'Se mezclan', technical: 'assimilation' },
  flap_t: { human: 'T suave', technical: 'flap t' },
  contraction: { human: 'Contracción', technical: 'contraction' },
};

export const VOICE_LABELS: Record<VoiceId, { name: string; accent: string }> = {
  af_heart: { name: 'Heart', accent: 'US' },
  af_bella: { name: 'Bella', accent: 'US' },
  am_michael: { name: 'Michael', accent: 'US' },
  am_adam: { name: 'Adam', accent: 'US' },
  bf_emma: { name: 'Emma', accent: 'UK' },
  bm_george: { name: 'George', accent: 'UK' },
};
