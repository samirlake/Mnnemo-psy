import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Delete,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Types & Modèles de données cognitives
// ---------------------------------------------------------------------------

type Lang = 'fr' | 'en' | 'ar';
type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
type ProtocolId = 'N_BACK' | 'CORSI_REVERSE' | 'INTERFERENCE_SPAN';
type CorsiDirection = 'REVERSE' | 'FORWARD';
type StroopColorKey = 'BLUE' | 'GREEN' | 'RED' | 'AMBER';

interface NBackStep {
  index: number;
  position: number;
  letterIndex: number;
  isSpatialTarget: boolean;
  isLetterTarget: boolean;
}

interface NBackResponse {
  spatialPressed: boolean;
  letterPressed: boolean;
  spatialRtMs: number | null;
  letterRtMs: number | null;
  spatialOutcome: 'HIT' | 'MISS' | 'FALSE_ALARM' | 'CORRECT_REJECT' | 'WARMUP';
  letterOutcome: 'HIT' | 'MISS' | 'FALSE_ALARM' | 'CORRECT_REJECT' | 'WARMUP';
}

interface TrialTelemetry {
  trial: number;
  correct: boolean;
  rtMs: number | null;
}

interface InterferenceItem {
  token: string;
  stroopWordKey: StroopColorKey;
  stroopInkColor: string;
  isCongruent: boolean;
}

interface CorsiFeedbackState {
  ok: boolean;
  span: number;
  points?: number;
  stepPos?: number;
  remaining?: number;
  expectedTile?: number;
  wrongTile?: number;
}

interface InterferenceFeedbackState {
  ok: boolean;
  span: number;
  points?: number;
  expectedTokens?: string[];
}

interface SessionSummary {
  protocol: ProtocolId;
  score: number;
  accuracyPct: number;
  medianRtMs: number | null;
  telemetry: TrialTelemetry[];
  isNewBest: boolean;
  // Données brutes pour localisation dynamique
  nLevel?: number;
  nBackDual?: boolean;
  hits?: number;
  falseAlarms?: number;
  corsiMaxSpan?: number;
  corsiDirection?: CorsiDirection;
  intMaxSpan?: number;
  stroopPct?: number;
  stroopCorrect?: number;
  stroopTotal?: number;
}

interface BestScores {
  N_BACK?: number;
  CORSI_REVERSE?: number;
  INTERFERENCE_SPAN?: number;
}

// ---------------------------------------------------------------------------
// Dictionnaire multilingue (FR / EN / AR)
// ---------------------------------------------------------------------------

interface TranslationBundle {
  brandName: string;
  tagline: string;
  backdropAlt: string;
  protocolLabel: string;
  chooseProtocolAria: string;
  audioOn: string;
  audioOff: string;
  audioEnableAria: string;
  audioMuteAria: string;
  personalBest: (pts: string) => string;
  startSession: string;
  enterStart: string;
  ptsUnit: string;
  pause: string;
  pausedTitle: string;
  resume: string;
  restart: string;
  changeProtocol: string;
  playAgain: string;
  sessionSummaryTitle: string;
  newRecord: string;
  scoreLabel: string;
  accuracyLabel: string;
  medianRtLabel: string;
  sparklineTitle: string;
  sparklineLegend: string;
  sparklineAria: string;
  // Options des protocoles
  dualModeLabel: string;
  spatialOnlyLabel: string;
  reverseModeLabel: string;
  forwardModeLabel: string;
  // N-Back
  nBackWarmup: (n: number) => string;
  nBackCompareDual: (n: number) => string;
  nBackCompareSpatial: (n: number) => string;
  nBackInitProgress: (cur: number, total: number) => string;
  nBackTrialProgress: (cur: number, total: number) => string;
  posBtn: string;
  letterBtn: string;
  posMissed: string;
  letterMissed: string;
  posFalseAlarm: string;
  letterFalseAlarm: string;
  nBackPeakLabel: string;
  nBackSecondaryLabel: string;
  nBackDualTag: string;
  nBackSpatialTag: string;
  nBackHitsFalse: (hits: number, fa: number) => string;
  nBackSummaryHigh: string;
  nBackSummaryMid: string;
  nBackSummaryLow: string;
  // Corsi
  corsiProgress: (span: number, lives: number) => string;
  corsiObserve: (span: number) => string;
  corsiRecallReverse: (cur: number, total: number) => string;
  corsiRecallForward: (cur: number, total: number) => string;
  corsiHintReverse: string;
  corsiHintObserve: string;
  corsiTileAria: (n: number) => string;
  corsiValidMsg: (span: number, pts: number) => string;
  corsiErrorMsg: (step: number, remaining: number) => string;
  corsiEndedMsg: string;
  corsiPeakLabel: string;
  corsiPeakValue: (span: number) => string;
  corsiSecondaryLabel: string;
  corsiOrderReverse: string;
  corsiOrderForward: string;
  corsiSummaryHigh: string;
  corsiSummaryMid: string;
  corsiSummaryLow: string;
  // Interférence
  intProgress: (span: number, lives: number) => string;
  intEncodeTitle: (cur: number, total: number) => string;
  intEncodeHint: string;
  intStroopQuestion: string;
  intAgreeBtn: string;
  intConflictBtn: string;
  intRecallTitle: (span: number) => string;
  intRecallValid: string;
  intRecallInvalid: string;
  intValidMsg: (span: number, pts: number) => string;
  intExpectedMsg: (seq: string) => string;
  intClear: string;
  intPeakLabel: string;
  intPeakValue: (span: number) => string;
  intSecondaryLabel: string;
  intSummaryHigh: string;
  intSummaryMid: string;
  intSummaryLow: string;
  stroopWords: Record<StroopColorKey, string>;
  protocols: Record<
    ProtocolId,
    {
      title: string;
      shortTitle: string;
      functionTested: string;
      description: string;
      controlHint: string;
    }
  >;
}

const I18N: Record<Lang, TranslationBundle> = {
  fr: {
    brandName: 'Mnémos',
    tagline: 'Atelier de mesure et d’entraînement de la mémoire de travail et du contrôle exécutif.',
    backdropAlt: 'Composition géométrique sur ardoise sombre représentant la mémoire de travail',
    protocolLabel: 'Protocole expérimental',
    chooseProtocolAria: 'Choisir un protocole cognitif',
    audioOn: 'Audio actif',
    audioOff: 'Son coupé',
    audioEnableAria: 'Activer le son',
    audioMuteAria: 'Couper le son',
    personalBest: (pts) => `Record personnel · ${pts} pts`,
    startSession: 'Démarrer la session',
    enterStart: 'Entrée Démarrer',
    ptsUnit: 'pts',
    pause: 'Pause',
    pausedTitle: 'Session en pause',
    resume: 'Reprendre',
    restart: 'Recommencer',
    changeProtocol: 'Changer de protocole',
    playAgain: 'Rejouer',
    sessionSummaryTitle: 'Bilan de la session',
    newRecord: 'Nouveau record personnel',
    scoreLabel: 'Score',
    accuracyLabel: 'Précision',
    medianRtLabel: 'TR médian',
    sparklineTitle: 'Profil essai par essai (temps de réaction)',
    sparklineLegend: 'Vert Exact · Ambre Erreur',
    sparklineAria: 'Courbe des temps de réaction par essai',
    dualModeLabel: 'Double (Position + Lettre)',
    spatialOnlyLabel: 'Spatial seul',
    reverseModeLabel: 'Ordre inversé (exécutif)',
    forwardModeLabel: 'Ordre direct',
    nBackWarmup: (n) => `Observation initiale : mémorisez ces ${n} premiers repères`,
    nBackCompareDual: (n) => `Comparez avec ${n} étape${n > 1 ? 's' : ''} précédente${n > 1 ? 's' : ''}`,
    nBackCompareSpatial: (n) =>
      `Comparez la position avec ${n} étape${n > 1 ? 's' : ''} précédente${n > 1 ? 's' : ''}`,
    nBackInitProgress: (cur, total) => `Initialisation ${cur}/${total}`,
    nBackTrialProgress: (cur, total) => `Essai ${cur} / ${total}`,
    posBtn: 'Position (A)',
    letterBtn: 'Lettre (L)',
    posMissed: 'Position manquée',
    letterMissed: 'Lettre manquée',
    posFalseAlarm: 'Position : fausse alarme',
    letterFalseAlarm: 'Lettre : fausse alarme',
    nBackPeakLabel: 'Niveau N-Back',
    nBackSecondaryLabel: 'Détections / Fausses alarmes',
    nBackDualTag: 'Double',
    nBackSpatialTag: 'Spatial',
    nBackHitsFalse: (hits, fa) => `${hits} exactes · ${fa} fausses`,
    nBackSummaryHigh:
      'Excellente mise à jour continue de la mémoire de travail avec un contrôle inhibiteur solide.',
    nBackSummaryMid:
      'Bonne capacité de maintien actif ; la charge de mise à jour a généré quelques interférences.',
    nBackSummaryLow:
      'Charge exécutive élevée : essayez un palier inférieur pour stabiliser la trace mnésique.',
    corsiProgress: (span, lives) => `Empan ${span} · ${lives} essai${lives > 1 ? 's' : ''}`,
    corsiObserve: (span) => `Mémorisez la séquence (${span} blocs)`,
    corsiRecallReverse: (cur, total) => `Restituez en ordre inversé (${cur}/${total})`,
    corsiRecallForward: (cur, total) => `Restituez dans le même ordre (${cur}/${total})`,
    corsiHintReverse: 'Du dernier bloc illuminé jusqu’au premier',
    corsiHintObserve: 'Observez attentivement chaque position',
    corsiTileAria: (n) => `Bloc ${n}`,
    corsiValidMsg: (span, pts) => `Empan ${span} validé (+${pts} pts)`,
    corsiErrorMsg: (step, remaining) =>
      `Erreur à l'étape ${step} · ${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}`,
    corsiEndedMsg: 'Séquence interrompue · Fin de session',
    corsiPeakLabel: 'Empan spatial maximal',
    corsiPeakValue: (span) => `${span} blocs`,
    corsiSecondaryLabel: 'Mode de restitution',
    corsiOrderReverse: 'Ordre inversé',
    corsiOrderForward: 'Ordre direct',
    corsiSummaryHigh: 'Empan visuo-spatial supérieur à la moyenne avec manipulation mentale fluide.',
    corsiSummaryMid: 'Capacité de calepin visuo-spatial fonctionnelle sous contrainte séquentielle.',
    corsiSummaryLow: 'La réorganisation mentale des coordonnées spatiales reste sensible à la charge.',
    intProgress: (span, lives) => `Empan ${span} · ${lives} essai${lives > 1 ? 's' : ''}`,
    intEncodeTitle: (cur, total) => `Encodage · Repère ${cur} sur ${total}`,
    intEncodeHint: 'Mémorisez ce repère',
    intStroopQuestion: 'Tâche d’interférence · Le sens du mot correspond-il à la couleur de l’encre ?',
    intAgreeBtn: 'Accord (F)',
    intConflictBtn: 'Conflit (J)',
    intRecallTitle: (span) => `Restituez les ${span} repères dans l’ordre exact`,
    intRecallValid: 'Séquence validée',
    intRecallInvalid: 'Séquence incorrecte',
    intValidMsg: (span, pts) => `Série de ${span} repères restituée (+${pts} pts)`,
    intExpectedMsg: (seq) => `Attendu : ${seq}`,
    intClear: 'Effacer',
    intPeakLabel: 'Empan complexe max',
    intPeakValue: (span) => `${span} éléments`,
    intSecondaryLabel: 'Inhibition Stroop',
    intSummaryHigh: 'Maintien mnésique robuste malgré les distracteurs sémantiques et chromatiques.',
    intSummaryMid: 'Bonne résistance à l’interférence ; la double tâche sollicite le rappel sériel.',
    intSummaryLow: 'Le coût attentionnel du traitement interférent fragilise la rétention active.',
    stroopWords: {
      BLUE: 'BLEU',
      GREEN: 'VERT',
      RED: 'ROUGE',
      AMBER: 'AMBRE',
    },
    protocols: {
      N_BACK: {
        title: 'Double N-Back',
        shortTitle: 'Double N-Back',
        functionTested: 'Mise à jour continue & attention divisée',
        description:
          'Comparez la position spatiale et la lettre actuelles avec celles présentées N étapes plus tôt.',
        controlHint: 'A Position · L Lettre · Échap Pause · M Audio',
      },
      CORSI_REVERSE: {
        title: 'Empan Corsi Inversé',
        shortTitle: 'Corsi Inversé',
        functionTested: 'Manipulation visuo-spatiale active',
        description:
          'Mémorisez la séquence lumineuse sur la matrice 4×4 puis restituez-la en ordre inversé.',
        controlHint: 'Clic ou Toucher les dalles · Échap Pause · M Audio',
      },
      INTERFERENCE_SPAN: {
        title: 'Empan sous Interférence',
        shortTitle: 'Interférence',
        functionTested: 'Maintien actif & inhibition exécutive',
        description:
          'Retenez une série de repères tout en résolvant des conflits mot-couleur entre chaque encodage.',
        controlHint: 'F Accord · J Conflit · Clavier ou Clic · Échap Pause',
      },
    },
  },

  en: {
    brandName: 'Mnemos',
    tagline: 'Cognitive workshop for assessing and training working memory and executive control.',
    backdropAlt: 'Geometric slate glass prisms representing working memory architecture',
    protocolLabel: 'Experimental protocol',
    chooseProtocolAria: 'Select cognitive protocol',
    audioOn: 'Audio on',
    audioOff: 'Muted',
    audioEnableAria: 'Unmute audio',
    audioMuteAria: 'Mute audio',
    personalBest: (pts) => `Personal best · ${pts} pts`,
    startSession: 'Start session',
    enterStart: 'Enter to start',
    ptsUnit: 'pts',
    pause: 'Pause',
    pausedTitle: 'Session paused',
    resume: 'Resume',
    restart: 'Restart',
    changeProtocol: 'Switch protocol',
    playAgain: 'Play again',
    sessionSummaryTitle: 'Session summary',
    newRecord: 'New personal best',
    scoreLabel: 'Score',
    accuracyLabel: 'Accuracy',
    medianRtLabel: 'Median RT',
    sparklineTitle: 'Trial-by-trial profile (reaction time)',
    sparklineLegend: 'Green Hit · Amber Error',
    sparklineAria: 'Reaction time chart across trials',
    dualModeLabel: 'Dual (Position + Letter)',
    spatialOnlyLabel: 'Spatial only',
    reverseModeLabel: 'Reverse order (executive)',
    forwardModeLabel: 'Forward order',
    nBackWarmup: (n) => `Initial observation: memorize these first ${n} cues`,
    nBackCompareDual: (n) => `Compare with ${n} step${n > 1 ? 's' : ''} back`,
    nBackCompareSpatial: (n) => `Compare position with ${n} step${n > 1 ? 's' : ''} back`,
    nBackInitProgress: (cur, total) => `Warmup ${cur}/${total}`,
    nBackTrialProgress: (cur, total) => `Trial ${cur} / ${total}`,
    posBtn: 'Position (A)',
    letterBtn: 'Letter (L)',
    posMissed: 'Position missed',
    letterMissed: 'Letter missed',
    posFalseAlarm: 'Position: false alarm',
    letterFalseAlarm: 'Letter: false alarm',
    nBackPeakLabel: 'N-Back Level',
    nBackSecondaryLabel: 'Hits / False alarms',
    nBackDualTag: 'Dual',
    nBackSpatialTag: 'Spatial',
    nBackHitsFalse: (hits, fa) => `${hits} hits · ${fa} false`,
    nBackSummaryHigh:
      'Strong continuous working memory updating paired with reliable inhibitory control.',
    nBackSummaryMid:
      'Solid active maintenance; continuous updating introduced occasional interference.',
    nBackSummaryLow:
      'High executive load: try a lower N level to stabilize memory trace retention.',
    corsiProgress: (span, lives) => `Span ${span} · ${lives} ${lives > 1 ? 'tries' : 'try'}`,
    corsiObserve: (span) => `Memorize the sequence (${span} blocks)`,
    corsiRecallReverse: (cur, total) => `Recall in reverse order (${cur}/${total})`,
    corsiRecallForward: (cur, total) => `Recall in forward order (${cur}/${total})`,
    corsiHintReverse: 'From the last illuminated block back to the first',
    corsiHintObserve: 'Watch each spatial position carefully',
    corsiTileAria: (n) => `Block ${n}`,
    corsiValidMsg: (span, pts) => `Span ${span} cleared (+${pts} pts)`,
    corsiErrorMsg: (step, remaining) =>
      `Mistake at step ${step} · ${remaining} ${remaining > 1 ? 'tries' : 'try'} left`,
    corsiEndedMsg: 'Sequence interrupted · Session ended',
    corsiPeakLabel: 'Peak spatial span',
    corsiPeakValue: (span) => `${span} blocks`,
    corsiSecondaryLabel: 'Recall direction',
    corsiOrderReverse: 'Reverse order',
    corsiOrderForward: 'Forward order',
    corsiSummaryHigh: 'Above-average visuospatial span with fluid mental manipulation.',
    corsiSummaryMid: 'Functional visuospatial sketchpad capacity under sequential load.',
    corsiSummaryLow: 'Mental reordering of spatial coordinates remains sensitive to load.',
    intProgress: (span, lives) => `Span ${span} · ${lives} ${lives > 1 ? 'tries' : 'try'}`,
    intEncodeTitle: (cur, total) => `Encoding · Cue ${cur} of ${total}`,
    intEncodeHint: 'Memorize this cue',
    intStroopQuestion: 'Interference task · Does the word meaning match the ink color?',
    intAgreeBtn: 'Match (F)',
    intConflictBtn: 'Conflict (J)',
    intRecallTitle: (span) => `Recall the ${span} cues in exact order`,
    intRecallValid: 'Sequence verified',
    intRecallInvalid: 'Incorrect sequence',
    intValidMsg: (span, pts) => `${span}-cue sequence recalled (+${pts} pts)`,
    intExpectedMsg: (seq) => `Expected: ${seq}`,
    intClear: 'Clear',
    intPeakLabel: 'Peak complex span',
    intPeakValue: (span) => `${span} items`,
    intSecondaryLabel: 'Stroop inhibition',
    intSummaryHigh: 'Robust memory maintenance despite semantic and chromatic distractors.',
    intSummaryMid: 'Good interference resistance; dual-task switching challenges serial recall.',
    intSummaryLow: 'Attentional cost from interference processing weakened active retention.',
    stroopWords: {
      BLUE: 'BLUE',
      GREEN: 'GREEN',
      RED: 'RED',
      AMBER: 'AMBER',
    },
    protocols: {
      N_BACK: {
        title: 'Dual N-Back',
        shortTitle: 'Dual N-Back',
        functionTested: 'Continuous updating & divided attention',
        description:
          'Compare the current spatial position and letter against those shown N steps earlier.',
        controlHint: 'A Position · L Letter · Esc Pause · M Audio',
      },
      CORSI_REVERSE: {
        title: 'Reverse Corsi Span',
        shortTitle: 'Reverse Corsi',
        functionTested: 'Active visuospatial manipulation',
        description:
          'Memorize the luminous sequence on the 4×4 matrix and reproduce it in reverse order.',
        controlHint: 'Click or Tap blocks · Esc Pause · M Audio',
      },
      INTERFERENCE_SPAN: {
        title: 'Interference Span',
        shortTitle: 'Interference',
        functionTested: 'Active maintenance & executive inhibition',
        description:
          'Retain a sequence of cues while resolving word-color conflicts between each encoding step.',
        controlHint: 'F Match · J Conflict · Keyboard or Click · Esc Pause',
      },
    },
  },

  ar: {
    brandName: 'منيموس',
    tagline: 'مختبر تفاعلي لقياس وتدريب الذاكرة العاملة والوظائف التنفيذية.',
    backdropAlt: 'تكوين هندسي زجاجي يمثل بنية الذاكرة العاملة',
    protocolLabel: 'البروتوكول التجريبي',
    chooseProtocolAria: 'اختر البروتوكول المعرفي',
    audioOn: 'الصوت مفعل',
    audioOff: 'الصوت مكتوم',
    audioEnableAria: 'تفعيل الصوت',
    audioMuteAria: 'كتم الصوت',
    personalBest: (pts) => `أفضل رقم شخصي · ${pts} نقطة`,
    startSession: 'بدء الجلسة',
    enterStart: 'Enter للبدء',
    ptsUnit: 'نقطة',
    pause: 'إيقاف مؤقت',
    pausedTitle: 'الجلسة متوقفة مؤقتاً',
    resume: 'استئناف',
    restart: 'إعادة البدء',
    changeProtocol: 'تغيير البروتوكول',
    playAgain: 'إعادة اللعب',
    sessionSummaryTitle: 'ملخص الجلسة',
    newRecord: 'رقم قياسي جديد',
    scoreLabel: 'النتيجة',
    accuracyLabel: 'الدقة',
    medianRtLabel: 'وسيط زمن الاستجابة',
    sparklineTitle: 'أداء المحاولات (زمن الاستجابة)',
    sparklineLegend: 'أخضر صحيح · كهرماني خطأ',
    sparklineAria: 'مخطط زمن الاستجابة عبر المحاولات',
    dualModeLabel: 'مزدوج (الموقع + الحرف)',
    spatialOnlyLabel: 'مكاني فقط',
    reverseModeLabel: 'ترتيب عكسي (تنفيذي)',
    forwardModeLabel: 'ترتيب مباشر',
    nBackWarmup: (n) => `ملاحظة أولية: احفظ أول ${n} إشارات`,
    nBackCompareDual: (n) => `قارن مع ما ظهر قبل ${n} خطوات`,
    nBackCompareSpatial: (n) => `قارن الموقع مع ما ظهر قبل ${n} خطوات`,
    nBackInitProgress: (cur, total) => `تهيئة ${cur}/${total}`,
    nBackTrialProgress: (cur, total) => `المحاولة ${cur} / ${total}`,
    posBtn: 'الموقع (A)',
    letterBtn: 'الحرف (L)',
    posMissed: 'تم تفويت الموقع',
    letterMissed: 'تم تفويت الحرف',
    posFalseAlarm: 'الموقع: إنذار خاطئ',
    letterFalseAlarm: 'الحرف: إنذار خاطئ',
    nBackPeakLabel: 'مستوى N-Back',
    nBackSecondaryLabel: 'الإصابات / الإنذارات الخاطئة',
    nBackDualTag: 'مزدوج',
    nBackSpatialTag: 'مكاني',
    nBackHitsFalse: (hits, fa) => `${hits} صحيحة · ${fa} خاطئة`,
    nBackSummaryHigh: 'تحديث ممتاز ومستمر للذاكرة العاملة مع كبح تنفيذي قوي.',
    nBackSummaryMid: 'قدرة جيدة على الاحتفاظ النشط؛ أحدث التحديث المستمر بعض التداخل.',
    nBackSummaryLow: 'العبء التنفيذي مرتفع: جرّب مستوى أقل لتثبيت أثر الذاكرة.',
    corsiProgress: (span, lives) => `المدى ${span} · ${lives} محاولات`,
    corsiObserve: (span) => `احفظ التسلسل (${span} مربعات)`,
    corsiRecallReverse: (cur, total) => `أعد الترتيب بشكل عكسي (${cur}/${total})`,
    corsiRecallForward: (cur, total) => `أعد الترتيب بنفس التسلسل (${cur}/${total})`,
    corsiHintReverse: 'من آخر مربع مضاء وصولاً إلى الأول',
    corsiHintObserve: 'راقب كل موقع مكاني بدقة',
    corsiTileAria: (n) => `مربع ${n}`,
    corsiValidMsg: (span, pts) => `تم اجتياز المدى ${span} (+${pts} نقطة)`,
    corsiErrorMsg: (step, remaining) => `خطأ في الخطوة ${step} · تبقى ${remaining} محاولات`,
    corsiEndedMsg: 'توقف التسلسل · انتهت الجلسة',
    corsiPeakLabel: 'أقصى مدى مكاني',
    corsiPeakValue: (span) => `${span} مربعات`,
    corsiSecondaryLabel: 'نمط الاسترجاع',
    corsiOrderReverse: 'ترتيب عكسي',
    corsiOrderForward: 'ترتيب مباشر',
    corsiSummaryHigh: 'مدى بصري مكاني أعلى من المتوسط مع معالجة ذهنية سلسة.',
    corsiSummaryMid: 'قدرة وظيفية جيدة للمفكرة البصرية المكانية تحت الضغط التسلسلي.',
    corsiSummaryLow: 'إعادة الترتيب الذهني للإحداثيات المكانية لا تزال حساسة للعبء.',
    intProgress: (span, lives) => `المدى ${span} · ${lives} محاولات`,
    intEncodeTitle: (cur, total) => `التشفير · العنصر ${cur} من ${total}`,
    intEncodeHint: 'احفظ هذا الرمز',
    intStroopQuestion: 'مهمة التداخل · هل يتطابق معنى الكلمة مع لون الحبر؟',
    intAgreeBtn: 'تطابق (F)',
    intConflictBtn: 'تعارض (J)',
    intRecallTitle: (span) => `أدخل الرموز الـ ${span} بالترتيب الدقيق`,
    intRecallValid: 'التسلسل صحيح',
    intRecallInvalid: 'التسلسل غير صحيح',
    intValidMsg: (span, pts) => `تم استرجاع سلسلة ${span} رموز (+${pts} نقطة)`,
    intExpectedMsg: (seq) => `المتوقع: ${seq}`,
    intClear: 'مسح',
    intPeakLabel: 'أقصى مدى معقد',
    intPeakValue: (span) => `${span} عناصر`,
    intSecondaryLabel: 'كبح ستروب',
    intSummaryHigh: 'احتفاظ قوي في الذاكرة رغم المشتتات الدلالية واللونية.',
    intSummaryMid: 'مقاومة جيدة للتداخل؛ تتطلب المهمة المزدوجة جهداً في الاسترجاع.',
    intSummaryLow: 'أثرت تكلفة الانتباه الناتجة عن التداخل على الاحتفاظ النشط.',
    stroopWords: {
      BLUE: 'أزرق',
      GREEN: 'أخضر',
      RED: 'أحمر',
      AMBER: 'كهرماني',
    },
    protocols: {
      N_BACK: {
        title: 'N-Back المزدوج',
        shortTitle: 'N-Back المزدوج',
        functionTested: 'التحديث المستمر وتقسيم الانتباه',
        description: 'قارن الموقع المكاني والحرف الحاليين بما ظهر قبل N خطوات.',
        controlHint: 'A الموقع · L الحرف · Esc إيقاف · M الصوت',
      },
      CORSI_REVERSE: {
        title: 'مدى كورسي العكسي',
        shortTitle: 'كورسي العكسي',
        functionTested: 'المعالجة البصرية المكانية النشطة',
        description: 'احفظ التسلسل الضوئي على شبكة 4×4 ثم أعد ترتيبه بشكل عكسي.',
        controlHint: 'انقر أو المس المربعات · Esc إيقاف · M الصوت',
      },
      INTERFERENCE_SPAN: {
        title: 'المدى تحت التداخل',
        shortTitle: 'التداخل',
        functionTested: 'الاحتفاظ النشط والكبح التنفيذي',
        description: 'احتفظ بسلسلة رموز أثناء حل تعارضات الكلمة واللون بين كل خطوة.',
        controlHint: 'F تطابق · J تعارض · لوحة المفاتيح أو النقر · Esc إيقاف',
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Constantes cognitives
// ---------------------------------------------------------------------------

const NBACK_LETTERS = ['A', 'C', 'H', 'K', 'L', 'Q', 'R', 'T'] as const;
const NBACK_FREQUENCIES = [261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];
const NBACK_TOTAL_SCORED = 20;
const NBACK_STIMULUS_MS = 850;
const NBACK_TRIAL_MS = 2600;

const CORSI_PENTATONIC = [
  261.63, 293.66, 329.63, 392.0,
  440.0, 523.25, 587.33, 659.25,
  783.99, 880.0, 523.25, 587.33,
  659.25, 783.99, 880.0, 1046.5,
];

const INTERFERENCE_TOKENS = ['3', '4', '6', '7', '8', '9', 'B', 'F', 'M', 'P', 'S', 'X'] as const;
const STROOP_COLORS: ReadonlyArray<{ key: StroopColorKey; hex: string }> = [
  { key: 'BLUE', hex: '#38BDF8' },
  { key: 'GREEN', hex: '#34D399' },
  { key: 'RED', hex: '#F87171' },
  { key: 'AMBER', hex: '#FBBF24' },
];

const STORAGE_KEY = 'mnemos_best_scores_v1';
const LANG_STORAGE_KEY = 'mnemos_lang_v1';
const TITLE_BACKDROP_SRC = '/src/assets/images/mnemos_title_backdrop_1796513284972.jpg';

// ---------------------------------------------------------------------------
// Utilitaires statistiques, langue & Audio Web API
// ---------------------------------------------------------------------------

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}

function loadInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'fr' || saved === 'en' || saved === 'ar') return saved;
  } catch {
    // Stockage local indisponible
  }
  return 'fr';
}

function loadBestScores(): BestScores {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as BestScores;
  } catch {
    return {};
  }
}

function saveBestScore(protocol: ProtocolId, score: number): { updated: BestScores; isNewBest: boolean } {
  const current = loadBestScores();
  const prev = current[protocol] ?? 0;
  const isNewBest = score > prev && score > 0;
  const updated: BestScores = {
    ...current,
    [protocol]: Math.max(prev, score),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Stockage local indisponible
  }
  return { updated, isNewBest };
}

class SoundSynth {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public tone(freq: number, duration = 0.14, type: OscillatorType = 'sine', gainPeak = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public hit() {
    this.tone(587.33, 0.11, 'triangle', 0.09);
    window.setTimeout(() => this.tone(880, 0.14, 'triangle', 0.07), 55);
  }

  public error() {
    this.tone(175, 0.18, 'sine', 0.09);
  }

  public complete() {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, i) => {
      window.setTimeout(() => this.tone(n, 0.2, 'triangle', 0.07), i * 80);
    });
  }
}

// ---------------------------------------------------------------------------
// Générateurs de séquences cognitives
// ---------------------------------------------------------------------------

function buildNBackSequence(nLevel: number, totalScored: number): NBackStep[] {
  const total = totalScored + nLevel;
  const steps: NBackStep[] = [];

  for (let i = 0; i < total; i++) {
    if (i < nLevel) {
      steps.push({
        index: i,
        position: Math.floor(Math.random() * 9),
        letterIndex: Math.floor(Math.random() * NBACK_LETTERS.length),
        isSpatialTarget: false,
        isLetterTarget: false,
      });
      continue;
    }

    const ref = steps[i - nLevel];
    const wantSpatialMatch = Math.random() < 0.32;
    const wantLetterMatch = Math.random() < 0.32;

    let position = ref.position;
    if (!wantSpatialMatch) {
      const candidates = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((p) => p !== ref.position);
      position = candidates[Math.floor(Math.random() * candidates.length)];
    }

    let letterIndex = ref.letterIndex;
    if (!wantLetterMatch) {
      const candidates = NBACK_LETTERS.map((_, idx) => idx).filter((idx) => idx !== ref.letterIndex);
      letterIndex = candidates[Math.floor(Math.random() * candidates.length)];
    }

    steps.push({
      index: i,
      position,
      letterIndex,
      isSpatialTarget: position === ref.position,
      isLetterTarget: letterIndex === ref.letterIndex,
    });
  }

  return steps;
}

function buildCorsiSequence(span: number): number[] {
  const pool = Array.from({ length: 16 }, (_, i) => i);
  const seq: number[] = [];
  for (let i = 0; i < span; i++) {
    const pickIdx = Math.floor(Math.random() * pool.length);
    seq.push(pool[pickIdx]);
    pool.splice(pickIdx, 1);
  }
  return seq;
}

function buildInterferenceRound(span: number): InterferenceItem[] {
  const tokenPool = [...INTERFERENCE_TOKENS];
  const items: InterferenceItem[] = [];
  for (let i = 0; i < span; i++) {
    const tokenIdx = Math.floor(Math.random() * tokenPool.length);
    const token = tokenPool[tokenIdx];
    tokenPool.splice(tokenIdx, 1);

    const wordEntry = STROOP_COLORS[Math.floor(Math.random() * STROOP_COLORS.length)];
    const isCongruent = Math.random() < 0.48;
    let inkEntry = wordEntry;
    if (!isCongruent) {
      const others = STROOP_COLORS.filter((c) => c.key !== wordEntry.key);
      inkEntry = others[Math.floor(Math.random() * others.length)];
    }

    items.push({
      token,
      stroopWordKey: wordEntry.key,
      stroopInkColor: inkEntry.hex,
      isCongruent,
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// Composants visuels réutilisables (dans ce fichier unique)
// ---------------------------------------------------------------------------

function BrandMark() {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="12" height="12" rx="2.5" stroke="#38BDF8" strokeWidth="1.75" />
      <rect x="18" y="2" width="12" height="12" rx="2.5" stroke="#475569" strokeWidth="1.5" />
      <rect x="2" y="18" width="12" height="12" rx="2.5" stroke="#475569" strokeWidth="1.5" />
      <rect
        x="18"
        y="18"
        width="12"
        height="12"
        rx="2.5"
        fill="#38BDF8"
        fillOpacity="0.18"
        stroke="#38BDF8"
        strokeWidth="1.75"
      />
      <circle cx="8" cy="8" r="2.2" fill="#38BDF8" />
      <path d="M12 12L20 20" stroke="#94A3B8" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function LanguageSwitcher({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (next: Lang) => void;
}) {
  const options: ReadonlyArray<{ id: Lang; label: string }> = [
    { id: 'fr', label: 'FR' },
    { id: 'en', label: 'EN' },
    { id: 'ar', label: 'العربية' },
  ];

  return (
    <div
      role="group"
      aria-label="Language"
      className="inline-flex items-center gap-1 p-1 rounded-lg border border-white/10 bg-[#161B22]/90"
    >
      {options.map((opt) => {
        const active = lang === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`h-9 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              active
                ? 'bg-sky-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function TelemetrySparkline({
  telemetry,
  ariaLabel,
}: {
  telemetry: TrialTelemetry[];
  ariaLabel: string;
}) {
  if (telemetry.length === 0) return null;
  const width = 420;
  const height = 64;
  const padX = 8;
  const padY = 8;
  const stepX = telemetry.length > 1 ? (width - padX * 2) / (telemetry.length - 1) : 0;

  const rts = telemetry.map((t) => t.rtMs ?? 1200);
  const maxRt = Math.max(1500, ...rts);
  const minRt = Math.min(200, ...rts);

  const points = telemetry.map((t, idx) => {
    const x = padX + idx * stepX;
    const rt = t.rtMs ?? maxRt;
    const norm = (rt - minRt) / Math.max(1, maxRt - minRt);
    const y = padY + (1 - norm) * (height - padY * 2);
    return { x, y, correct: t.correct };
  });

  const polyline = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-16 overflow-visible" role="img" aria-label={ariaLabel}>
      <line
        x1={padX}
        y1={height / 2}
        x2={width - padX}
        y2={height / 2}
        stroke="rgba(255,255,255,0.07)"
        strokeDasharray="3 3"
      />
      {points.length > 1 && (
        <polyline
          fill="none"
          stroke="#38BDF8"
          strokeWidth="1.75"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polyline}
          opacity="0.7"
        />
      )}
      {points.map((p, idx) => (
        <circle
          key={idx}
          cx={p.x}
          cy={p.y}
          r={3.5}
          fill={p.correct ? '#10B981' : '#F59E0B'}
          stroke="#0D1117"
          strokeWidth="1.5"
        />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Application Principale (Unique Fichier)
// ---------------------------------------------------------------------------

export default function App() {
  const synthRef = useRef<SoundSynth | null>(null);
  if (!synthRef.current) {
    synthRef.current = new SoundSynth();
  }

  // Langue & direction RTL/LTR
  const [lang, setLang] = useState<Lang>(() => loadInitialLang());
  const t = I18N[lang];
  const isRtl = lang === 'ar';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
    document.title = `${t.brandName}`;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Stockage local indisponible
    }
  }, [isRtl, lang, t.brandName]);

  // État global du jeu
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [protocol, setProtocol] = useState<ProtocolId>('N_BACK');
  const [muted, setMuted] = useState(false);
  const [bestScores, setBestScores] = useState<BestScores>(() => loadBestScores());
  const [backdropFailed, setBackdropFailed] = useState(false);

  // Paramètres par protocole
  const [nLevel, setNLevel] = useState<1 | 2 | 3>(2);
  const [nBackDual, setNBackDual] = useState<boolean>(true);
  const [corsiDirection, setCorsiDirection] = useState<CorsiDirection>('REVERSE');

  // --- État Double N-Back ---
  const [nBackSteps, setNBackSteps] = useState<NBackStep[]>([]);
  const [nBackIndex, setNBackIndex] = useState(0);
  const [nBackStimulusOn, setNBackStimulusOn] = useState(false);
  const [nBackProgress, setNBackProgress] = useState(0);
  const [nBackSpatialPressed, setNBackSpatialPressed] = useState(false);
  const [nBackLetterPressed, setNBackLetterPressed] = useState(false);
  const [nBackSpatialFeedback, setNBackSpatialFeedback] = useState<'NONE' | 'HIT' | 'FALSE_ALARM' | 'MISS'>('NONE');
  const [nBackLetterFeedback, setNBackLetterFeedback] = useState<'NONE' | 'HIT' | 'FALSE_ALARM' | 'MISS'>('NONE');
  const nBackResponsesRef = useRef<NBackResponse[]>([]);
  const nBackStepStartRef = useRef<number>(0);

  // --- État Corsi Inversé ---
  const [corsiSpan, setCorsiSpan] = useState(3);
  const [corsiMaxSpan, setCorsiMaxSpan] = useState(0);
  const [corsiLives, setCorsiLives] = useState(3);
  const [corsiSequence, setCorsiSequence] = useState<number[]>([]);
  const [corsiPhase, setCorsiPhase] = useState<'OBSERVE' | 'RECALL' | 'FEEDBACK'>('OBSERVE');
  const [corsiLitCell, setCorsiLitCell] = useState<number | null>(null);
  const [corsiUserInput, setCorsiUserInput] = useState<number[]>([]);
  const [corsiFeedback, setCorsiFeedback] = useState<CorsiFeedbackState | null>(null);
  const corsiTelemetryRef = useRef<TrialTelemetry[]>([]);
  const corsiRecallStartRef = useRef<number>(0);

  // --- État Empan sous Interférence ---
  const [intSpan, setIntSpan] = useState(3);
  const [intMaxSpan, setIntMaxSpan] = useState(0);
  const [intLives, setIntLives] = useState(3);
  const [intRoundItems, setIntRoundItems] = useState<InterferenceItem[]>([]);
  const [intStepIdx, setIntStepIdx] = useState(0);
  const [intPhase, setIntPhase] = useState<'ENCODE' | 'INTERFERENCE' | 'RECALL' | 'FEEDBACK'>('ENCODE');
  const [intRecallInput, setIntRecallInput] = useState<string[]>([]);
  const [intFeedback, setIntFeedback] = useState<InterferenceFeedbackState | null>(null);
  const [intStroopFeedback, setIntStroopFeedback] = useState<'NONE' | 'OK' | 'ERR'>('NONE');
  const intTelemetryRef = useRef<TrialTelemetry[]>([]);
  const intStroopStatsRef = useRef<{ total: number; correct: number; rts: number[] }>({
    total: 0,
    correct: 0,
    rts: [],
  });
  const intPhaseStartRef = useRef<number>(0);

  // Score courant & récapitulatif final
  const [liveScore, setLiveScore] = useState(0);
  const liveScoreRef = useRef(0);
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(null);

  const updateScore = useCallback((updater: number | ((prev: number) => number)) => {
    setLiveScore((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      liveScoreRef.current = next;
      return next;
    });
  }, []);

  // Gestion propre des timers (aucun timer orphelin)
  const timersRef = useRef<number[]>([]);
  const intervalRef = useRef<number | null>(null);
  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((tId) => tId !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearAllTimers();
  }, [clearAllTimers]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (synthRef.current) synthRef.current.muted = next;
      return next;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Finalisation & Calcul des métriques cognitives réelles
  // ---------------------------------------------------------------------------

  const finishSession = useCallback(
    (summaryWithoutBest: Omit<SessionSummary, 'isNewBest'>) => {
      clearAllTimers();
      const { updated, isNewBest } = saveBestScore(summaryWithoutBest.protocol, summaryWithoutBest.score);
      setBestScores(updated);
      setSessionSummary({ ...summaryWithoutBest, isNewBest });
      setGameState('GAME_OVER');
      synthRef.current?.complete();
    },
    [clearAllTimers]
  );

  // ---------------------------------------------------------------------------
  // Protocole 1 : Double N-Back (Moteur)
  // ---------------------------------------------------------------------------

  const finalizeNBackSession = useCallback(
    (responses: NBackResponse[], finalScore: number) => {
      const scored = responses.slice(nLevel);
      const rts: number[] = [];
      const telemetry: TrialTelemetry[] = [];
      let totalChecks = 0;
      let correctChecks = 0;
      let hits = 0;
      let falseAlarms = 0;

      scored.forEach((resp, idx) => {
        let trialCorrect = true;

        totalChecks += 1;
        if (resp.spatialOutcome === 'HIT' || resp.spatialOutcome === 'CORRECT_REJECT') {
          correctChecks += 1;
        } else {
          trialCorrect = false;
        }
        if (resp.spatialOutcome === 'HIT') hits += 1;
        if (resp.spatialOutcome === 'FALSE_ALARM') falseAlarms += 1;
        if (resp.spatialRtMs !== null) rts.push(resp.spatialRtMs);

        if (nBackDual) {
          totalChecks += 1;
          if (resp.letterOutcome === 'HIT' || resp.letterOutcome === 'CORRECT_REJECT') {
            correctChecks += 1;
          } else {
            trialCorrect = false;
          }
          if (resp.letterOutcome === 'HIT') hits += 1;
          if (resp.letterOutcome === 'FALSE_ALARM') falseAlarms += 1;
          if (resp.letterRtMs !== null) rts.push(resp.letterRtMs);
        }

        const trialRt = resp.spatialRtMs ?? resp.letterRtMs ?? null;
        telemetry.push({
          trial: idx + 1,
          correct: trialCorrect,
          rtMs: trialRt,
        });
      });

      const accuracyPct = totalChecks > 0 ? Math.round((correctChecks / totalChecks) * 100) : 0;

      finishSession({
        protocol: 'N_BACK',
        score: finalScore,
        accuracyPct,
        medianRtMs: computeMedian(rts),
        telemetry,
        nLevel,
        nBackDual,
        hits,
        falseAlarms,
      });
    },
    [finishSession, nBackDual, nLevel]
  );

  const runNBackStep = useCallback(
    (index: number, steps: NBackStep[]) => {
      clearAllTimers();
      if (index >= steps.length) {
        finalizeNBackSession(nBackResponsesRef.current, liveScoreRef.current);
        return;
      }

      const step = steps[index];
      setNBackIndex(index);
      setNBackStimulusOn(true);
      setNBackSpatialPressed(false);
      setNBackLetterPressed(false);
      setNBackSpatialFeedback('NONE');
      setNBackLetterFeedback('NONE');
      setNBackProgress(0);
      nBackStepStartRef.current = performance.now();

      const isWarmup = index < nLevel;
      nBackResponsesRef.current[index] = {
        spatialPressed: false,
        letterPressed: false,
        spatialRtMs: null,
        letterRtMs: null,
        spatialOutcome: isWarmup ? 'WARMUP' : step.isSpatialTarget ? 'MISS' : 'CORRECT_REJECT',
        letterOutcome: isWarmup ? 'WARMUP' : step.isLetterTarget ? 'MISS' : 'CORRECT_REJECT',
      };

      if (nBackDual) {
        synthRef.current?.tone(NBACK_FREQUENCIES[step.letterIndex], 0.22, 'sine', 0.08);
      } else {
        synthRef.current?.tone(392, 0.14, 'sine', 0.06);
      }

      scheduleTimeout(() => {
        setNBackStimulusOn(false);
      }, NBACK_STIMULUS_MS);

      intervalRef.current = window.setInterval(() => {
        const elapsed = performance.now() - nBackStepStartRef.current;
        setNBackProgress(Math.min(100, (elapsed / NBACK_TRIAL_MS) * 100));
      }, 45);

      scheduleTimeout(() => {
        if (intervalRef.current !== null) {
          window.clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
        const resp = nBackResponsesRef.current[index];
        let nextScore = liveScoreRef.current;

        if (!isWarmup) {
          if (resp.spatialOutcome === 'MISS') {
            setNBackSpatialFeedback('MISS');
            nextScore = Math.max(0, nextScore - 25);
          }
          if (nBackDual && resp.letterOutcome === 'MISS') {
            setNBackLetterFeedback('MISS');
            nextScore = Math.max(0, nextScore - 25);
          }
          updateScore(nextScore);
        }

        scheduleTimeout(() => {
          runNBackStep(index + 1, steps);
        }, 220);
      }, NBACK_TRIAL_MS);
    },
    [clearAllTimers, finalizeNBackSession, nBackDual, nLevel, scheduleTimeout, updateScore]
  );

  const handleNBackAction = useCallback(
    (channel: 'SPATIAL' | 'LETTER') => {
      if (gameState !== 'PLAYING' || protocol !== 'N_BACK') return;
      if (nBackIndex < nLevel) return;
      if (channel === 'LETTER' && !nBackDual) return;

      const resp = nBackResponsesRef.current[nBackIndex];
      const step = nBackSteps[nBackIndex];
      if (!resp || !step) return;

      const rt = Math.round(performance.now() - nBackStepStartRef.current);

      if (channel === 'SPATIAL') {
        if (resp.spatialPressed) return;
        resp.spatialPressed = true;
        resp.spatialRtMs = rt;
        setNBackSpatialPressed(true);
        if (step.isSpatialTarget) {
          resp.spatialOutcome = 'HIT';
          setNBackSpatialFeedback('HIT');
          updateScore((s) => s + 120);
          synthRef.current?.hit();
        } else {
          resp.spatialOutcome = 'FALSE_ALARM';
          setNBackSpatialFeedback('FALSE_ALARM');
          updateScore((s) => Math.max(0, s - 40));
          synthRef.current?.error();
        }
      } else {
        if (resp.letterPressed) return;
        resp.letterPressed = true;
        resp.letterRtMs = rt;
        setNBackLetterPressed(true);
        if (step.isLetterTarget) {
          resp.letterOutcome = 'HIT';
          setNBackLetterFeedback('HIT');
          updateScore((s) => s + 120);
          synthRef.current?.hit();
        } else {
          resp.letterOutcome = 'FALSE_ALARM';
          setNBackLetterFeedback('FALSE_ALARM');
          updateScore((s) => Math.max(0, s - 40));
          synthRef.current?.error();
        }
      }
    },
    [gameState, nBackDual, nBackIndex, nBackSteps, nLevel, protocol, updateScore]
  );

  // ---------------------------------------------------------------------------
  // Protocole 2 : Empan Corsi Inversé (Moteur)
  // ---------------------------------------------------------------------------

  const startCorsiRound = useCallback(
    (span: number) => {
      clearAllTimers();
      const seq = buildCorsiSequence(span);
      setCorsiSpan(span);
      setCorsiSequence(seq);
      setCorsiUserInput([]);
      setCorsiFeedback(null);
      setCorsiLitCell(null);
      setCorsiPhase('OBSERVE');

      seq.forEach((cell, i) => {
        scheduleTimeout(() => {
          setCorsiLitCell(cell);
          synthRef.current?.tone(CORSI_PENTATONIC[cell], 0.2, 'sine', 0.08);
        }, 450 + i * 860);

        scheduleTimeout(() => {
          setCorsiLitCell(null);
        }, 450 + i * 860 + 580);
      });

      scheduleTimeout(() => {
        setCorsiLitCell(null);
        setCorsiPhase('RECALL');
        corsiRecallStartRef.current = performance.now();
      }, 450 + seq.length * 860 + 180);
    },
    [clearAllTimers, scheduleTimeout]
  );

  const finalizeCorsiSession = useCallback(
    (finalScore: number, maxSpanAchieved: number) => {
      const trials = corsiTelemetryRef.current;
      const correctCount = trials.filter((tItem) => tItem.correct).length;
      const accuracyPct = trials.length > 0 ? Math.round((correctCount / trials.length) * 100) : 0;
      const rts = trials.map((tItem) => tItem.rtMs).filter((x): x is number => x !== null);

      finishSession({
        protocol: 'CORSI_REVERSE',
        score: finalScore,
        accuracyPct,
        medianRtMs: computeMedian(rts),
        telemetry: trials,
        corsiMaxSpan: maxSpanAchieved,
        corsiDirection,
      });
    },
    [corsiDirection, finishSession]
  );

  const handleCorsiTileClick = useCallback(
    (cellIndex: number) => {
      if (gameState !== 'PLAYING' || protocol !== 'CORSI_REVERSE' || corsiPhase !== 'RECALL') return;
      if (corsiUserInput.includes(cellIndex)) return;

      const expectedOrder =
        corsiDirection === 'REVERSE' ? [...corsiSequence].reverse() : corsiSequence;
      const stepPos = corsiUserInput.length;
      const expectedTile = expectedOrder[stepPos];

      synthRef.current?.tone(CORSI_PENTATONIC[cellIndex], 0.14, 'triangle', 0.08);
      const nextInput = [...corsiUserInput, cellIndex];
      setCorsiUserInput(nextInput);

      if (cellIndex !== expectedTile) {
        const rt = Math.round(performance.now() - corsiRecallStartRef.current);
        corsiTelemetryRef.current.push({
          trial: corsiTelemetryRef.current.length + 1,
          correct: false,
          rtMs: rt,
        });
        synthRef.current?.error();
        const remaining = corsiLives - 1;
        setCorsiLives(remaining);
        setCorsiPhase('FEEDBACK');
        setCorsiFeedback({
          ok: false,
          span: corsiSpan,
          stepPos: stepPos + 1,
          remaining,
          expectedTile,
          wrongTile: cellIndex,
        });

        scheduleTimeout(() => {
          if (remaining <= 0) {
            finalizeCorsiSession(liveScoreRef.current, corsiMaxSpan);
          } else {
            startCorsiRound(corsiSpan);
          }
        }, 1450);
        return;
      }

      if (nextInput.length === expectedOrder.length) {
        const rt = Math.round(performance.now() - corsiRecallStartRef.current);
        corsiTelemetryRef.current.push({
          trial: corsiTelemetryRef.current.length + 1,
          correct: true,
          rtMs: rt,
        });
        synthRef.current?.hit();

        const nextMax = Math.max(corsiMaxSpan, corsiSpan);
        const pts = corsiSpan * 150;
        const nextScore = liveScoreRef.current + pts;
        setCorsiMaxSpan(nextMax);
        updateScore(nextScore);
        setCorsiPhase('FEEDBACK');
        setCorsiFeedback({
          ok: true,
          span: corsiSpan,
          points: pts,
        });

        scheduleTimeout(() => {
          if (corsiSpan >= 8) {
            finalizeCorsiSession(nextScore, nextMax);
          } else {
            startCorsiRound(corsiSpan + 1);
          }
        }, 1150);
      }
    },
    [
      corsiDirection,
      corsiLives,
      corsiMaxSpan,
      corsiPhase,
      corsiSequence,
      corsiSpan,
      corsiUserInput,
      finalizeCorsiSession,
      gameState,
      protocol,
      scheduleTimeout,
      startCorsiRound,
      updateScore,
    ]
  );

  // ---------------------------------------------------------------------------
  // Protocole 3 : Empan sous Interférence (Moteur)
  // ---------------------------------------------------------------------------

  const startInterferenceRound = useCallback(
    (span: number) => {
      clearAllTimers();
      const items = buildInterferenceRound(span);
      setIntSpan(span);
      setIntRoundItems(items);
      setIntStepIdx(0);
      setIntRecallInput([]);
      setIntFeedback(null);
      setIntStroopFeedback('NONE');
      setIntPhase('ENCODE');
      synthRef.current?.tone(440, 0.14, 'sine', 0.07);

      scheduleTimeout(() => {
        setIntPhase('INTERFERENCE');
        intPhaseStartRef.current = performance.now();
      }, 1350);
    },
    [clearAllTimers, scheduleTimeout]
  );

  const finalizeInterferenceSession = useCallback(
    (finalScore: number, maxSpanAchieved: number) => {
      const trials = intTelemetryRef.current;
      const stroop = intStroopStatsRef.current;
      const correctRecall = trials.filter((tItem) => tItem.correct).length;
      const recallPct = trials.length > 0 ? Math.round((correctRecall / trials.length) * 100) : 0;
      const stroopPct = stroop.total > 0 ? Math.round((stroop.correct / stroop.total) * 100) : 0;

      finishSession({
        protocol: 'INTERFERENCE_SPAN',
        score: finalScore,
        accuracyPct: Math.round((recallPct + stroopPct) / 2),
        medianRtMs: computeMedian(stroop.rts),
        telemetry: trials,
        intMaxSpan: maxSpanAchieved,
        stroopPct,
        stroopCorrect: stroop.correct,
        stroopTotal: stroop.total,
      });
    },
    [finishSession]
  );

  const handleStroopAnswer = useCallback(
    (answerCongruent: boolean) => {
      if (gameState !== 'PLAYING' || protocol !== 'INTERFERENCE_SPAN' || intPhase !== 'INTERFERENCE') return;
      if (intStroopFeedback !== 'NONE') return;

      const currentItem = intRoundItems[intStepIdx];
      if (!currentItem) return;

      const rt = Math.round(performance.now() - intPhaseStartRef.current);
      const isCorrect = answerCongruent === currentItem.isCongruent;

      intStroopStatsRef.current.total += 1;
      intStroopStatsRef.current.rts.push(rt);
      if (isCorrect) {
        intStroopStatsRef.current.correct += 1;
        setIntStroopFeedback('OK');
        updateScore((s) => s + 60);
        synthRef.current?.hit();
      } else {
        setIntStroopFeedback('ERR');
        synthRef.current?.error();
      }

      scheduleTimeout(() => {
        setIntStroopFeedback('NONE');
        const nextIdx = intStepIdx + 1;
        if (nextIdx < intRoundItems.length) {
          setIntStepIdx(nextIdx);
          setIntPhase('ENCODE');
          synthRef.current?.tone(440 + nextIdx * 40, 0.14, 'sine', 0.07);
          scheduleTimeout(() => {
            setIntPhase('INTERFERENCE');
            intPhaseStartRef.current = performance.now();
          }, 1350);
        } else {
          setIntPhase('RECALL');
          intPhaseStartRef.current = performance.now();
        }
      }, 420);
    },
    [gameState, intPhase, intRoundItems, intStepIdx, intStroopFeedback, protocol, scheduleTimeout, updateScore]
  );

  const submitInterferenceRecall = useCallback(
    (entered: string[]) => {
      if (intPhase !== 'RECALL') return;
      const expected = intRoundItems.map((item) => item.token);
      const exactMatch =
        entered.length === expected.length && entered.every((tok, idx) => tok === expected[idx]);
      const rt = Math.round(performance.now() - intPhaseStartRef.current);

      intTelemetryRef.current.push({
        trial: intTelemetryRef.current.length + 1,
        correct: exactMatch,
        rtMs: rt,
      });

      setIntPhase('FEEDBACK');

      if (exactMatch) {
        synthRef.current?.hit();
        const nextMax = Math.max(intMaxSpan, intSpan);
        const pts = intSpan * 180;
        const nextScore = liveScoreRef.current + pts;
        setIntMaxSpan(nextMax);
        updateScore(nextScore);
        setIntFeedback({
          ok: true,
          span: intSpan,
          points: pts,
        });

        scheduleTimeout(() => {
          if (intSpan >= 6) {
            finalizeInterferenceSession(nextScore, nextMax);
          } else {
            startInterferenceRound(intSpan + 1);
          }
        }, 1250);
      } else {
        synthRef.current?.error();
        const remaining = intLives - 1;
        setIntLives(remaining);
        setIntFeedback({
          ok: false,
          span: intSpan,
          expectedTokens: expected,
        });

        scheduleTimeout(() => {
          if (remaining <= 0) {
            finalizeInterferenceSession(liveScoreRef.current, intMaxSpan);
          } else {
            startInterferenceRound(intSpan);
          }
        }, 1900);
      }
    },
    [
      finalizeInterferenceSession,
      intLives,
      intMaxSpan,
      intPhase,
      intRoundItems,
      intSpan,
      scheduleTimeout,
      startInterferenceRound,
      updateScore,
    ]
  );

  const handleInterferenceTokenPick = useCallback(
    (token: string) => {
      if (gameState !== 'PLAYING' || protocol !== 'INTERFERENCE_SPAN' || intPhase !== 'RECALL') return;
      if (intRecallInput.length >= intSpan) return;
      synthRef.current?.tone(520, 0.08, 'sine', 0.06);
      const next = [...intRecallInput, token];
      setIntRecallInput(next);
      if (next.length === intSpan) {
        scheduleTimeout(() => submitInterferenceRecall(next), 180);
      }
    },
    [gameState, intPhase, intRecallInput, intSpan, protocol, scheduleTimeout, submitInterferenceRecall]
  );

  // ---------------------------------------------------------------------------
  // Démarrage, Pause & Réinitialisation
  // ---------------------------------------------------------------------------

  const startSession = useCallback(() => {
    clearAllTimers();
    updateScore(0);
    setSessionSummary(null);
    setGameState('PLAYING');

    if (protocol === 'N_BACK') {
      const steps = buildNBackSequence(nLevel, NBACK_TOTAL_SCORED);
      nBackResponsesRef.current = [];
      setNBackSteps(steps);
      setNBackIndex(0);
      scheduleTimeout(() => runNBackStep(0, steps), 280);
    } else if (protocol === 'CORSI_REVERSE') {
      corsiTelemetryRef.current = [];
      setCorsiLives(3);
      setCorsiMaxSpan(0);
      startCorsiRound(3);
    } else {
      intTelemetryRef.current = [];
      intStroopStatsRef.current = { total: 0, correct: 0, rts: [] };
      setIntLives(3);
      setIntMaxSpan(0);
      startInterferenceRound(3);
    }
  }, [clearAllTimers, nLevel, protocol, runNBackStep, scheduleTimeout, startCorsiRound, startInterferenceRound, updateScore]);

  const pauseSession = useCallback(() => {
    if (gameState !== 'PLAYING') return;
    clearAllTimers();
    setGameState('PAUSED');
  }, [clearAllTimers, gameState]);

  const resumeSession = useCallback(() => {
    if (gameState !== 'PAUSED') return;
    setGameState('PLAYING');
    if (protocol === 'N_BACK') {
      runNBackStep(nBackIndex, nBackSteps);
    } else if (protocol === 'CORSI_REVERSE') {
      startCorsiRound(corsiSpan);
    } else {
      startInterferenceRound(intSpan);
    }
  }, [
    corsiSpan,
    gameState,
    intSpan,
    nBackIndex,
    nBackSteps,
    protocol,
    runNBackStep,
    startCorsiRound,
    startInterferenceRound,
  ]);

  const returnToTitle = useCallback(() => {
    clearAllTimers();
    setGameState('TITLE_MENU');
  }, [clearAllTimers]);

  // ---------------------------------------------------------------------------
  // Raccourcis clavier globaux
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const key = e.key.toLowerCase();

      if (key === 'm') {
        toggleMute();
        return;
      }

      if (gameState === 'TITLE_MENU') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startSession();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (gameState === 'PLAYING') pauseSession();
        else if (gameState === 'PAUSED') resumeSession();
        return;
      }

      if (gameState !== 'PLAYING') return;

      if (protocol === 'N_BACK') {
        if (key === 'a' || key === 'q') handleNBackAction('SPATIAL');
        if (key === 'l') handleNBackAction('LETTER');
      } else if (protocol === 'INTERFERENCE_SPAN') {
        if (intPhase === 'INTERFERENCE') {
          if (key === 'f') handleStroopAnswer(true);
          if (key === 'j') handleStroopAnswer(false);
        } else if (intPhase === 'RECALL') {
          if (e.key === 'Backspace') {
            setIntRecallInput((prev) => prev.slice(0, -1));
          } else {
            const upper = e.key.toUpperCase();
            if ((INTERFERENCE_TOKENS as readonly string[]).includes(upper)) {
              handleInterferenceTokenPick(upper);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    handleInterferenceTokenPick,
    handleNBackAction,
    handleStroopAnswer,
    intPhase,
    pauseSession,
    protocol,
    resumeSession,
    startSession,
    toggleMute,
  ]);

  // ---------------------------------------------------------------------------
  // Données dérivées localisées
  // ---------------------------------------------------------------------------

  const currentNBackStep = nBackSteps[nBackIndex];
  const isNBackWarmup = nBackIndex < nLevel;
  const activeProtocolMeta = t.protocols[protocol];

  const hudProgressText = useMemo(() => {
    if (protocol === 'N_BACK') {
      if (nBackIndex < nLevel) {
        return t.nBackInitProgress(nBackIndex + 1, nLevel);
      }
      return t.nBackTrialProgress(Math.min(NBACK_TOTAL_SCORED, nBackIndex - nLevel + 1), NBACK_TOTAL_SCORED);
    }
    if (protocol === 'CORSI_REVERSE') {
      return t.corsiProgress(corsiSpan, corsiLives);
    }
    return t.intProgress(intSpan, intLives);
  }, [corsiLives, corsiSpan, intLives, intSpan, nBackIndex, nLevel, protocol, t]);

  const localizedSummary = useMemo(() => {
    if (!sessionSummary) return null;
    if (sessionSummary.protocol === 'N_BACK') {
      const lvl = sessionSummary.nLevel ?? nLevel;
      const dual = sessionSummary.nBackDual ?? nBackDual;
      const hits = sessionSummary.hits ?? 0;
      const fa = sessionSummary.falseAlarms ?? 0;
      const acc = sessionSummary.accuracyPct;
      return {
        peakLabel: t.nBackPeakLabel,
        peakValue: `${lvl}-Back ${dual ? t.nBackDualTag : t.nBackSpatialTag}`,
        secondaryLabel: t.nBackSecondaryLabel,
        secondaryValue: t.nBackHitsFalse(hits, fa),
        executiveText: acc >= 85 ? t.nBackSummaryHigh : acc >= 65 ? t.nBackSummaryMid : t.nBackSummaryLow,
      };
    }
    if (sessionSummary.protocol === 'CORSI_REVERSE') {
      const maxSpan = sessionSummary.corsiMaxSpan ?? 0;
      const dir = sessionSummary.corsiDirection ?? corsiDirection;
      return {
        peakLabel: t.corsiPeakLabel,
        peakValue: t.corsiPeakValue(maxSpan),
        secondaryLabel: t.corsiSecondaryLabel,
        secondaryValue: dir === 'REVERSE' ? t.corsiOrderReverse : t.corsiOrderForward,
        executiveText: maxSpan >= 6 ? t.corsiSummaryHigh : maxSpan >= 4 ? t.corsiSummaryMid : t.corsiSummaryLow,
      };
    }
    const maxInt = sessionSummary.intMaxSpan ?? 0;
    const sPct = sessionSummary.stroopPct ?? 0;
    const sCor = sessionSummary.stroopCorrect ?? 0;
    const sTot = sessionSummary.stroopTotal ?? 0;
    return {
      peakLabel: t.intPeakLabel,
      peakValue: t.intPeakValue(maxInt),
      secondaryLabel: t.intSecondaryLabel,
      secondaryValue: `${sPct}% (${sCor}/${sTot})`,
      executiveText:
        maxInt >= 5 && sPct >= 80
          ? t.intSummaryHigh
          : sPct >= 75
          ? t.intSummaryMid
          : t.intSummaryLow,
    };
  }, [corsiDirection, nBackDual, nLevel, sessionSummary, t]);

  // ---------------------------------------------------------------------------
  // Rendu
  // ---------------------------------------------------------------------------

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      lang={lang}
      className="relative h-screen w-screen overflow-hidden bg-[#0D1117] text-[#F0F4F8] select-none flex flex-col"
    >
      {/* =====================================================================
          ÉCRAN TITRE (TITLE_MENU)
         ===================================================================== */}
      {gameState === 'TITLE_MENU' && (
        <main className="relative flex-1 flex items-center overflow-y-auto">
          {/* Visuel d'arrière-plan architectural avec dégradé adapté LTR/RTL */}
          <div className="absolute inset-0 pointer-events-none">
            {!backdropFailed && (
              <img
                src={TITLE_BACKDROP_SRC}
                alt={t.backdropAlt}
                referrerPolicy="no-referrer"
                onError={() => setBackdropFailed(true)}
                className={`h-full w-full object-cover opacity-55 ${isRtl ? 'scale-x-[-1]' : ''}`}
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background: isRtl
                  ? 'linear-gradient(265deg, #0D1117 0%, rgba(13,17,23,0.94) 44%, rgba(13,17,23,0.48) 100%)'
                  : 'linear-gradient(95deg, #0D1117 0%, rgba(13,17,23,0.94) 44%, rgba(13,17,23,0.48) 100%)',
              }}
            />
          </div>

          {/* Sélecteur de langue + contrôle audio */}
          <div className={`absolute top-6 z-20 flex items-center gap-2.5 ${isRtl ? 'left-6' : 'right-6'}`}>
            <LanguageSwitcher lang={lang} onChange={setLang} />
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? t.audioEnableAria : t.audioMuteAria}
              className="h-11 px-3.5 rounded-lg border border-white/10 bg-[#161B22]/90 text-slate-300 hover:text-white hover:border-white/25 transition-colors flex items-center gap-2 text-xs font-medium whitespace-nowrap"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
              <span className="hidden sm:inline">{muted ? t.audioOff : t.audioOn}</span>
            </button>
          </div>

          {/* Zone éditoriale principale sur l'espace négatif */}
          <div className="relative z-10 w-full max-w-6xl mx-auto px-6 sm:px-10 py-14 sm:py-10">
            <div className="max-w-xl space-y-7">
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <BrandMark />
                  <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white">
                    {t.brandName}
                  </h1>
                </div>
                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-lg [text-wrap:balance]">
                  {t.tagline}
                </p>
              </div>

              {/* Sélecteur segmenté des 3 protocoles cognitifs */}
              <div className="space-y-3">
                <div className="text-xs font-medium text-slate-400">{t.protocolLabel}</div>
                <div
                  role="tablist"
                  aria-label={t.chooseProtocolAria}
                  className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#161B22] border border-white/10"
                >
                  {(['N_BACK', 'CORSI_REVERSE', 'INTERFERENCE_SPAN'] as ProtocolId[]).map((id) => {
                    const active = protocol === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setProtocol(id)}
                        className={`h-11 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap truncate ${
                          active
                            ? 'bg-sky-500 text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        {t.protocols[id].shortTitle}
                      </button>
                    );
                  })}
                </div>

                {/* Description du protocole sélectionné + réglages directs */}
                <div className="p-4 rounded-xl bg-[#161B22]/90 border border-white/10 space-y-3.5">
                  <div className="space-y-1">
                    <div className="text-sm font-semibold text-white">{activeProtocolMeta.functionTested}</div>
                    <p className="text-sm text-slate-300 leading-relaxed">{activeProtocolMeta.description}</p>
                  </div>

                  {protocol === 'N_BACK' && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5" dir="ltr">
                        {([1, 2, 3] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setNLevel(lvl)}
                            className={`h-9 px-3 rounded-md text-xs font-medium font-mono-tabular transition-colors whitespace-nowrap ${
                              nLevel === lvl
                                ? 'bg-white/15 text-white border border-sky-400/50'
                                : 'text-slate-400 hover:text-white border border-white/10'
                            }`}
                          >
                            {lvl}-Back
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setNBackDual(true)}
                          className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            nBackDual
                              ? 'bg-white/15 text-white border border-sky-400/50'
                              : 'text-slate-400 hover:text-white border border-white/10'
                          }`}
                        >
                          {t.dualModeLabel}
                        </button>
                        <button
                          type="button"
                          onClick={() => setNBackDual(false)}
                          className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            !nBackDual
                              ? 'bg-white/15 text-white border border-sky-400/50'
                              : 'text-slate-400 hover:text-white border border-white/10'
                          }`}
                        >
                          {t.spatialOnlyLabel}
                        </button>
                      </div>
                    </div>
                  )}

                  {protocol === 'CORSI_REVERSE' && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCorsiDirection('REVERSE')}
                        className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          corsiDirection === 'REVERSE'
                            ? 'bg-white/15 text-white border border-sky-400/50'
                            : 'text-slate-400 hover:text-white border border-white/10'
                        }`}
                      >
                        {t.reverseModeLabel}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCorsiDirection('FORWARD')}
                        className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          corsiDirection === 'FORWARD'
                            ? 'bg-white/15 text-white border border-sky-400/50'
                            : 'text-slate-400 hover:text-white border border-white/10'
                        }`}
                      >
                        {t.forwardModeLabel}
                      </button>
                    </div>
                  )}

                  {bestScores[protocol] !== undefined && (
                    <div className="pt-1 text-xs text-slate-400 font-mono-tabular">
                      {t.personalBest((bestScores[protocol] ?? 0).toLocaleString('en-US'))}
                    </div>
                  )}
                </div>
              </div>

              {/* Action principale unique */}
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={startSession}
                  className="h-12 px-7 rounded-xl bg-sky-400 hover:bg-sky-300 active:scale-[0.99] text-slate-950 font-semibold text-base transition-transform duration-150 inline-flex items-center gap-2.5 whitespace-nowrap"
                >
                  <Play className={`w-4 h-4 fill-current ${isRtl ? 'rotate-180' : ''}`} />
                  <span>{t.startSession}</span>
                </button>
                <div className="text-xs text-slate-400">
                  {t.enterStart} · {activeProtocolMeta.controlHint}
                </div>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* =====================================================================
          AIRE DE JEU ACTIVE (PLAYING / PAUSED)
         ===================================================================== */}
      {(gameState === 'PLAYING' || gameState === 'PAUSED') && (
        <div className="relative flex-1 flex flex-col">
          {/* HUD périphérique minimal (≥ 85% du plateau libre) */}
          <header className="pointer-events-none z-20 flex items-center justify-between px-6 py-4">
            <div className="pointer-events-auto flex items-center gap-3">
              <span className="text-sm font-semibold text-white whitespace-nowrap">
                {activeProtocolMeta.shortTitle}
                {protocol === 'N_BACK' ? ` · ${nLevel}-Back` : ''}
              </span>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-xs sm:text-sm text-slate-300 font-mono-tabular whitespace-nowrap">
                {hudProgressText}
              </span>
            </div>

            <div className="pointer-events-auto flex items-center gap-3">
              <span className="text-sm font-semibold text-sky-300 font-mono-tabular whitespace-nowrap">
                {liveScore.toLocaleString('en-US')} {t.ptsUnit}
              </span>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? t.audioEnableAria : t.audioMuteAria}
                className="h-10 w-10 rounded-lg border border-white/10 bg-[#161B22] text-slate-300 hover:text-white flex items-center justify-center transition-colors"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={gameState === 'PAUSED' ? resumeSession : pauseSession}
                aria-label={t.pause}
                className="h-10 px-3.5 rounded-lg border border-white/10 bg-[#161B22] text-slate-200 hover:text-white flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>{t.pause}</span>
              </button>
            </div>
          </header>

          {/* Plateau cognitif central */}
          <main className="flex-1 flex flex-col items-center justify-center px-4 pb-6">
            {/* ---------------- PROTOCOLE 1 : DOUBLE N-BACK ---------------- */}
            {protocol === 'N_BACK' && (
              <div className="w-full max-w-md flex flex-col items-center gap-5">
                <div className="text-sm text-slate-300 text-center min-h-[20px]">
                  {isNBackWarmup
                    ? t.nBackWarmup(nLevel)
                    : nBackDual
                    ? t.nBackCompareDual(nLevel)
                    : t.nBackCompareSpatial(nLevel)}
                </div>

                {/* Matrice spatiale 3x3 (LTR fixe pour cohérence spatiale) */}
                <div dir="ltr" className="grid grid-cols-3 gap-3 p-3.5 rounded-2xl bg-[#161B22] border border-white/10">
                  {Array.from({ length: 9 }, (_, cellIdx) => {
                    const isActive = nBackStimulusOn && currentNBackStep?.position === cellIdx;
                    const activeLetter =
                      isActive && nBackDual && currentNBackStep
                        ? NBACK_LETTERS[currentNBackStep.letterIndex]
                        : null;

                    return (
                      <div
                        key={cellIdx}
                        className={`w-22 h-22 sm:w-26 sm:h-26 rounded-xl border flex items-center justify-center transition-[transform,opacity] duration-150 ${
                          isActive
                            ? 'bg-sky-400/20 border-sky-400 scale-[1.03] opacity-100'
                            : 'bg-[#0D1117] border-white/8 opacity-90'
                        }`}
                      >
                        {isActive && (
                          <div className="flex flex-col items-center justify-center">
                            {activeLetter ? (
                              <span className="font-display text-3xl sm:text-4xl font-bold text-sky-300">
                                {activeLetter}
                              </span>
                            ) : (
                              <div className="w-6 h-6 rounded-md bg-sky-400" />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Barre de rythme d'essai */}
                <div dir="ltr" className="w-full max-w-[336px] h-1 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full bg-sky-400 transition-none" style={{ width: `${nBackProgress}%` }} />
                </div>

                {/* Boutons de réponse */}
                <div className={`w-full max-w-[336px] grid gap-3 ${nBackDual ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  <button
                    type="button"
                    disabled={isNBackWarmup || nBackSpatialPressed}
                    onClick={() => handleNBackAction('SPATIAL')}
                    className={`h-13 px-4 rounded-xl border text-sm font-semibold transition-transform duration-150 active:scale-[0.98] flex items-center justify-center gap-2 whitespace-nowrap ${
                      nBackSpatialFeedback === 'HIT'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : nBackSpatialFeedback === 'FALSE_ALARM' || nBackSpatialFeedback === 'MISS'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : isNBackWarmup
                        ? 'bg-[#161B22] border-white/5 text-slate-500 cursor-not-allowed'
                        : 'bg-[#161B22] border-white/15 text-white hover:border-sky-400/60'
                    }`}
                  >
                    <span>{t.posBtn}</span>
                    {nBackSpatialFeedback === 'HIT' && <Check className="w-4 h-4" />}
                    {(nBackSpatialFeedback === 'FALSE_ALARM' || nBackSpatialFeedback === 'MISS') && (
                      <X className="w-4 h-4" />
                    )}
                  </button>

                  {nBackDual && (
                    <button
                      type="button"
                      disabled={isNBackWarmup || nBackLetterPressed}
                      onClick={() => handleNBackAction('LETTER')}
                      className={`h-13 px-4 rounded-xl border text-sm font-semibold transition-transform duration-150 active:scale-[0.98] flex items-center justify-center gap-2 whitespace-nowrap ${
                        nBackLetterFeedback === 'HIT'
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : nBackLetterFeedback === 'FALSE_ALARM' || nBackLetterFeedback === 'MISS'
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : isNBackWarmup
                          ? 'bg-[#161B22] border-white/5 text-slate-500 cursor-not-allowed'
                          : 'bg-[#161B22] border-white/15 text-white hover:border-sky-400/60'
                      }`}
                    >
                      <span>{t.letterBtn}</span>
                      {nBackLetterFeedback === 'HIT' && <Check className="w-4 h-4" />}
                      {(nBackLetterFeedback === 'FALSE_ALARM' || nBackLetterFeedback === 'MISS') && (
                        <X className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>

                {/* Légende de retour non-chromatique */}
                <div className="min-h-[20px] text-xs text-slate-400 flex items-center gap-4">
                  {nBackSpatialFeedback === 'MISS' && <span className="text-amber-300">{t.posMissed}</span>}
                  {nBackLetterFeedback === 'MISS' && <span className="text-amber-300">{t.letterMissed}</span>}
                  {nBackSpatialFeedback === 'FALSE_ALARM' && <span className="text-amber-300">{t.posFalseAlarm}</span>}
                  {nBackLetterFeedback === 'FALSE_ALARM' && <span className="text-amber-300">{t.letterFalseAlarm}</span>}
                </div>
              </div>
            )}

            {/* ---------------- PROTOCOLE 2 : EMPAN CORSI INVERSÉ ---------------- */}
            {protocol === 'CORSI_REVERSE' && (
              <div className="w-full max-w-md flex flex-col items-center gap-5">
                <div className="text-center space-y-1 min-h-[44px]">
                  <div className="text-base font-semibold text-white">
                    {corsiPhase === 'OBSERVE' && t.corsiObserve(corsiSpan)}
                    {corsiPhase === 'RECALL' &&
                      (corsiDirection === 'REVERSE'
                        ? t.corsiRecallReverse(corsiUserInput.length, corsiSpan)
                        : t.corsiRecallForward(corsiUserInput.length, corsiSpan))}
                    {corsiPhase === 'FEEDBACK' && corsiFeedback && (
                      <span className={corsiFeedback.ok ? 'text-emerald-300' : 'text-amber-300'}>
                        {corsiFeedback.ok
                          ? t.corsiValidMsg(corsiFeedback.span, corsiFeedback.points ?? 0)
                          : (corsiFeedback.remaining ?? 0) > 0
                          ? t.corsiErrorMsg(corsiFeedback.stepPos ?? 1, corsiFeedback.remaining ?? 0)
                          : t.corsiEndedMsg}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">
                    {corsiPhase === 'RECALL' && corsiDirection === 'REVERSE'
                      ? t.corsiHintReverse
                      : t.corsiHintObserve}
                  </div>
                </div>

                {/* Matrice 4x4 tactile */}
                <div dir="ltr" className="grid grid-cols-4 gap-2.5 sm:gap-3 p-3.5 rounded-2xl bg-[#161B22] border border-white/10">
                  {Array.from({ length: 16 }, (_, cellIdx) => {
                    const isLit = corsiLitCell === cellIdx;
                    const inputOrder = corsiUserInput.indexOf(cellIdx);
                    const isSelected = inputOrder !== -1;
                    const isExpectedFail =
                      corsiPhase === 'FEEDBACK' && corsiFeedback?.expectedTile === cellIdx;
                    const isWrongFail =
                      corsiPhase === 'FEEDBACK' && corsiFeedback?.wrongTile === cellIdx;

                    return (
                      <button
                        key={cellIdx}
                        type="button"
                        disabled={corsiPhase !== 'RECALL' || isSelected}
                        onClick={() => handleCorsiTileClick(cellIdx)}
                        aria-label={t.corsiTileAria(cellIdx + 1)}
                        className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl border font-mono-tabular text-lg font-semibold flex items-center justify-center transition-transform duration-150 ${
                          isLit
                            ? 'bg-sky-400 border-sky-200 text-slate-950 scale-[1.04]'
                            : isWrongFail
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : isExpectedFail
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : isSelected
                            ? 'bg-sky-400/20 border-sky-400 text-sky-200'
                            : corsiPhase === 'RECALL'
                            ? 'bg-[#0D1117] border-white/12 text-slate-400 hover:border-sky-400/60 active:scale-[0.96]'
                            : 'bg-[#0D1117] border-white/8 text-transparent cursor-default'
                        }`}
                      >
                        {isSelected ? inputOrder + 1 : isExpectedFail ? '!' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ---------------- PROTOCOLE 3 : EMPAN SOUS INTERFÉRENCE ---------------- */}
            {protocol === 'INTERFERENCE_SPAN' && (
              <div className="w-full max-w-lg flex flex-col items-center gap-6">
                {intPhase === 'ENCODE' && intRoundItems[intStepIdx] && (
                  <div className="w-full p-8 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center gap-4">
                    <div className="text-xs font-medium text-slate-400 font-mono-tabular">
                      {t.intEncodeTitle(intStepIdx + 1, intSpan)}
                    </div>
                    <div className="w-28 h-28 rounded-2xl bg-[#0D1117] border border-sky-400/50 flex items-center justify-center">
                      <span className="font-display text-5xl font-bold text-sky-300">
                        {intRoundItems[intStepIdx].token}
                      </span>
                    </div>
                    <div className="text-sm text-slate-300">{t.intEncodeHint}</div>
                  </div>
                )}

                {intPhase === 'INTERFERENCE' && intRoundItems[intStepIdx] && (
                  <div className="w-full p-7 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center gap-6">
                    <div className="text-xs font-medium text-slate-400 text-center">
                      {t.intStroopQuestion}
                    </div>

                    <div className="py-4 px-8 rounded-xl bg-[#0D1117] border border-white/10">
                      <span
                        className="font-display text-4xl sm:text-5xl font-bold tracking-wide"
                        style={{ color: intRoundItems[intStepIdx].stroopInkColor }}
                      >
                        {t.stroopWords[intRoundItems[intStepIdx].stroopWordKey]}
                      </span>
                    </div>

                    <div className="w-full grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => handleStroopAnswer(true)}
                        className={`h-12 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.98] whitespace-nowrap ${
                          intStroopFeedback === 'OK' && intRoundItems[intStepIdx].isCongruent
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : intStroopFeedback === 'ERR' && !intRoundItems[intStepIdx].isCongruent
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-[#0D1117] border-white/15 text-white hover:border-sky-400/60'
                        }`}
                      >
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>{t.intAgreeBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleStroopAnswer(false)}
                        className={`h-12 px-4 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.98] whitespace-nowrap ${
                          intStroopFeedback === 'OK' && !intRoundItems[intStepIdx].isCongruent
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                            : intStroopFeedback === 'ERR' && intRoundItems[intStepIdx].isCongruent
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                            : 'bg-[#0D1117] border-white/15 text-white hover:border-sky-400/60'
                        }`}
                      >
                        <X className="w-4 h-4 text-amber-400" />
                        <span>{t.intConflictBtn}</span>
                      </button>
                    </div>
                  </div>
                )}

                {(intPhase === 'RECALL' || intPhase === 'FEEDBACK') && (
                  <div className="w-full p-6 rounded-2xl bg-[#161B22] border border-white/10 flex flex-col items-center gap-5">
                    <div className="text-center space-y-1">
                      <div className="text-base font-semibold text-white">
                        {intPhase === 'RECALL'
                          ? t.intRecallTitle(intSpan)
                          : intFeedback?.ok
                          ? t.intValidMsg(intFeedback.span, intFeedback.points ?? 0)
                          : t.intExpectedMsg((intFeedback?.expectedTokens ?? []).join(' · '))}
                      </div>
                      {intPhase === 'FEEDBACK' && (
                        <div className={`text-xs font-medium ${intFeedback?.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {intFeedback?.ok ? t.intRecallValid : t.intRecallInvalid}
                        </div>
                      )}
                    </div>

                    {/* Emplacements de restitution */}
                    <div dir="ltr" className="flex items-center justify-center gap-2.5">
                      {Array.from({ length: intSpan }, (_, idx) => {
                        const val = intRecallInput[idx];
                        return (
                          <div
                            key={idx}
                            className={`w-12 h-14 rounded-xl border flex items-center justify-center font-display text-2xl font-bold ${
                              val
                                ? 'bg-sky-400/15 border-sky-400 text-sky-200'
                                : 'bg-[#0D1117] border-white/10 text-slate-600'
                            }`}
                          >
                            {val ?? '·'}
                          </div>
                        );
                      })}
                    </div>

                    {/* Clavier tactile des 12 repères */}
                    <div dir="ltr" className="w-full grid grid-cols-4 gap-2.5">
                      {INTERFERENCE_TOKENS.map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          disabled={intPhase !== 'RECALL' || intRecallInput.length >= intSpan}
                          onClick={() => handleInterferenceTokenPick(tok)}
                          className="h-12 rounded-xl border border-white/12 bg-[#0D1117] hover:border-sky-400/60 active:scale-[0.97] text-white font-display text-lg font-semibold transition-transform duration-150 disabled:opacity-40"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>

                    <div className="w-full flex items-center justify-between pt-1">
                      <button
                        type="button"
                        disabled={intPhase !== 'RECALL' || intRecallInput.length === 0}
                        onClick={() => setIntRecallInput((prev) => prev.slice(0, -1))}
                        className="h-10 px-4 rounded-lg border border-white/10 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-40 inline-flex items-center gap-1.5"
                      >
                        <Delete className="w-4 h-4" />
                        <span>{t.intClear}</span>
                      </button>

                      <span className="text-xs text-slate-400 font-mono-tabular">
                        {intRecallInput.length} / {intSpan}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>

          {/* Modale Pause */}
          {gameState === 'PAUSED' && (
            <div className="absolute inset-0 z-30 bg-[#0D1117]/85 flex items-center justify-center p-6">
              <div className="w-full max-w-sm p-6 rounded-2xl bg-[#161B22] border border-white/12 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl font-bold text-white">{t.pausedTitle}</h2>
                    <p className="text-sm text-slate-300">
                      {activeProtocolMeta.title} · {hudProgressText}
                    </p>
                  </div>
                </div>
                <LanguageSwitcher lang={lang} onChange={setLang} />
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={resumeSession}
                    className="h-11 px-4 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2"
                  >
                    <Play className={`w-4 h-4 fill-current ${isRtl ? 'rotate-180' : ''}`} />
                    <span>{t.resume}</span>
                  </button>
                  <button
                    type="button"
                    onClick={startSession}
                    className="h-11 px-4 rounded-xl border border-white/12 text-slate-200 hover:text-white text-sm font-medium flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{t.restart}</span>
                  </button>
                  <button
                    type="button"
                    onClick={returnToTitle}
                    className="h-11 px-4 rounded-xl text-slate-400 hover:text-white text-sm font-medium"
                  >
                    {t.changeProtocol}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          BILAN COGNITIF DE FIN DE SESSION (GAME_OVER)
         ===================================================================== */}
      {gameState === 'GAME_OVER' && sessionSummary && localizedSummary && (
        <main className="flex-1 flex items-center justify-center p-6 overflow-y-auto">
          <div className="w-full max-w-2xl p-6 sm:p-8 rounded-2xl bg-[#161B22] border border-white/10 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-white/10">
              <div className="space-y-1">
                <div className="text-xs font-medium text-sky-400">
                  {t.protocols[sessionSummary.protocol].title}
                  {sessionSummary.isNewBest ? ` · ${t.newRecord}` : ''}
                </div>
                <h2 className="font-display text-3xl font-bold text-white">{t.sessionSummaryTitle}</h2>
              </div>
              <div className="flex items-center gap-4">
                <LanguageSwitcher lang={lang} onChange={setLang} />
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <div className="text-xs text-slate-400">{t.scoreLabel}</div>
                  <div className="font-mono-tabular text-3xl font-bold text-sky-300">
                    {sessionSummary.score.toLocaleString('en-US')}
                  </div>
                </div>
              </div>
            </div>

            {/* Grille des 4 métriques objectives */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-3.5 rounded-xl bg-[#0D1117] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">{t.accuracyLabel}</div>
                <div className="font-mono-tabular text-xl font-semibold text-white">
                  {sessionSummary.accuracyPct}%
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0D1117] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">{t.medianRtLabel}</div>
                <div className="font-mono-tabular text-xl font-semibold text-white">
                  {sessionSummary.medianRtMs !== null ? `${sessionSummary.medianRtMs} ms` : '—'}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0D1117] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">{localizedSummary.peakLabel}</div>
                <div className="font-mono-tabular text-xl font-semibold text-white">
                  {localizedSummary.peakValue}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#0D1117] border border-white/8 space-y-1">
                <div className="text-xs text-slate-400">{localizedSummary.secondaryLabel}</div>
                <div className="font-mono-tabular text-sm font-semibold text-white pt-1">
                  {localizedSummary.secondaryValue}
                </div>
              </div>
            </div>

            {/* Courbe temps de réaction & exactitude */}
            {sessionSummary.telemetry.length > 0 && (
              <div className="p-4 rounded-xl bg-[#0D1117] border border-white/8 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{t.sparklineTitle}</span>
                  <span>{t.sparklineLegend}</span>
                </div>
                <TelemetrySparkline telemetry={sessionSummary.telemetry} ariaLabel={t.sparklineAria} />
              </div>
            )}

            <p className="text-sm text-slate-300 leading-relaxed">{localizedSummary.executiveText}</p>

            {/* Actions de fin de partie */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={startSession}
                className="h-11 px-6 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{t.playAgain}</span>
              </button>
              <button
                type="button"
                onClick={returnToTitle}
                className="h-11 px-5 rounded-xl border border-white/12 text-slate-200 hover:text-white text-sm font-medium whitespace-nowrap"
              >
                {t.changeProtocol}
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
