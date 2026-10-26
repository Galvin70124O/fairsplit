// Applies the saved theme before first paint, so dark-theme users don't see a light flash.
// A separate file (not inline) because the server's CSP only allows same-origin scripts.
try { if (localStorage.getItem("fairsplit_theme_v3") === "dark") document.documentElement.setAttribute("data-theme", "dark"); } catch (e) { /* storage unavailable */ }
