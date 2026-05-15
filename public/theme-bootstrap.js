(function () {
  try {
    var raw = localStorage.getItem("cip-explorer.theme");
    var pref = raw === "light" || raw === "dark" ? raw : "dark";
    document.documentElement.setAttribute("data-theme", pref);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", pref === "light" ? "#fafbfd" : "#0e1116");
    var cs = document.querySelector('meta[name="color-scheme"]');
    if (cs) cs.setAttribute("content", pref);
  } catch (_e) { }
})();
