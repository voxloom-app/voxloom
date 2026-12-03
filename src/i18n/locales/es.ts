import type { fr } from './fr';
import { shellEs } from './shell';
import { contentEs } from './content';
import { settingsEs } from './settings';
import { pathEs } from './path';
import { onboardingEs } from './onboarding';
import { shortcutsEs } from './shortcuts';
import { errorsEs } from './errors';
import { extrasEs } from './extras';
export const es: Record<keyof typeof fr, string> = {
  ...shellEs,
  ...contentEs,
  ...settingsEs,
  ...pathEs,
  ...onboardingEs,
  ...shortcutsEs,
  ...errorsEs,
  ...extrasEs,
  inserted: 'insertado', pasted: 'pegado', copied: 'copiado', failed: 'error', unverified: 'sin verificar',
  'App language': 'Idioma de la aplicación',
  'Changes Voxloom’s text. Dictation language is set under Speech.': 'Cambia el texto de Voxloom. El idioma de dictado se configura en Voz.',
  'System ({language})': 'Sistema ({language})',
  'Theme': 'Tema', 'Follow system': 'Seguir el sistema', 'Light': 'Claro', 'Dark': 'Oscuro',
  'Small': 'Pequeño', 'Default': 'Predeterminado', 'Large': 'Grande', 'Text size': 'Tamaño del texto',
  'Doesn\'t change the recording indicator.': 'No cambia el indicador de grabación.',
  'Recording indicator': 'Indicador de grabación',
  'Fixed bottom-center while listening or transcribing.': 'Fijo abajo en el centro al escuchar o transcribir.',
};
