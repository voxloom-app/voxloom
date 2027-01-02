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
  'App updates': 'Mises à jour de l’application',
  'Check for updates': 'Rechercher des mises à jour',
  'Check automatically': 'Rechercher automatiquement',
  'Once a day, Voxloom checks voxloom.app. No dictations, analytics or device identifiers are sent.': 'Voxloom consulte voxloom.app une fois par jour, sans envoyer de dictées, de données d’analyse ni d’identifiants d’appareil.',
  '{version} available': 'Version {version} disponible',
  'What’s new': 'Nouveautés',
  'Not now': 'Pas maintenant',
  'Update': 'Mettre à jour',
  'Checking for updates…': 'Recherche de mises à jour…',
  'Voxloom is up to date.': 'Voxloom est à jour.',
  'Couldn’t check for updates.': 'Impossible de rechercher des mises à jour.',
  'Download failed.': 'Échec du téléchargement.',
  '{version} ready': 'Version {version} prête',
  'Restart now': 'Relancer maintenant',
  'Restart later': 'Relancer plus tard',
  'Finish dictating before restarting.': 'Terminez votre dictée avant de relancer Voxloom.',
  'Installs when you quit Voxloom.': 'La mise à jour s’installera quand vous quitterez Voxloom.',
  'Installing update…': 'Installation de la mise à jour…',
  'Couldn’t install the update.': 'Impossible d’installer la mise à jour.',
  'Couldn’t save this change.': 'Impossible d’enregistrer cette modification.',
} as const;
