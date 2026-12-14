/*
 * Keyboard support for the <details> language switcher in template.ftl. Without JavaScript the
 * disclosure still opens and every option is Keycloak's own locale link.
 */
(function () {
  function init() {
    const menu = document.querySelector("[data-locale-switcher]");
    if (!menu) return;
    const toggle = menu.querySelector("summary");
    const items = () => Array.from(menu.querySelectorAll(".ph-locale-item"));
    const current = () => items().find((item) => item.getAttribute("aria-current") === "true") || items()[0];

    function close(returnFocus) {
      menu.open = false;
      if (returnFocus) toggle.focus();
    }

    toggle.setAttribute("aria-expanded", String(menu.open));
    menu.addEventListener("toggle", () => toggle.setAttribute("aria-expanded", String(menu.open)));

    // Arrow keys on the closed or open toggle move into the list.
    toggle.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      menu.open = true;
      const list = items();
      (event.key === "ArrowUp" ? list[list.length - 1] : current())?.focus();
    });

    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.open) {
        event.preventDefault();
        close(true);
        return;
      }
      // Arrow keys on the toggle are handled above; only items move focus here.
      if (event.target === toggle) return;
      const list = items();
      const index = list.indexOf(document.activeElement);
      if (index < 0) return;
      const next = {
        ArrowDown: list[(index + 1) % list.length],
        ArrowUp: list[(index - 1 + list.length) % list.length],
        Home: list[0],
        End: list[list.length - 1],
      }[event.key];
      if (!next) return;
      event.preventDefault();
      next.focus();
    });

    document.addEventListener("click", (event) => {
      if (menu.open && !menu.contains(event.target)) close(false);
    });
    menu.addEventListener("focusout", (event) => {
      if (menu.open && event.relatedTarget && !menu.contains(event.relatedTarget)) close(false);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
