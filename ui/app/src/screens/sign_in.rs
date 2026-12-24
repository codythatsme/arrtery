use crate::api::Failure;
use crate::look::parts::{Button, Field, Loud, notice, sign};
use crate::look::{Look, icons};
use crate::model::{Model, to_field};
use rune::{Autofill, El, ScrollSpec, Tx, col};

pub fn view(m: &Model, l: &Look) -> El {
    let s = &m.sign_in;
    let wrong = |field: &str| s.wrong.as_ref().filter(|w| w.field() == Some(field)).map(Failure::said);
    let send = |m: &mut Model, tx: &mut Tx| m.sign_in(tx);
    let mut form = col()
        .w_full()
        .gap(22.0)
        .role("form")
        .label("Sign in")
        .child(Field::new("name", "Name", &s.name).autofill(Autofill::Username).wrong(wrong("name")).build(
            l,
            |m| Some(&mut m.sign_in.name),
            |_, tx| to_field("password", tx),
            None,
        ))
        .child(
            Field::new("password", "Password", &s.password)
                .secret(s.shown)
                .autofill(Autofill::CurrentPassword)
                .wrong(wrong("password"))
                .build(l, |m| Some(&mut m.sign_in.password), send, Some(|m| m.sign_in.shown = !m.sign_in.shown)),
        );
    if s.wrong.as_ref().is_some_and(|w| w.field() == Some("password")) {
        form = form.child(l.small("Forgotten it? Somebody at the machine arrtery runs on can make a new one: arrtery owner reset. With Docker: docker exec arrtery arrtery owner reset"));
    }
    if let Some(why) = s.wrong.as_ref().filter(|w| w.field().is_none()) {
        form = form.child(notice(l, "wrong", None, &why.said()));
    }
    let sheet = col()
        .w(if l.wide { 400.0 } else { l.width - 40.0 })
        .gap(32.0)
        .py(40.0)
        .child(sign(&icons::MARK, 56.0, l.c.ink))
        .child(col().w_full().gap(8.0).child(l.voice("Good to see you.")).child(l.soft("Sign in to see what is on.")))
        .child(form)
        .child(
            Button::new("main", if s.busy { "Signing in" } else { "Sign in" }, Loud::Main)
                .full(true)
                .busy(s.busy)
                .go(l, send)
                .default_button(),
        );
    let page = col().w_full().min_h(l.height - l.safe[0] - l.safe[2]).items_center().child(sheet);
    // Low enough to reach with a thumb on a phone, in the middle on a desk.
    let page = if l.wide { page.justify_center() } else { page.justify_end() };
    col().w_full().h_full().pt(l.safe[0]).pb(l.safe[2]).role("main").scroll(ScrollSpec::default()).child(page)
}
