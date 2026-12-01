//! Production AX orchestration with only OS boundaries replaced by an in-memory
//! field. No AX queries, clipboard access or event posting. Retry timing remains
//! production timing; the pure retry tests inject their clock separately.

use crate::delivery::{decide::InsertReport, types::TargetSnapshotDto};
use std::cell::RefCell;

#[derive(Default)]
struct Field {
    value: String,
    start: usize,
    end: usize,
    sets: usize,
    typed: usize,
    web: bool,
    ignored_sets: usize,
    value_reads: usize,
    late_at_read: Option<usize>,
    selection_reads: usize,
    hide_selection_before: bool,
    hide_selection_after: bool,
    error_after_write: bool,
}

thread_local! { static FIELD: RefCell<Field> = RefCell::new(Field::default()); }

fn replace(text: &str) {
    FIELD.with(|field| {
        let mut field = field.borrow_mut();
        let (start, end) = (field.start, field.end);
        field.value.replace_range(start..end, text);
        field.start = start + text.len();
        field.end = field.start;
    });
}

mod ax {
    pub type AXUIElementRef = usize;
    pub type CFTypeRef = usize;

    pub fn ancestor_roles(_: usize) -> Vec<String> {
        Vec::new()
    }
    pub fn copy_string_attr(_: usize, name: &str) -> Option<String> {
        super::FIELD.with(|field| {
            if name == "AXValue" {
                let land = {
                    let mut field = field.borrow_mut();
                    field.value_reads += 1;
                    field.late_at_read == Some(field.value_reads)
                };
                if land {
                    super::replace("hello");
                }
            }
            let mut field = field.borrow_mut();
            match name {
                "AXValue" => Some(field.value.clone()),
                "AXSelectedText" => {
                    field.selection_reads += 1;
                    if (field.selection_reads == 1 && field.hide_selection_before)
                        || (field.selection_reads > 1 && field.hide_selection_after)
                    {
                        None
                    } else {
                        Some(field.value[field.start..field.end].into())
                    }
                }
                "AXDOMIdentifier" => field.web.then(|| "synthetic-field".into()),
                _ => None,
            }
        })
    }
    pub fn set_ax_string(_: usize, attr: &str, text: &str) -> Result<(), String> {
        assert_eq!(attr, "AXSelectedText");
        let (ignored, error) = super::FIELD.with(|field| {
            let mut field = field.borrow_mut();
            field.sets += 1;
            (field.sets <= field.ignored_sets, field.error_after_write)
        });
        if !ignored {
            super::replace(text);
        }
        if error {
            Err("synthetic setter error after possible dispatch".into())
        } else {
            Ok(())
        }
    }
    pub fn release(_: usize) {}
}

mod host {
    pub fn unicode_typing_ok(_: i32) -> bool {
        true
    }
    pub fn web_ax_activation(_: i32) -> Option<bool> {
        Some(true)
    }
    pub fn executable_path(_: i32) -> Option<String> {
        Some("synthetic-chromium-host".into())
    }
}

mod web_ax {
    pub fn reassert(_: Option<i32>) {}
}

mod typing {
    pub fn type_text(
        text: &str,
        guard: impl Fn() -> Result<(), String>,
        confirm: impl Fn(&str) -> bool,
    ) -> (usize, Result<(), String>) {
        if let Err(error) = guard() {
            return (0, Err(error));
        }
        super::FIELD.with(|field| field.borrow_mut().typed += 1);
        super::replace(text);
        (
            1,
            if confirm(text) {
                Ok(())
            } else {
                Err("synthetic readback not confirmed".into())
            },
        )
    }
}

fn focus_still_matches(_: &TargetSnapshotDto) -> Result<(), String> {
    Ok(())
}
fn focused_ui_element(_: &str) -> Result<(usize, Option<String>), String> {
    Ok((1, None))
}

#[path = "ax_insert.rs"]
mod subject;

fn run(before: &str, start: usize, end: usize, text: &str, web: bool) -> InsertReport {
    run_field(
        Field {
            value: before.into(),
            start,
            end,
            web,
            ..Default::default()
        },
        text,
    )
}

fn run_field(field: Field, text: &str) -> InsertReport {
    let before = field.value.clone();
    FIELD.with(|state| *state.borrow_mut() = field);
    let mut target = TargetSnapshotDto::unavailable("synthetic", 1);
    target.app_pid = Some(7);
    target.element_role = Some("AXTextArea".into());
    target.insertable = true;
    target.kind = "insertable".into();
    subject::insert_selected(1, &target, before, text).unwrap()
}

fn identical_selection(web: bool) {
    let report = run("before hello after", 7, 12, "hello", web);
    FIELD.with(|field| {
        let field = field.borrow();
        assert_eq!(field.value, "before hello after");
        assert_eq!((field.sets, field.typed), (1, 0));
        assert_eq!((field.start, field.end), (12, 12));
    });
    assert_eq!(report, InsertReport::default());
}

#[test]
fn identical_selection_web_must_not_type_again() {
    identical_selection(true);
}

#[test]
fn identical_selection_native_chromium_must_not_retry() {
    identical_selection(false);
}

fn selected_field(web: bool) -> Field {
    Field {
        value: "before hello after".into(),
        start: 7,
        end: 12,
        web,
        ..Default::default()
    }
}

fn assert_single_replacement(report: InsertReport, sets: usize, typed: usize) {
    FIELD.with(|field| {
        let field = field.borrow();
        assert_eq!(field.value, "before hello after");
        assert_eq!((field.sets, field.typed), (sets, typed));
    });
    assert!(!report.unverified);
}

#[test]
fn genuinely_ignored_identical_setter_keeps_web_typing() {
    let report = run_field(
        Field {
            ignored_sets: 1,
            ..selected_field(true)
        },
        "hello",
    );
    assert_single_replacement(report, 1, 1);
}

#[test]
fn genuinely_ignored_identical_setter_keeps_native_retry() {
    let report = run_field(
        Field {
            ignored_sets: 1,
            ..selected_field(false)
        },
        "hello",
    );
    assert_single_replacement(report, 2, 0);
}

#[test]
fn late_identical_replacement_during_retry_must_not_write_again() {
    for late_at_read in [2, 3] {
        let report = run_field(
            Field {
                ignored_sets: 1,
                late_at_read: Some(late_at_read),
                ..selected_field(false)
            },
            "hello",
        );
        assert_single_replacement(report, 1, 0);
    }
}

#[test]
fn unavailable_initial_selection_cannot_prove_unchanged_means_ignored() {
    for web in [true, false] {
        let report = run_field(
            Field {
                hide_selection_before: true,
                ..selected_field(web)
            },
            "hello",
        );
        assert!(report.unverified);
        FIELD.with(|field| {
            let field = field.borrow();
            assert_eq!(field.value, "before hello after");
            assert_eq!((field.sets, field.typed), (1, 0));
        });
    }
}

#[test]
fn unreadable_selection_after_possible_replacement_stays_unverified() {
    for web in [true, false] {
        let report = run_field(
            Field {
                hide_selection_after: true,
                ..selected_field(web)
            },
            "hello",
        );
        assert!(report.unverified);
        FIELD.with(|field| assert_eq!((field.borrow().sets, field.borrow().typed), (1, 0)));
    }
}

#[test]
fn setter_error_after_identical_replacement_is_not_a_safe_refusal() {
    let report = run_field(
        Field {
            error_after_write: true,
            ..selected_field(true)
        },
        "hello",
    );
    assert!(report.unverified);
    FIELD.with(|field| assert_eq!((field.borrow().sets, field.borrow().typed), (1, 0)));
}

#[test]
fn setter_error_with_identity_selection_never_authorizes_another_mutation() {
    let report = run_field(
        Field {
            ignored_sets: 1,
            error_after_write: true,
            ..selected_field(true)
        },
        "hello",
    );
    assert!(report.unverified);
    FIELD.with(|field| assert_eq!((field.borrow().sets, field.borrow().typed), (1, 0)));
}

#[test]
fn different_selected_text_is_replaced_once() {
    for web in [true, false] {
        let report = run("before world after", 7, 12, "hello", web);
        assert_single_replacement(report, 1, 0);
    }
}

#[test]
fn empty_selection_inserts_once() {
    let report = run("before  after", 7, 7, "hello", true);
    assert_single_replacement(report, 1, 0);
}

#[test]
fn two_genuinely_ignored_setters_keep_native_typing_recovery() {
    let report = run_field(
        Field {
            ignored_sets: 2,
            ..selected_field(false)
        },
        "hello",
    );
    assert_single_replacement(report, 2, 1);
}

#[test]
fn ignored_nonidentical_selection_still_uses_the_working_routes() {
    for web in [true, false] {
        let report = run_field(
            Field {
                value: "before world after".into(),
                ignored_sets: 1,
                ..selected_field(web)
            },
            "hello",
        );
        assert_single_replacement(report, if web { 1 } else { 2 }, usize::from(web));
    }
}

#[test]
fn unavailable_selection_does_not_block_a_provably_ignored_nonidentity_write() {
    let report = run_field(
        Field {
            value: "before world after".into(),
            ignored_sets: 1,
            hide_selection_before: true,
            hide_selection_after: true,
            ..selected_field(true)
        },
        "hello",
    );
    assert_single_replacement(report, 1, 1);
}

#[test]
fn multibyte_identical_selection_is_verified_without_a_second_mutation() {
    let prefix = "before ";
    let selected = "café 🙂";
    let before = format!("{prefix}{selected} after");
    for web in [true, false] {
        let report = run(
            &before,
            prefix.len(),
            prefix.len() + selected.len(),
            selected,
            web,
        );
        assert_eq!(report, InsertReport::default());
        FIELD.with(|field| {
            let field = field.borrow();
            assert_eq!(field.value, before);
            assert_eq!((field.sets, field.typed), (1, 0));
        });
    }
}
