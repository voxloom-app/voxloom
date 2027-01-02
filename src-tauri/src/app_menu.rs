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
    Ja,
    Ko,
    ZhHans,
    ZhHant,
    Pl,
    Nl,
    Uk,
    Ru,
    Id,
    Hi,
    Bn,
    PaGuru,
    Ar,
    Ur,
    PaArab,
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
            "ja" => Ok(Self::Ja),
            "ko" => Ok(Self::Ko),
            "zh-Hans" => Ok(Self::ZhHans),
            "zh-Hant" => Ok(Self::ZhHant),
            "pl" => Ok(Self::Pl),
            "nl" => Ok(Self::Nl),
            "uk" => Ok(Self::Uk),
            "ru" => Ok(Self::Ru),
            "id" => Ok(Self::Id),
            "hi" => Ok(Self::Hi),
            "bn" => Ok(Self::Bn),
            "pa-Guru" => Ok(Self::PaGuru),
            "ar" => Ok(Self::Ar),
            "ur" => Ok(Self::Ur),
            "pa-Arab" => Ok(Self::PaArab),
            _ => Err(serde::de::Error::unknown_variant(
                &value,
                &[
                    "en", "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl",
                    "nl", "uk", "ru", "id", "hi", "bn", "pa-Guru", "ar", "ur", "pa-Arab",
                ],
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
fn column(locale: MenuLocale) -> usize {
    match locale {
        MenuLocale::En => 0,
        MenuLocale::Fr => 1,
        MenuLocale::Es => 2,
        MenuLocale::De => 3,
        MenuLocale::It => 4,
        MenuLocale::PtBr => 5,
        MenuLocale::Ja => 6,
        MenuLocale::Ko => 7,
        MenuLocale::ZhHans => 8,
        MenuLocale::ZhHant => 9,
        MenuLocale::Pl => 10,
        MenuLocale::Nl => 11,
        MenuLocale::Uk => 12,
        MenuLocale::Ru => 13,
        MenuLocale::Id => 14,
        MenuLocale::Hi => 15,
        MenuLocale::Bn => 16,
        MenuLocale::PaGuru => 17,
        MenuLocale::Ar => 18,
        MenuLocale::Ur => 19,
        MenuLocale::PaArab => 20,
    }
}

#[cfg(any(target_os = "macos", test))]
fn check_label(locale: MenuLocale) -> &'static str {
    [
        "Check for updates",
        "Rechercher des mises à jour",
        "Buscar actualizaciones",
        "Nach Updates suchen",
        "Cerca aggiornamenti",
        "Buscar atualizações",
        "アップデートを確認",
        "업데이트 확인",
        "检查更新",
        "檢查更新",
        "Sprawdź uaktualnienia",
        "Zoek naar updates",
        "Перевірити наявність оновлень",
        "Проверить наличие обновлений",
        "Periksa pembaruan",
        "अपडेट की जाँच करें",
        "আপডেট খুঁজুন",
        "ਅੱਪਡੇਟ ਦੇਖੋ",
        "التحقق من وجود تحديثات",
        "اپ ڈیٹس دیکھیں",
        "اپ ڈیٹ ویکھو",
    ][column(locale)]
}

#[cfg(any(target_os = "macos", test))]
fn localized_labels(locale: MenuLocale) -> impl Iterator<Item = (&'static [usize], &'static str)> {
    let column = column(locale);
    const LABELS: &[(&[usize], [&str; 21])] = &[
        (
            &[0, 0],
            [
                "About Voxloom",
                "À propos de Voxloom",
                "Acerca de Voxloom",
                "Über Voxloom",
                "Informazioni su Voxloom",
                "Sobre o Voxloom",
                "Voxloomについて",
                "Voxloom에 관하여",
                "关于Voxloom",
                "關於Voxloom",
                "O Voxloom",
                "Over Voxloom",
                "Про Voxloom",
                "О Voxloom",
                "Mengenai Voxloom",
                "Voxloom के बारे में",
                "Voxloom সম্পর্কে",
                "Voxloom ਬਾਰੇ",
                "حول Voxloom",
                "Voxloom کے بارے میں",
                "Voxloom بارے",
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
                "設定…",
                "설정…",
                "设置…",
                "設定…",
                "Ustawienia…",
                "Instellingen…",
                "Налаштування…",
                "Настройки…",
                "Pengaturan…",
                "सेटिंग्स…",
                "সেটিংস…",
                "ਸੈਟਿੰਗਾਂ…",
                "الإعدادات…",
                "ترتیبات…",
                "ترتیباں…",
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
                "サービス",
                "서비스",
                "服务",
                "服務",
                "Usługi",
                "Voorzieningen",
                "Служби",
                "Службы",
                "Layanan",
                "सेवाएँ",
                "পরিষেবা",
                "ਸੇਵਾਵਾਂ",
                "الخدمات",
                "خدمات",
                "خدمتاں",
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
                "Voxloomを非表示",
                "Voxloom 가리기",
                "隐藏Voxloom",
                "隱藏Voxloom",
                "Ukryj Voxloom",
                "Verberg Voxloom",
                "Сховати Voxloom",
                "Скрыть Voxloom",
                "Sembunyikan Voxloom",
                "Voxloom छिपाएँ",
                "Voxloom লুকান",
                "Voxloom ਲੁਕਾਓ",
                "إخفاء Voxloom",
                "Voxloom چھپائیں",
                "Voxloom لُکاؤ",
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
                "ほかを非表示",
                "기타 가리기",
                "隐藏其他",
                "隱藏其他",
                "Ukryj pozostałe",
                "Verberg andere",
                "Сховати інші",
                "Скрыть остальные",
                "Sembunyikan Lainnya",
                "अन्य ऐप छिपाएँ",
                "অন্যগুলো লুকান",
                "ਹੋਰ ਐਪਾਂ ਲੁਕਾਓ",
                "إخفاء التطبيقات الأخرى",
                "دیگر ایپس چھپائیں",
                "ہور ایپاں لُکاؤ",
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
                "Voxloomを終了",
                "Voxloom 종료",
                "退出Voxloom",
                "結束Voxloom",
                "Zakończ Voxloom",
                "Stop Voxloom",
                "Вийти з Voxloom",
                "Завершить Voxloom",
                "Keluar dari Voxloom",
                "Voxloom बंद करें",
                "Voxloom বন্ধ করুন",
                "Voxloom ਬੰਦ ਕਰੋ",
                "إنهاء Voxloom",
                "Voxloom بند کریں",
                "Voxloom بند کرو",
            ],
        ),
        (
            &[1],
            [
                "File",
                "Fichier",
                "Archivo",
                "Datei",
                "File",
                "Arquivo",
                "ファイル",
                "파일",
                "文件",
                "檔案",
                "Plik",
                "Archief",
                "Файл",
                "Файл",
                "Berkas",
                "फ़ाइल",
                "ফাইল",
                "ਫ਼ਾਈਲ",
                "ملف",
                "فائل",
                "فائل",
            ],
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
                "ウインドウを閉じる",
                "윈도우 닫기",
                "关闭窗口",
                "關閉視窗",
                "Zamknij okno",
                "Sluit venster",
                "Закрити вікно",
                "Закрыть окно",
                "Tutup Jendela",
                "विंडो बंद करें",
                "উইন্ডো বন্ধ করুন",
                "ਵਿੰਡੋ ਬੰਦ ਕਰੋ",
                "إغلاق النافذة",
                "ونڈو بند کریں",
                "ونڈو بند کرو",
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
                "編集",
                "편집",
                "编辑",
                "編輯",
                "Edycja",
                "Bewerken",
                "Редагування",
                "Правка",
                "Edit",
                "संपादन",
                "সম্পাদনা",
                "ਸੋਧ",
                "تحرير",
                "ترمیم",
                "سودھ",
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
                "取り消す",
                "실행 취소",
                "撤销",
                "還原",
                "Cofnij",
                "Herstel",
                "Скасувати",
                "Отменить",
                "Urungkan",
                "पूर्ववत करें",
                "পূর্বাবস্থায় ফেরান",
                "ਪਿਛਲਾ ਬਦਲਾਅ ਵਾਪਸ ਲਓ",
                "تراجع",
                "کالعدم کریں",
                "پچھلی تبدیلی واپس لو",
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
                "やり直す",
                "실행 복귀",
                "重做",
                "重做",
                "Ponów",
                "Opnieuw",
                "Повторити",
                "Повторить",
                "Ulangi",
                "दोहराएँ",
                "আবার করুন",
                "ਬਦਲਾਅ ਮੁੜ ਕਰੋ",
                "إعادة",
                "دوبارہ کریں",
                "تبدیلی مُڑ کرو",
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
                "カット",
                "오려두기",
                "剪切",
                "剪下",
                "Wytnij",
                "Knip",
                "Вирізати",
                "Вырезать",
                "Potong",
                "काटें",
                "কেটে নিন",
                "ਕੱਟੋ",
                "قص",
                "کاٹیں",
                "کٹّو",
            ],
        ),
        (
            &[2, 4],
            [
                "Copy",
                "Copier",
                "Copiar",
                "Kopieren",
                "Copia",
                "Copiar",
                "コピー",
                "복사하기",
                "拷贝",
                "拷貝",
                "Kopiuj",
                "Kopieer",
                "Копіювати",
                "Копировать",
                "Salin",
                "कॉपी करें",
                "কপি করুন",
                "ਨਕਲ ਕਰੋ",
                "نسخ",
                "نقل کریں",
                "نقل کرو",
            ],
        ),
        (
            &[2, 5],
            [
                "Paste",
                "Coller",
                "Pegar",
                "Einfügen",
                "Incolla",
                "Colar",
                "ペースト",
                "붙여넣기",
                "粘贴",
                "貼上",
                "Wklej",
                "Plak",
                "Вставити",
                "Вставить",
                "Tempel",
                "चिपकाएँ",
                "পেস্ট করুন",
                "ਚਿਪਕਾਓ",
                "لصق",
                "چسپاں کریں",
                "چپکاؤ",
            ],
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
                "すべてを選択",
                "모두 선택",
                "全选",
                "全選",
                "Zaznacz wszystko",
                "Selecteer alles",
                "Вибрати все",
                "Выбрать всё",
                "Pilih Semua",
                "सभी चुनें",
                "সব বেছে নিন",
                "ਸਭ ਚੁਣੋ",
                "تحديد الكل",
                "سب منتخب کریں",
                "سارے چُنو",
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
                "表示",
                "보기",
                "显示",
                "顯示方式",
                "Widok",
                "Weergave",
                "Вигляд",
                "Вид",
                "Tampilan",
                "दृश्य",
                "দেখুন",
                "ਵੇਖੋ",
                "عرض",
                "منظر",
                "ویکھو",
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
                "フルスクリーン切り替え",
                "전체 화면 전환",
                "切换全屏",
                "切換全螢幕",
                "Przełącz pełny ekran",
                "Schakel schermvullende weergave in of uit",
                "Перемкнути повноекранний режим",
                "Переключить полноэкранный режим",
                "Alihkan Layar Penuh",
                "पूरी स्क्रीन चालू/बंद करें",
                "পূর্ণ পর্দা চালু/বন্ধ করুন",
                "ਪੂਰੀ ਸਕ੍ਰੀਨ ਚਾਲੂ ਜਾਂ ਬੰਦ ਕਰੋ",
                "تبديل ملء الشاشة",
                "پوری اسکرین بدلیں",
                "پوری سکرین چالو یا بند کرو",
            ],
        ),
        (
            &[4],
            [
                "Window",
                "Fenêtre",
                "Ventana",
                "Fenster",
                "Finestra",
                "Janela",
                "ウインドウ",
                "윈도우",
                "窗口",
                "視窗",
                "Okno",
                "Venster",
                "Вікно",
                "Окно",
                "Jendela",
                "विंडो",
                "উইন্ডো",
                "ਵਿੰਡੋ",
                "نافذة",
                "ونڈو",
                "ونڈو",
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
                "しまう",
                "최소화",
                "最小化",
                "縮小",
                "Minimalizuj",
                "Minimaliseer",
                "Згорнути",
                "Свернуть",
                "Minimalkan",
                "छोटा करें",
                "ছোট করে রাখুন",
                "ਛੋਟਾ ਕਰੋ",
                "تصغير",
                "چھوٹا کریں",
                "نِکّا کرو",
            ],
        ),
        (
            &[4, 1],
            [
                "Zoom",
                "Zoom",
                "Zoom",
                "Zoomen",
                "Ridimensiona",
                "Zoom",
                "拡大／縮小",
                "확대/축소",
                "缩放",
                "縮放",
                "Powiększ",
                "Zoom",
                "Масштаб",
                "Масштаб",
                "Perbesar/Perkecil",
                "ज़ूम",
                "জুম করুন",
                "ਆਕਾਰ ਬਦਲੋ",
                "تكبير",
                "زوم",
                "سائز بدلو",
            ],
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
                "ウインドウを閉じる",
                "윈도우 닫기",
                "关闭窗口",
                "關閉視窗",
                "Zamknij okno",
                "Sluit venster",
                "Закрити вікно",
                "Закрыть окно",
                "Tutup Jendela",
                "विंडो बंद करें",
                "উইন্ডো বন্ধ করুন",
                "ਵਿੰਡੋ ਬੰਦ ਕਰੋ",
                "إغلاق النافذة",
                "ونڈو بند کریں",
                "ونڈو بند کرو",
            ],
        ),
        (
            &[5],
            [
                "Help",
                "Aide",
                "Ayuda",
                "Hilfe",
                "Aiuto",
                "Ajuda",
                "ヘルプ",
                "도움말",
                "帮助",
                "輔助說明",
                "Pomoc",
                "Help",
                "Довідка",
                "Справка",
                "Bantuan",
                "मदद",
                "সাহায্য",
                "ਮਦਦ",
                "مساعدة",
                "مدد",
                "مدد",
            ],
        ),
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
        let mut children = submenus
            .iter()
            .map(|submenu| submenu.items().map_err(|e| e.to_string()))
            .collect::<Result<Vec<_>, _>>()?;
        // Normalize only our optional item in the local walk, not the live menu.
        let check = if children[0].len() == 11 {
            match children[0].remove(3) {
                MenuItemKind::MenuItem(item)
                    if item.id().as_ref() == crate::settings_window::UPDATES_MENU_ID =>
                {
                    Some(item)
                }
                _ => return Err(CHANGED.into()),
            }
        } else {
            None
        };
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
        if let Some(check) = check {
            check
                .set_text(check_label(locale))
                .map_err(|e| e.to_string())?;
        }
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
