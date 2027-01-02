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
  'App updates': 'Actualizaciones de la aplicación',
  'Check for updates': 'Buscar actualizaciones',
  'Check automatically': 'Buscar automáticamente',
  'Once a day, Voxloom checks voxloom.app. No dictations, analytics or device identifiers are sent.': 'Voxloom consulta voxloom.app una vez al día. No envía dictados, datos de análisis ni identificadores del dispositivo.',
  '{version} available': 'Versión {version} disponible',
  'What’s new': 'Novedades',
  'Not now': 'Ahora no',
  'Update': 'Actualizar',
  'Checking for updates…': 'Buscando actualizaciones…',
  'Voxloom is up to date.': 'Voxloom está al día.',
  'Couldn’t check for updates.': 'No se pudieron buscar actualizaciones.',
  'Download failed.': 'Falló la descarga.',
  '{version} ready': 'Versión {version} lista',
  'Restart now': 'Reiniciar ahora',
  'Restart later': 'Reiniciar más tarde',
  'Finish dictating before restarting.': 'Termina de dictar antes de reiniciar.',
  'Installs when you quit Voxloom.': 'Se instalará cuando salgas de Voxloom.',
  'Installing update…': 'Instalando la actualización…',
  'Couldn’t install the update.': 'No se pudo instalar la actualización.',
  'Couldn’t save this change.': 'No se pudo guardar este cambio.',
};
