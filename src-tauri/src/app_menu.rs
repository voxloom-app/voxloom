//! Fixed native app-menu locale boundary, independent of dictation language.
//! Only text is mutated: default predefined actions, IDs, enabled states and
//! accelerators (including Settings' CmdOrCtrl+,) remain owned by the same items.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

#[derive(Clone, Copy, Debug)]
pub enum MenuLocale {
    En,
    Fr,
    Es,
    De,
    It,
    PtBr,
}

impl<'de> Deserialize<'de> for MenuLocale {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        // A derived unit enum also accepts {"en": null}. The IPC contract is
        // intentionally string-only, so decode a string before matching values.
        let value = String::deserialize(deserializer)?;
        match value.as_str() {
            "en" => Ok(Self::En),
            "fr" => Ok(Self::Fr),
            "es" => Ok(Self::Es),
            "de" => Ok(Self::De),
            "it" => Ok(Self::It),
            "pt-BR" => Ok(Self::PtBr),
            _ => Err(serde::de::Error::unknown_variant(
                &value,
                &["en", "fr", "es", "de", "it", "pt-BR"],
            )),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum MenuLocaleOutcome {
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    Applied,
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Unsupported,
}

/// Resolved locales only, never caller-supplied labels, markup or menu actions.
/// OS permission dialogs use InfoPlist.strings and are deliberately unaffected.
#[tauri::command]
pub fn app_menu_set_locale<R: Runtime>(
    app: AppHandle<R>,
    locale: MenuLocale,
) -> Result<MenuLocaleOutcome, String> {
    #[cfg(target_os = "macos")]
    {
        let menu = app.menu().ok_or("application menu is not initialized")?;
        macos::set_locale(&menu, locale)?;
        Ok(MenuLocaleOutcome::Applied)
    }
    #[cfg(not(target_os = "macos"))]
    {
        // Voxloom installs no app menu here. Do not claim native localization.
        let _ = (app, locale);
        Ok(MenuLocaleOutcome::Unsupported)
    }
}

// Paths refer to the *existing* Menu::default + Settings insertion in
// settings_window::app_menu. Verified against tauri 2.11.6/muda 0.19.3.
// Keep this deliberately small and menu-only; do not translate native errors.
#[cfg(any(target_os = "macos", test))]
fn localized_labels(locale: MenuLocale) -> impl Iterator<Item = (&'static [usize], &'static str)> {
    let column = match locale {
        MenuLocale::En => 0,
        MenuLocale::Fr => 1,
        MenuLocale::Es => 2,
        MenuLocale::De => 3,
        MenuLocale::It => 4,
        MenuLocale::PtBr => 5,
    };
    const LABELS: &[(&[usize], [&str; 6])] = &[
        (
            &[0, 0],
            [
                "About Voxloom",
                "À propos de Voxloom",
                "Acerca de Voxloom",
                "Über Voxloom",
                "Informazioni su Voxloom",
                "Sobre o Voxloom",
            ],
        ),
        (
            &[0, 2],
            [
                "Settings…",
                "Réglages…",
                "Ajustes…",
                "Einstellungen…",
                "Impostazioni…",
                "Configurações…",
            ],
        ),
        (
            &[0, 4],
            [
                "Services",
                "Services",
                "Servicios",
                "Dienste",
                "Servizi",
                "Serviços",
            ],
        ),
        (
            &[0, 6],
            [
                "Hide Voxloom",
                "Masquer Voxloom",
                "Ocultar Voxloom",
                "Voxloom ausblenden",
                "Nascondi Voxloom",
                "Ocultar Voxloom",
            ],
        ),
        (
            &[0, 7],
            [
                "Hide Others",
                "Masquer les autres",
                "Ocultar otros",
                "Andere ausblenden",
                "Nascondi altre",
                "Ocultar Outros",
            ],
        ),
        (
            &[0, 9],
            [
                "Quit Voxloom",
                "Quitter Voxloom",
                "Salir de Voxloom",
                "Voxloom beenden",
                "Esci da Voxloom",
                "Encerrar Voxloom",
            ],
        ),
        (
            &[1],
            ["File", "Fichier", "Archivo", "Datei", "File", "Arquivo"],
        ),
        (
            &[1, 0],
            [
                "Close Window",
                "Fermer la fenêtre",
                "Cerrar ventana",
                "Fenster schließen",
                "Chiudi finestra",
                "Fechar Janela",
            ],
        ),
        (
            &[2],
            [
                "Edit",
                "Édition",
                "Edición",
                "Bearbeiten",
                "Modifica",
                "Editar",
            ],
        ),
        (
            &[2, 0],
            [
                "Undo",
                "Annuler",
                "Deshacer",
                "Widerrufen",
                "Annulla",
                "Desfazer",
            ],
        ),
        (
            &[2, 1],
            [
                "Redo",
                "Rétablir",
                "Rehacer",
                "Wiederholen",
                "Ripristina",
                "Refazer",
            ],
        ),
        (
            &[2, 3],
            [
                "Cut",
                "Couper",
                "Cortar",
                "Ausschneiden",
                "Taglia",
                "Recortar",
            ],
        ),
        (
            &[2, 4],
            ["Copy", "Copier", "Copiar", "Kopieren", "Copia", "Copiar"],
        ),
        (
            &[2, 5],
            ["Paste", "Coller", "Pegar", "Einfügen", "Incolla", "Colar"],
        ),
        (
            &[2, 6],
            [
                "Select All",
                "Tout sélectionner",
                "Seleccionar todo",
                "Alles auswählen",
                "Seleziona tutto",
                "Selecionar Tudo",
            ],
        ),
        (
            &[3],
            [
                "View",
                "Présentation",
                "Visualización",
                "Darstellung",
                "Vista",
                "Visualizar",
            ],
        ),
        (
            &[3, 0],
            [
                "Toggle Full Screen",
                "Activer/désactiver le plein écran",
                "Alternar pantalla completa",
                "Vollbildmodus ein/aus",
                "Attiva/disattiva schermo intero",
                "Alternar Tela Cheia",
            ],
        ),
        (
            &[4],
            [
                "Window", "Fenêtre", "Ventana", "Fenster", "Finestra", "Janela",
            ],
        ),
        (
            &[4, 0],
            [
                "Minimize",
                "Réduire",
                "Minimizar",
                "Im Dock ablegen",
                "Riduci a icona",
                "Minimizar",
            ],
        ),
        (
            &[4, 1],
            ["Zoom", "Zoom", "Zoom", "Zoomen", "Ridimensiona", "Zoom"],
        ),
        (
            &[4, 3],
            [
                "Close Window",
                "Fermer la fenêtre",
                "Cerrar ventana",
                "Fenster schließen",
                "Chiudi finestra",
                "Fechar Janela",
            ],
        ),
        (&[5], ["Help", "Aide", "Ayuda", "Hilfe", "Aiuto", "Ajuda"]),
    ];
    LABELS
        .iter()
        .map(move |(path, texts)| (*path, texts[column]))
}

#[cfg(target_os = "macos")]
mod macos {
    use super::*;
    use tauri::menu::{Menu, MenuItemKind, HELP_SUBMENU_ID, WINDOW_SUBMENU_ID};

    pub(super) fn set_locale<R: Runtime>(menu: &Menu<R>, locale: MenuLocale) -> Result<(), String> {
        const CHANGED: &str = "application menu layout changed";
        let items = menu.items().map_err(|e| e.to_string())?;
        let submenus = items
            .iter()
            .map(|item| item.as_submenu().ok_or(CHANGED))
            .collect::<Result<Vec<_>, _>>()?;
        // Refuse an unexpected dependency/menu shape before mutating any text.
        if submenus.len() != 6
            || submenus[4].id().as_ref() != WINDOW_SUBMENU_ID
            || submenus[5].id().as_ref() != HELP_SUBMENU_ID
        {
            return Err(CHANGED.into());
        }
        let children = submenus
            .iter()
            .map(|submenu| submenu.items().map_err(|e| e.to_string()))
            .collect::<Result<Vec<_>, _>>()?;
        if children.iter().map(Vec::len).collect::<Vec<_>>() != [10, 1, 7, 1, 4, 0]
            || children[0][2].id().as_ref() != crate::settings_window::SETTINGS_MENU_ID
        {
            return Err(CHANGED.into());
        }
        let updates = localized_labels(locale)
            .map(|(path, text)| {
                let item = if path.len() == 1 {
                    items[path[0]].clone()
                } else {
                    children[path[0]][path[1]].clone()
                };
                let valid = match (&item, path) {
                    (MenuItemKind::Submenu(_), [_]) => true,
                    (MenuItemKind::MenuItem(_), [0, 2]) => true,
                    (MenuItemKind::Predefined(_), [_, _]) => true,
                    _ => false,
                };
                if valid {
                    Ok((item, text))
                } else {
                    Err(CHANGED)
                }
            })
            .collect::<Result<Vec<_>, _>>()?;
        for (item, text) in updates {
            match item {
                MenuItemKind::Submenu(item) => item.set_text(text),
                MenuItemKind::MenuItem(item) => item.set_text(text),
                MenuItemKind::Predefined(item) => item.set_text(text),
                _ => unreachable!("validated menu item"),
            }
            .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}

#[cfg(test)]
#[path = "app_menu_tests.rs"]
mod tests;
