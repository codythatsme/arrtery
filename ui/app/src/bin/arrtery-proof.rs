//! Draws every screen from contract/ in both themes at phone and desk size, dumps what is on it, and
//! checks it. `arrtery-proof [--out DIR] [NAME…]`

fn main() {
    let mut out = std::path::PathBuf::from("out/ui");
    let mut only = Vec::new();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        if arg == "--out" { out = args.next().expect("--out needs a folder").into() } else { only.push(arg) }
    }
    match arrtery_app::proof::run(&out, &only) {
        Err(why) => {
            eprintln!("could not draw: {why}");
            std::process::exit(2);
        }
        Ok(wrong) if wrong.is_empty() => println!("every screen is in order"),
        Ok(wrong) => {
            for line in &wrong {
                eprintln!("{line}");
            }
            eprintln!("{} things are wrong", wrong.len());
            std::process::exit(1);
        }
    }
}
