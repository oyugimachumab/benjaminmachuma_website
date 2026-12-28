// Runs in <head> before first paint: tells the CSS that scripts work, so the
// gallery layout is used. Without scripts the page stays a plain vertical layout.
document.documentElement.classList.add("js");
