//! The two charts there are: a column for each day, and a bar for each of a few things. One hue, because both only say how
//! much. A day that is still running has the accent, as everything has that is still moving.

use super::{Look, motion, type_};
use crate::api::types::Day;
use crate::look::parts::hair;
use crate::model::Model;
use crate::words;
use rune::{El, Tx, col, el, row, text};

/// Between the columns.
const GAP: f32 = 2.0;
/// Room for the names of the lines.
const SCALE: f32 = 40.0;

/// How far apart the lines are, in minutes, so that there are four at most and each is a round number of hours.
fn step_of(most: u32) -> u32 {
    [30, 60, 120, 180, 240, 360, 480, 720].into_iter().find(|step| most.div_ceil(*step) <= 4).unwrap_or(1440)
}

/// What was watched on one day, as a sentence without its stop.
fn said(d: &Day) -> String {
    let day = words::dated_with_weekday(&d.day);
    if d.minutes == 0 { format!("{day}: nothing") } else { format!("{day}: {}", words::length(d.minutes)) }
}

/// Hours a day, `wide` points across. A mouse, a finger and the arrow keys all walk through the days, and what the one they
/// point at has is written above. To a screen reader it is a slider that says one day after the other.
pub fn days(l: &Look, all: &[Day], at: Option<usize>, wide: f32) -> Option<El> {
    let most = all.iter().map(|d| d.minutes).max().filter(|m| *m > 0)?;
    let (tall, last) = (if l.wide { 168.0 } else { 132.0 }, all.len() - 1);
    let step = step_of(most);
    let lines = most.div_ceil(step);
    let top = lines * step;
    let plot = wide - SCALE;
    let each = plot / all.len() as f32;
    let at = at.filter(|i| *i <= last);

    let mut grid = el().w(wide).h(tall).absolute(0.0, 0.0);
    for i in 0..=lines {
        let y = tall - tall * i as f32 / lines as f32;
        let name = if i == 0 { String::new() } else { words::length(i * step) };
        grid = grid
            .child(hair(l).absolute(0.0, (y - 0.5).max(0.0)).w(plot))
            .child(text(name).font(type_::SMALL).color(l.c.soft).nowrap().absolute(plot + 8.0, (y - 9.5).max(0.0)));
    }
    let mut bars = row().absolute(0.0, 0.0).w(plot).h(tall).items_end();
    for (i, d) in all.iter().enumerate() {
        let fill = match (at == Some(i), i == last) {
            (true, _) => l.c.ink,
            (_, true) => l.c.pulse,
            _ => l.c.edge,
        };
        let h = if d.minutes == 0 { 0.0 } else { (tall * d.minutes as f32 / top as f32).max(3.0) };
        let round = 4.0_f32.min((each - GAP) / 2.0).max(0.0);
        bars = bars.child(
            col()
                .key(d.day.clone())
                .w(each)
                .h_full()
                .px(GAP / 2.0)
                .justify_end()
                .child(el().w_full().h(h).corners([round, round, 0.0, 0.0]).fill(fill).motion(motion::MOVE)),
        );
    }
    // A name for each Monday, and none where the last one would run into the scale.
    let mut names = el().w(wide).h(19.0);
    for (i, d) in all.iter().enumerate() {
        let (name, monday) = words::dated_shortly(&d.day);
        let x = each * (i as f32 + 0.5) - 30.0;
        if monday && x > -20.0 && x + 60.0 < wide {
            names =
                names.child(row().absolute(x, 0.0).w(60.0).justify_center().child(text(name).font(type_::SMALL).color(l.c.soft).nowrap()));
        }
    }
    let highest = all.iter().rfind(|d| d.minutes == most)?;
    let now = at.and_then(|i| all.get(i));
    let words = now.map_or_else(|| format!("The most was {}, on {}", words::length(most), words::dated_with_weekday(&highest.day)), said);
    let days = all.len();
    let point = move |x: f32| ((x / each).max(0.0) as usize).min(days - 1);
    let face = el()
        .key("plot")
        .role("slider")
        .label("Hours watched each day")
        .range_value(at.unwrap_or(last) as f64, 0.0, last as f64)
        .range_step(1.0)
        .a11y_value(said(&all[at.unwrap_or(last)]))
        .w(wide)
        .h(tall)
        .radius(6.0)
        .focusable(true)
        .on_pointer_move_local(move |m: &mut Model, p, tx: &mut Tx| {
            let now = (p.x < plot).then(|| point(p.x));
            if m.hand.day == now {
                tx.live_only();
            }
            m.hand.day = now;
        })
        .on_hover_change(|m: &mut Model, over, _: &mut Tx| {
            if !over {
                m.hand.day = None;
            }
        })
        // Across it is ours, and down it scrolls the page.
        .touch_drag_axis(true)
        .on_drag(move |m: &mut Model, d, _: &mut Tx| m.hand.day = Some(point(d.x)))
        .on_step(move |m: &mut Model, by, _: &mut Tx| {
            let from = m.hand.day.unwrap_or(last) as i64 + i64::from(by);
            m.hand.day = Some(from.clamp(0, last as i64) as usize);
        })
        .child(grid)
        .child(bars);
    Some(col().key("days").w(wide).gap(8.0).child(l.small(words).a11y_hidden().pb(6.0)).child(face).child(names.a11y_hidden()))
}

/// One of a few things that share a whole: what it is, how much, and a bar as long as that beside the longest.
pub fn share(l: &Look, art: Option<El>, name: &str, much: &str, part: f32) -> El {
    let head = row()
        .w_full()
        .gap(12.0)
        .items_baseline()
        .child(text(name.to_owned()).font(type_::BODY).color(l.c.ink).truncate().grow(1.0).shrink())
        .child(l.small(much.to_owned()).nowrap().w_fit());
    let bar = row()
        .w_full()
        .h(6.0)
        .child(el().h_full().w_frac(part.clamp(0.01, 1.0)).corners([0.0, 3.0, 3.0, 0.0]).fill(l.c.edge).motion(motion::MOVE));
    let words = col().grow(1.0).shrink().gap(6.0).child(head).child(bar);
    let out = row().w_full().gap(14.0).items_center();
    match art {
        Some(art) => out.child(art).child(words),
        None => out.child(words),
    }
}

#[cfg(test)]
mod tests {
    use super::step_of;

    #[test]
    fn the_lines_are_round_and_few() {
        assert_eq!([20, 60, 100, 120, 246, 480, 700, 1400].map(step_of), [30, 30, 30, 30, 120, 120, 180, 360]);
        for most in 1..3000_u32 {
            assert!(most.div_ceil(step_of(most)) <= 4, "{most}");
        }
    }
}
