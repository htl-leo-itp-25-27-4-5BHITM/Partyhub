// The server already negotiated the browser language. Respect this reader's
// explicit PartyHub preference without changing the sender's Open Graph tags.
(() => {
  function read(storage, key) {
    try {
      return JSON.parse(window[storage].getItem(key));
    } catch {
      return null;
    }
  }

  const user = read("sessionStorage", "partyhub_current_user");
  const cached = read("localStorage", "partyhub_locale_cache");
  const setting = user?.id != null && String(cached?.userId) === String(user.id)
    ? cached : read("localStorage", "partyhub_locale_guest");
  if (!setting?.locale || setting.locale === document.documentElement.lang) return;

  const choices = document.getElementById("reader-languages").content.children;
  const text = Array.from(choices).find(entry => entry.lang === setting.locale);
  if (!text) return;
  document.documentElement.lang = text.lang;
  document.documentElement.dir = text.dir;
  document.querySelector("main p").textContent = text.textContent;
  document.getElementById("open-party").textContent = text.dataset.label;
  if (text.dataset.heading) {
    document.querySelector("main h1").textContent = text.dataset.heading;
    const site = document.querySelector('meta[property="og:site_name"]').content;
    document.title = [text.dataset.heading, site].join(" · ");
  }
})();
