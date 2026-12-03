import { shellFr } from './shell';
import { contentFr } from './content';
import { settingsFr } from './settings';
import { pathFr } from './path';
import { onboardingFr } from './onboarding';
import { shortcutsFr } from './shortcuts';
import { errorsFr } from './errors';
import { extrasFr } from './extras';
export const fr = {
  ...shellFr,
  ...contentFr,
  ...settingsFr,
  ...pathFr,
  ...onboardingFr,
  ...shortcutsFr,
  ...errorsFr,
  ...extrasFr,
  inserted: 'inséré', pasted: 'collé', copied: 'copié', failed: 'échec', unverified: 'non vérifié',
  'App language': 'Langue de l’application',
  'Changes Voxloom’s text. Dictation language is set under Speech.': 'Change le texte de Voxloom. La langue de dictée se règle dans Parole.',
  'System ({language})': 'Système ({language})',
  'Theme': 'Thème', 'Follow system': 'Suivre le système', 'Light': 'Clair', 'Dark': 'Sombre',
  'Small': 'Petit', 'Default': 'Par défaut', 'Large': 'Grand', 'Text size': 'Taille du texte',
  'Doesn\'t change the recording indicator.': 'Ne change pas l’indicateur d’enregistrement.',
  'Recording indicator': 'Indicateur d’enregistrement',
  'Fixed bottom-center while listening or transcribing.': 'Fixe en bas au centre pendant l’écoute ou la transcription.',
} as const;
